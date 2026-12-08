import { NextRequest, NextResponse } from "next/server";
import { requireSuperadminRequester } from "../../../../../../lib/auth/admin";

export async function PATCH(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requester = await requireSuperadminRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  const { id } = await context.params;

  try {
    const { error } = await requester.serviceRole.rpc("approve_pending_user", {
      actor_id: requester.userId,
      target_id: id,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("NOT_FOUND")) return NextResponse.json({ message: "Pending user not found." }, { status: 404 });
      if (message.includes("FORBIDDEN")) return NextResponse.json({ message: "Only Superadmins can approve users." }, { status: 403 });
      if (message.includes("CONFLICT")) return NextResponse.json({ message: message.replace(/^.*CONFLICT:\s*/, "") || "The account cannot be approved." }, { status: 409 });
      return NextResponse.json({ message: "We could not approve the account." }, { status: 500 });
    }

    return NextResponse.json({ message: "User approved successfully." });
  } catch {
    return NextResponse.json({ message: "We could not approve the account." }, { status: 500 });
  }
}
