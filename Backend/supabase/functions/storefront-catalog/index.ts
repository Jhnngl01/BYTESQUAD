import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { readPublicCatalog } from "../_shared/storefront-catalog.js";
import { corsHeadersForOrigin, isApprovedStorefrontOrigin } from "../_shared/storefront-cors.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const configuredOrigins = Deno.env.get("STORE_FRONTEND_ORIGINS");

function originResponse(request: Request, status: number, body: Record<string, unknown>) {
  const corsHeaders = corsHeadersForOrigin(request.headers.get("Origin"), configuredOrigins);
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function manilaDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  const corsHeaders = corsHeadersForOrigin(origin, configuredOrigins);
  if (request.method === "OPTIONS") {
    if (!isApprovedStorefrontOrigin(origin, configuredOrigins)) {
      return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers: corsHeaders });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (origin && !isApprovedStorefrontOrigin(origin, configuredOrigins)) {
    return originResponse(request, 403, { error: "Origin not allowed." });
  }
  if (request.method !== "POST") return originResponse(request, 405, { error: "Method not allowed." });
  if (!supabaseUrl || !anonKey) {
    console.error("Storefront catalog endpoint is missing public Supabase configuration.");
    return originResponse(request, 503, { error: "The product catalog service is not configured." });
  }

  try {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const result = await readPublicCatalog(client, manilaDate());
    const catalogState = result.productError ? "error"
      : result.priceHistoryError ? "partial"
        : "live";
    if (result.productError) {
      console.error("Storefront product catalog query failed.", {
        code: result.productError.code,
        rowsReturned: result.productError.rowsReturned
      });
    }
    if (result.priceHistoryError) {
      console.error("Storefront price-history query failed.", {
        code: result.priceHistoryError.code,
        rowsReturned: result.priceHistoryError.rowsReturned
      });
    }
    return originResponse(request, 200, { ...result, catalogState });
  } catch (error) {
    console.error("Storefront catalog endpoint failed.", {
      message: error instanceof Error ? error.message : "Unknown catalog error."
    });
    return originResponse(request, 502, { error: "The product catalog could not be loaded." });
  }
});
