import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient as createSessionClient } from "../supabase/server";

export type AdminProfile = {
  user_id: string;
  full_name: string;
  role: "superadmin" | "admin" | "user";
  username: string | null;
  account_status: "active" | "blocked";
  status: string;
  created_at: string;
};

export function createServiceRoleClient() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase service role is not configured.");
  }

  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireUserManagementRequester() {
  const sessionClient = await createSessionClient();
  const { data: claimsData, error: claimsError } = await sessionClient.auth.getClaims();
  const userId = typeof claimsData?.claims?.sub === "string"
    ? claimsData.claims.sub
    : null;

  if (claimsError || typeof userId !== "string") {
    return { error: "unauthenticated" as const, status: 401 };
  }

  const serviceRole = createServiceRoleClient();
  const { data: profile, error } = await serviceRole
    .from("profiles")
    .select("user_id, role, account_status")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !profile) {
    return { error: "profile" as const, status: 403 };
  }

  if (profile.role !== "admin" && profile.role !== "superadmin") {
    return { error: "forbidden" as const, status: 403 };
  }

  if (profile.account_status === "blocked") {
    return { error: "blocked" as const, status: 403 };
  }

  return { error: null, userId, role: profile.role as "admin" | "superadmin", serviceRole };
}

export function errorResponse(message: string, status: number) {
  return Response.json({ message }, { status });
}
