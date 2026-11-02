import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedFields = new Set(["fullName", "email", "password"]);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  const contentLength = Number(request.headers.get("content-length") ?? 0);

  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return errorResponse("Send registration details as JSON.", 415);
  }

  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return errorResponse("Registration details are too large.", 413);
  }

  let body: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) {
      return errorResponse("Provide a name, valid email, and password.", 400);
    }

    const decoder = new TextDecoder();
    let rawBody = "";
    let bytesRead = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        bytesRead += value.byteLength;
        if (bytesRead > 4096) {
          await reader.cancel().catch(() => undefined);
          return errorResponse("Registration details are too large.", 413);
        }

        rawBody += decoder.decode(value, { stream: true });
      }

      rawBody += decoder.decode();
    } finally {
      reader.releaseLock();
    }

    body = JSON.parse(rawBody) as unknown;
  } catch {
    return errorResponse("The registration request is not valid JSON.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse("Provide a name, valid email, and password.", 400);
  }

  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((field) => !allowedFields.has(field))) {
    return errorResponse("The request contains unsupported fields.", 400);
  }

  const fullName = typeof fields.fullName === "string" ? fields.fullName.trim() : "";
  const email = typeof fields.email === "string" ? fields.email.trim().toLowerCase() : "";
  const password = typeof fields.password === "string" ? fields.password : "";

  if (!fullName || fullName.length > 100) {
    return errorResponse("Enter a name between 1 and 100 characters.", 400);
  }

  if (email.length > 254 || !emailPattern.test(email)) {
    return errorResponse("Enter a valid email address.", 400);
  }

  if (password.length < 12 || password.length > 128) {
    return errorResponse("Use a password between 12 and 128 characters.", 400);
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return errorResponse("Registration is temporarily unavailable.", 503);
  }

  let projectUrl: URL;
  try {
    projectUrl = new URL(supabaseUrl);
    const isLocalProject = ["localhost", "127.0.0.1", "[::1]"].includes(projectUrl.hostname);
    if (projectUrl.protocol !== "https:" && !(projectUrl.protocol === "http:" && isLocalProject)) {
      return errorResponse("Registration is temporarily unavailable.", 503);
    }
  } catch {
    return errorResponse("Registration is temporarily unavailable.", 503);
  }

  try {
    const supabase = createClient(projectUrl.toString(), supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
      global: {
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }),
      },
    });

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
      },
    });

    if (error) {
      const providerError = `${error.code ?? ""} ${error.message}`.toLowerCase();

      if (error.status === 429 || providerError.includes("over_email_send_rate_limit")) {
        return errorResponse("Too many registration attempts. Please wait and try again.", 429);
      }

      if (
        error.status === 409 ||
        providerError.includes("already_registered") ||
        providerError.includes("user_already_exists") ||
        providerError.includes("email_exists") ||
        providerError.includes("already been registered")
      ) {
        return errorResponse(
          "We could not create that account. Try signing in if you have registered before.",
          409,
        );
      }

      if (error.status === 400 || error.status === 422) {
        return errorResponse("Registration details were rejected. Check them and try again.", 400);
      }

      console.error("Supabase registration failed.", error);
      return errorResponse("Registration is temporarily unavailable.", 502);
    }

    if (!data.user?.id) {
      console.error("Supabase registration returned no user.");
      return errorResponse("Registration is temporarily unavailable.", 502);
    }

    return NextResponse.json(
      {
        message:
          "Registration received. Your account is Pending approval. Check your email if address confirmation is enabled.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Supabase registration request failed.", error);
    return errorResponse("Registration is temporarily unavailable. Please try again.", 502);
  }
}