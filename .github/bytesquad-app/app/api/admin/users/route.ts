import { NextRequest, NextResponse } from "next/server";
import { requireUserManagementRequester } from "../../../../lib/auth/admin";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: NextRequest) {
  const requester = await requireUserManagementRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  const search = request.nextUrl.searchParams.get("search")?.trim().toLowerCase() ?? "";
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(50, Math.max(5, Number(request.nextUrl.searchParams.get("limit") ?? 10) || 10));

  try {
    const { data: profileRows, error: profileError } = await requester.serviceRole
      .from("profiles")
      .select("user_id, full_name, role, username, account_status, status, created_at")
      .eq("role", "user")
      .order("created_at", { ascending: false });

    if (profileError) {
      return NextResponse.json({ message: "We could not load users." }, { status: 500 });
    }

    const profileIds = (profileRows ?? []).map((profile) => profile.user_id);
    const authUsers: Array<{
      id: string;
      email?: string;
      created_at?: string;
      user_metadata?: Record<string, unknown>;
    }> = [];

    if (profileIds.length > 0) {
      let authPage = 1;
      while (true) {
        const { data, error } = await requester.serviceRole.auth.admin.listUsers({ page: authPage, perPage: 1000 });
        if (error) {
          return NextResponse.json({ message: "We could not load user accounts." }, { status: 500 });
        }
        authUsers.push(...(data.users ?? []));
        if (data.users.length < 1000) break;
        authPage += 1;
      }
    }

    const authById = new Map(authUsers.map((user) => [user.id, user]));
    const users = (profileRows ?? [])
      .map((profile) => {
        const authUser = authById.get(profile.user_id);
        return {
          id: profile.user_id,
          fullName: profile.full_name ?? "",
          email: authUser?.email ?? "",
          username: profile.username ?? "",
          role: profile.role,
          accountStatus: profile.account_status,
          approvalStatus: profile.status,
          createdAt: authUser?.created_at ?? profile.created_at,
        };
      })
      .filter((user) => {
        if (!search) return true;
        return [user.fullName, user.email, user.username]
          .some((value) => value.toLowerCase().includes(search));
      });

    const total = users.length;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(page, pageCount);
    const start = (currentPage - 1) * limit;

    return NextResponse.json({ users: users.slice(start, start + limit), page: currentPage, pageCount, total });
  } catch {
    return NextResponse.json({ message: "We could not load users." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const requester = await requireUserManagementRequester();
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
    return NextResponse.json({ message: "Provide valid user details." }, { status: 400 });
  }

  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((field) => !new Set(["fullName", "email", "username", "password", "confirmation"]).has(field))) {
    return NextResponse.json({ message: "The request contains unsupported fields." }, { status: 400 });
  }

  const fullName = typeof fields.fullName === "string" ? fields.fullName.trim() : "";
  const email = typeof fields.email === "string" ? fields.email.trim().toLowerCase() : "";
  const username = typeof fields.username === "string" ? fields.username.trim().toLowerCase() : "";
  const password = typeof fields.password === "string" ? fields.password : "";
  const confirmation = typeof fields.confirmation === "string" ? fields.confirmation : "";

  if (!fullName || fullName.length > 100) return NextResponse.json({ message: "Enter a full name between 1 and 100 characters." }, { status: 400 });
  if (email.length > 254 || !emailPattern.test(email)) return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
  if (username && !/^[a-z0-9_.-]{3,30}$/i.test(username)) return NextResponse.json({ message: "Username must be 3 to 30 characters using letters, numbers, dots, underscores, or hyphens." }, { status: 400 });
  if (password.length < 12 || password.length > 128) return NextResponse.json({ message: "Use a password between 12 and 128 characters." }, { status: 400 });
  if (password !== confirmation) return NextResponse.json({ message: "Passwords do not match." }, { status: 400 });

  try {
    if (username) {
      const { data: duplicate } = await requester.serviceRole
        .from("profiles")
        .select("user_id")
        .ilike("username", username)
        .maybeSingle();
      if (duplicate) return NextResponse.json({ message: "That username is already in use." }, { status: 409 });
    }

    const { data: authData, error: createError } = await requester.serviceRole.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, username: username || null },
    });

    if (createError || !authData.user) {
      const message = createError?.message.toLowerCase() ?? "";
      if (createError?.status === 409 || message.includes("already") || message.includes("exists") || message.includes("registered")) {
        return NextResponse.json({ message: "That email address is already in use." }, { status: 409 });
      }
      return NextResponse.json({ message: "We could not create the user." }, { status: 400 });
    }

    const { error: profileError } = await requester.serviceRole
      .from("profiles")
      .update({
        full_name: fullName,
        username: username || null,
        role: "user",
        status: "approved",
        account_status: "active",
      })
      .eq("user_id", authData.user.id);

    if (profileError) {
      await requester.serviceRole.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json({ message: "We created the account but could not save the user profile." }, { status: 500 });
    }

    return NextResponse.json({ message: "User created successfully.", userId: authData.user.id }, { status: 201 });
  } catch {
    return NextResponse.json({ message: "We could not create the user." }, { status: 500 });
  }
}
