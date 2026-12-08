import { NextRequest, NextResponse } from "next/server";
import { requireUserManagementRequester } from "../../../../../lib/auth/admin";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requester = await requireUserManagementRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  const { id } = await context.params;
  if (id === requester.userId) {
    return NextResponse.json({ message: "Administrators cannot modify their own account from User Management." }, { status: 403 });
  }

  const { data: target, error: targetError } = await requester.serviceRole
    .from("profiles")
    .select("user_id, role")
    .eq("user_id", id)
    .maybeSingle();

  if (targetError) {
    return NextResponse.json({ message: "We could not load the target user." }, { status: 500 });
  }
  if (!target) {
    return NextResponse.json({ message: "User not found." }, { status: 404 });
  }
  if (target.role !== "user") {
    return NextResponse.json({ message: "Only regular users can be managed here." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "The request is not valid JSON." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ message: "Provide valid update details." }, { status: 400 });
  }

  const fields = body as Record<string, unknown>;
  const allowed = new Set(["fullName", "email", "username", "accountStatus", "action"]);
  if (Object.keys(fields).some((field) => !allowed.has(field))) {
    return NextResponse.json({ message: "The request contains unsupported fields." }, { status: 400 });
  }

  if (typeof fields.action === "string") {
    if (!["block", "unblock"].includes(fields.action)) {
      return NextResponse.json({ message: "Invalid account action." }, { status: 400 });
    }

    const accountStatus = fields.action === "block" ? "blocked" : "active";
    const { error } = await requester.serviceRole
      .from("profiles")
      .update({ account_status: accountStatus })
      .eq("user_id", id);

    if (error) {
      return NextResponse.json({ message: "We could not update the account status." }, { status: 500 });
    }

    await requester.serviceRole.auth.admin.updateUserById(id, {
      ban_duration: fields.action === "block" ? "876000h" : "none",
    }).catch(() => undefined);

    return NextResponse.json({ message: fields.action === "block" ? "User blocked successfully." : "User unblocked successfully." });
  }

  if (typeof fields.accountStatus === "string") {
    if (!["active", "blocked"].includes(fields.accountStatus)) {
      return NextResponse.json({ message: "Invalid account status." }, { status: 400 });
    }
    const { error } = await requester.serviceRole
      .from("profiles")
      .update({ account_status: fields.accountStatus })
      .eq("user_id", id);
    if (error) return NextResponse.json({ message: "We could not update the account status." }, { status: 500 });
  }

  const fullName = typeof fields.fullName === "string" ? fields.fullName.trim() : null;
  const email = typeof fields.email === "string" ? fields.email.trim().toLowerCase() : null;
  const username = typeof fields.username === "string" ? fields.username.trim().toLowerCase() : null;

  if (fullName !== null && (!fullName || fullName.length > 100)) {
    return NextResponse.json({ message: "Enter a full name between 1 and 100 characters." }, { status: 400 });
  }
  if (email !== null && (email.length > 254 || !emailPattern.test(email))) {
    return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
  }
  if (username !== null && username !== "" && !/^[a-z0-9_.-]{3,30}$/i.test(username)) {
    return NextResponse.json({ message: "Username must be 3 to 30 characters using letters, numbers, dots, underscores, or hyphens." }, { status: 400 });
  }

  if (username) {
    const { data: duplicate } = await requester.serviceRole
      .from("profiles")
      .select("user_id")
      .ilike("username", username)
      .neq("user_id", id)
      .maybeSingle();
    if (duplicate) return NextResponse.json({ message: "That username is already in use." }, { status: 409 });
  }

  if (email) {
    const { data: users } = await requester.serviceRole.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const duplicate = users?.users.find((user) => user.id !== id && user.email?.toLowerCase() === email);
    if (duplicate) return NextResponse.json({ message: "That email address is already in use." }, { status: 409 });

    const { error: authError } = await requester.serviceRole.auth.admin.updateUserById(id, {
      email,
      email_confirm: true,
    });
    if (authError) {
      return NextResponse.json({ message: "We could not update the email address." }, { status: 409 });
    }
  }

  const profileUpdate: Record<string, unknown> = {};
  if (fullName !== null) profileUpdate.full_name = fullName;
  if (username !== null) profileUpdate.username = username || null;
  if (Object.keys(profileUpdate).length > 0) {
    const { error: profileError } = await requester.serviceRole
      .from("profiles")
      .update(profileUpdate)
      .eq("user_id", id);
    if (profileError) return NextResponse.json({ message: "We could not update the user profile." }, { status: 500 });
  }

  if (fullName !== null || username !== null) {
    await requester.serviceRole.auth.admin.updateUserById(id, {
      user_metadata: {
        full_name: fullName ?? undefined,
        username: username || null,
      },
    });
  }

  return NextResponse.json({ message: "User updated successfully." });
}
