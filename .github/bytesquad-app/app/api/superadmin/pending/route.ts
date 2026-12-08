import { NextRequest, NextResponse } from "next/server";
import { requireSuperadminRequester } from "../../../../lib/auth/admin";

export async function GET(request: NextRequest) {
  const requester = await requireSuperadminRequester();
  if (requester.error) {
    return NextResponse.json({ message: "Forbidden" }, { status: requester.status });
  }

  const search = request.nextUrl.searchParams.get("search")?.trim().toLowerCase() ?? "";
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(50, Math.max(5, Number(request.nextUrl.searchParams.get("limit") ?? 10) || 10));

  try {
    const { data: profiles, error } = await requester.serviceRole
      .from("profiles")
      .select("user_id, full_name, username, status, account_status, created_at")
      .eq("status", "pending")
      .eq("role", "user")
      .eq("account_status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ message: "We could not load pending users." }, { status: 500 });
    }

    const { data: authData, error: authError } = await requester.serviceRole.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (authError) {
      return NextResponse.json({ message: "We could not load registration accounts." }, { status: 500 });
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
          status: profile.status,
          accountStatus: profile.account_status,
          createdAt: authUser?.created_at ?? profile.created_at,
        };
      })
      .filter((user) => {
        if (!search) return true;
        return [user.fullName, user.email, user.username].some((value) => value.toLowerCase().includes(search));
      });

    const total = users.length;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(page, pageCount);
    const start = (currentPage - 1) * limit;

    return NextResponse.json({ users: users.slice(start, start + limit), page: currentPage, pageCount, total });
  } catch {
    return NextResponse.json({ message: "We could not load pending users." }, { status: 500 });
  }
}
