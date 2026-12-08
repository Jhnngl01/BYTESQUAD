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
    return NextResponse.json({ message: "Provide a valid role assignment." }, { status: 400 });
  }

  const role = (body as Record<string, unknown>).role;
  if (role !== "admin") {
    return NextResponse.json({ message: "Only the Admin role can be assigned here." }, { status: 400 });
  }

  const { id } = await context.params;

  try {
    const { error } = await requester.serviceRole.rpc("assign_admin_role", {
      actor_id: requester.userId,
      target_id: id,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("NOT_FOUND")) return NextResponse.json({ message: "User not found." }, { status: 404 });
      if (message.includes("FORBIDDEN")) return NextResponse.json({ message: "Only Superadmins can assign Admin roles." }, { status: 403 });
      if (message.includes("CONFLICT")) return NextResponse.json({ message: message.replace(/^.*CONFLICT:\s*/, "") || "The role cannot be assigned." }, { status: 409 });
      return NextResponse.json({ message: "We could not assign the Admin role." }, { status: 500 });
    }

    return NextResponse.json({ message: "Admin role assigned successfully.", role: "admin" });
  } catch {
    return NextResponse.json({ message: "We could not assign the Admin role." }, { status: 500 });
  }
}
