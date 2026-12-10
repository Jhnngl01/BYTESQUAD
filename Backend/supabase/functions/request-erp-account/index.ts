import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import {
  getRequestClientIp,
  isDuplicateInviteError,
  parseAccessRequest
} from "../_shared/erp-access-request.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const rateLimitSecret = Deno.env.get("ERP_ACCESS_REQUEST_RATE_LIMIT_SECRET");
const allowedOrigins = new Set([
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  ...(Deno.env.get("ERP_ACCESS_REQUEST_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
]);

const adminClient = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })
  : null;

const acceptedMessage = "If this request can be processed, check your email for a secure link. Follow it to set your password and return to sign in. An Admin or Super Admin must approve your access first.";

function response(origin: string, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
      "Vary": "Origin"
    }
  });
}

async function hashBucket(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumeRateLimit(bucketKey: string, windowSeconds: number, maxRequests: number) {
  if (!adminClient) throw new Error("Account-request service is unavailable.");
  const { data, error } = await adminClient.rpc("consume_erp_access_request_rate_limit", {
    p_bucket_key: bucketKey,
    p_window_seconds: windowSeconds,
    p_max_requests: maxRequests
  });
  if (error) {
    console.error("Could not enforce account-request rate limit.", { code: error.code ?? null });
    throw new Error("Rate limiting is unavailable.");
  }
  return data === true;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin") ?? "";
  if (!origin || !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ error: "This origin is not allowed." }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }
  if (request.method === "OPTIONS") {
    return response(origin, 200, { ok: true });
  }
  if (request.method !== "POST") {
    return response(origin, 405, { error: "Method not allowed." });
  }
  if (!adminClient || !rateLimitSecret) {
    console.error("Account-request function is missing required server configuration.");
    return response(origin, 503, { error: "Account requests are not available right now." });
  }

  let requestData: ReturnType<typeof parseAccessRequest>;
  try {
    requestData = parseAccessRequest(await request.json());
  } catch (error) {
    return response(origin, 400, {
      error: error instanceof TypeError ? error.message : "A valid JSON request body is required."
    });
  }

  const clientIp = getRequestClientIp(request.headers);
  if (!clientIp) {
    return response(origin, 400, { error: "The request could not be verified. Please try again." });
  }

  try {
    const ipBucket = await hashBucket(rateLimitSecret, `ip:${clientIp}`);
    const emailBucket = await hashBucket(rateLimitSecret, `email:${requestData.email}`);
    if (!await consumeRateLimit(ipBucket, 3600, 5)
      || !await consumeRateLimit(emailBucket, 86400, 3)) {
      return response(origin, 429, { error: "Too many requests. Please try again later." });
    }
  } catch {
    return response(origin, 503, { error: "Account requests are not available right now." });
  }

  const loginUrl = new URL("/Frontend/Login/index.html", origin);
  loginUrl.searchParams.set("update-password", "1");
  loginUrl.searchParams.set("account", "pending");
  const { data, error } = await adminClient.auth.admin.inviteUserByEmail(requestData.email, {
    data: {
      first_name: requestData.firstName,
      last_name: requestData.lastName,
      full_name: requestData.fullName,
      access_request_status: "requesting"
    },
    redirectTo: loginUrl.href
  });
  if (error) {
    if (isDuplicateInviteError(error)) {
      return response(origin, 202, { message: acceptedMessage });
    }
    console.error("Could not send an account-request email.", {
      code: error.code ?? null,
      status: error.status ?? null
    });
    return response(origin, 502, { error: "The account request email could not be sent. Please try again later." });
  }
  if (!data.user) {
    console.error("Account invitation returned no user.");
    return response(origin, 502, { error: "The account request could not be completed. Please try again later." });
  }

  const { error: metadataError } = await adminClient.auth.admin.updateUserById(data.user.id, {
    app_metadata: {
      ...data.user.app_metadata,
      role: "user",
      status: "pending"
    }
  });
  if (metadataError) {
    console.error("Could not mark the invited account as pending.", {
      code: metadataError.code ?? null,
      status: metadataError.status ?? null
    });
    return response(origin, 502, { error: "The account request could not be completed. Please contact an administrator." });
  }

  return response(origin, 202, { message: acceptedMessage });
});
