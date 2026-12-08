import { NextRequest, NextResponse } from "next/server";
import { requireSuperadminRequester } from "../../../../lib/auth/admin";

export async function GET(request: NextRequest) {
  const requester = await requireSuperadminRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  const search = request.nextUrl.searchParams.get("search")?.trim().toLowerCase() ?? "";

  try {
    const { data: profiles, error } = await requester.serviceRole
      .from("profiles")
      .select("user_id, full_name, username, role, account_status, status, created_at")
      .eq("role", "user")
      .eq("status", "approved")
      .eq("account_status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ message: "We could not load eligible users." }, { status: 500 });
    }

    const { data: authData, error: authError } = await requester.serviceRole.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (authError) {
      return NextResponse.json({ message: "We could not load eligible accounts." }, { status: 500 });
    }

    const authById = new Map(authData.users.map((user) => [user.id, user]));
    const users = (profiles ?? [])
      .map((profile) => {
        const authUser = authById.get(profile.user_id);
        return {
          id: profile.user_id,
          fullName: profile.full_name ?? "",
          email: authUser?.email ?? "",
          username: profile.username ?? "",
          role: profile.role,
          accountStatus: profile.account_status,
          status: profile.status,
          createdAt: authUser?.created_at ?? profile.created_at,
        };
      })
      .filter((user) => {
        if (!search) return true;
        return [user.fullName, user.email, user.username].some((value) => value.toLowerCase().includes(search));
      });

    return NextResponse.json({ users });
  } catch {
    return NextResponse.json({ message: "We could not load eligible users." }, { status: 500 });
  }
}
