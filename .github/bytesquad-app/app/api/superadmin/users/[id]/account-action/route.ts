import { NextRequest, NextResponse } from "next/server";
import { requireSuperadminRequester } from "../../../../../../lib/auth/admin";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requester = await requireSuperadminRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "The request is not valid JSON." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ message: "Provide a valid account action." }, { status: 400 });
  }

  const action = (body as Record<string, unknown>).action;
  if (action !== "block" && action !== "demote_to_admin" && action !== "demote_to_user") {
    return NextResponse.json({ message: "Invalid account action." }, { status: 400 });
  }

  const { id } = await context.params;

  try {
    const { error } = await requester.serviceRole.rpc("manage_superadmin_account", {
      actor_id: requester.userId,
      target_id: id,
      action,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("NOT_FOUND")) return NextResponse.json({ message: "Target account not found." }, { status: 404 });
      if (message.includes("FORBIDDEN") || message.includes("42501")) return NextResponse.json({ message: "Superadmin access is required for this operation." }, { status: 403 });
      if (message.includes("CONFLICT") || message.includes("P0001")) {
        return NextResponse.json({
          message: message.includes("last remaining active Superadmin")
            ? "Action denied: The last remaining active Superadmin account cannot be removed, disabled, or demoted. At least one active Superadmin must remain in the system."
            : "The requested account action conflicts with the current account state.",
        }, { status: 409 });
      }
      return NextResponse.json({ message: "We could not update the Superadmin account." }, { status: 500 });
    }

    return NextResponse.json({ message: "Superadmin account action completed successfully." });
  } catch {
    return NextResponse.json({ message: "We could not update the Superadmin account." }, { status: 500 });
  }
}
