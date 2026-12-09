import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { normalizeCheckoutPayload } from "../_shared/storefront-checkout.js";
import { corsHeadersForOrigin, isApprovedStorefrontOrigin } from "../_shared/storefront-cors.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const configuredOrigins = Deno.env.get("STORE_FRONTEND_ORIGINS");

function originResponse(request: Request, status: number, body: Record<string, unknown>) {
  const corsHeaders = corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins);
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (request: Request) => {
  const corsHeaders = corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins);
  if (request.method === "OPTIONS") {
    if (!isApprovedStorefrontOrigin(request.headers.get("Origin"), configuredOrigins)) {
      return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers: corsHeaders });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.headers.has("Origin") && !isApprovedStorefrontOrigin(request.headers.get("Origin"), configuredOrigins)) {
    return originResponse(request, 403, { error: "Origin not allowed." });
  }
  if (request.method !== "POST") return originResponse(request, 405, { error: "Method not allowed." });
  if (!supabaseUrl || !anonKey) {
    console.error("Storefront checkout endpoint is missing public Supabase configuration.");
    return originResponse(request, 503, { error: "Checkout is not configured." });
  }

  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return originResponse(request, 401, { error: "A guest checkout session is required." });

  let payload: ReturnType<typeof normalizeCheckoutPayload>;
  try {
    payload = normalizeCheckoutPayload(await request.json());
  } catch (error) {
    return originResponse(request, 400, {
      error: error instanceof Error ? error.message : "The checkout details are invalid."
    });
  }

  const client = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: userResult, error: userError } = await client.auth.getUser();
  const user = userResult?.user;
  if (userError || !user) return originResponse(request, 401, { error: "Your guest checkout session could not be confirmed." });

  const { data, error } = await client.rpc("storefront_guest_checkout", {
    p_customer_name: payload.customerName,
    p_address: payload.address,
    p_contact_email: payload.contactEmail,
    p_payterm: payload.paymentTerm,
    p_items: payload.items,
    p_idempotency_key: payload.idempotencyKey,
    p_terms_acknowledged: payload.termsAccepted,
    p_order_access_code: payload.orderAccessCode
  });
  if (error) {
    console.error("Storefront checkout RPC failed.", {
      code: error.code ?? null,
      message: error.message ?? "Unknown database error."
    });
    if (error.code === "42501") return originResponse(request, 403, { error: "Your guest checkout session is not authorized to place this order." });
    if (error.code === "22023") return originResponse(request, 400, { error: error.message });
    if (error.code === "23505" || error.code === "P0001") return originResponse(request, 409, { error: error.message });
    return originResponse(request, 502, { error: "The order could not be saved. No successful confirmation was received; retry with the same checkout form." });
  }
  if (!data || typeof data !== "object" || typeof data.transactionNo !== "string") {
    console.error("Storefront checkout RPC returned an invalid success response.");
    return originResponse(request, 502, { error: "The order response was invalid. Check Your Orders before retrying." });
  }
  return originResponse(request, 200, { order: data });
});
