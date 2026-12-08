import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import {
  createStorefrontOrderLookupHandler,
  getTrustedStorefrontClientAddress
} from "../_shared/storefront-order-lookup.js";
import { corsHeadersForOrigin, isApprovedStorefrontOrigin } from "../_shared/storefront-cors.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const rateLimitSecret = Deno.env.get("STOREFRONT_LOOKUP_RATE_LIMIT_SECRET");
const configuredOrigins = Deno.env.get("STORE_FRONTEND_ORIGINS");
const serverClient = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  })
  : null;

let rateKeyImport: Promise<CryptoKey> | null = null;

async function hmacRateKey(scope: string, value: string): Promise<string> {
  if (!rateLimitSecret || new TextEncoder().encode(rateLimitSecret).byteLength < 32) {
    throw new Error("Rate-limit secret is unavailable or too short.");
  }
  rateKeyImport ??= crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(rateLimitSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const key = await rateKeyImport;
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`storefront-guest-order-lookup:${scope}:${value}`)
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const handleLookup = createStorefrontOrderLookupHandler({
  isApprovedOrigin: (origin) => isApprovedStorefrontOrigin(origin, configuredOrigins),
  corsHeaders: (request) => corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins),
  getClientAddress: getTrustedStorefrontClientAddress,
  consumeRateLimit: async (clientAddress, transactionNo) => {
    if (!serverClient) return { allowed: false, error: { code: "MISSING_SERVER_CONFIG" } };
    const ipKey = await hmacRateKey("ip", clientAddress);
    const transactionKey = transactionNo
      ? await hmacRateKey("transaction", transactionNo)
      : null;
    const { data, error } = await serverClient.rpc("storefront_consume_guest_order_lookup_attempt", {
      p_ip_key: ipKey,
      p_transaction_key: transactionKey
    });
    return { allowed: data === true, error };
  },
  lookupOrder: async (transactionNo, accessCode) => {
    if (!serverClient) return { data: null, error: { code: "MISSING_SERVER_CONFIG" } };
    const { data, error } = await serverClient.rpc("storefront_order_lookup", {
      p_transno: transactionNo,
      p_access_code: accessCode
    });
    return { data, error };
  },
  logError: (event, code) => console.error(event, { code })
});

Deno.serve(async (request: Request) => {
  if (
    !serverClient
    || !rateLimitSecret
    || new TextEncoder().encode(rateLimitSecret).byteLength < 32
  ) {
    console.error("Storefront order lookup is missing required server configuration.");
    return new Response(JSON.stringify({ error: "Order lookup is temporarily unavailable." }), {
      status: 503,
      headers: corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins)
    });
  }
  try {
    return await handleLookup(request);
  } catch {
    console.error("Storefront order lookup endpoint failed.");
    return new Response(JSON.stringify({ error: "Order lookup is temporarily unavailable." }), {
      status: 502,
      headers: corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins)
    });
  }
});
