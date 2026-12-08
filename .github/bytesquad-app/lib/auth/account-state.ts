import { createClient } from "../supabase/server";

export async function getAccountState() {
  const supabase = await createClient();
  const { data: { claims } } = await supabase.auth.getClaims();

  if (typeof claims?.sub !== "string") {
    return { authenticated: false, status: null, role: null, accountStatus: null };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("status, role, account_status")
    .eq("user_id", claims.sub)
    .maybeSingle();

  return {
    authenticated: true,
    status: error ? null : profile?.status?.toLowerCase() ?? null,
    role: error ? null : profile?.role?.toLowerCase() ?? null,
    accountStatus: error ? null : profile?.account_status?.toLowerCase() ?? null,
  };
}