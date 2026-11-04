import { NextResponse } from "next/server";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedFields = new Set(["fullName", "email", "password"]);

type SignupResponse = {
  user?: { id?: string } | null;
  code?: string;
  error_code?: string;
  msg?: string;
  message?: string;
};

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

  let signupUrl: string;
  try {
    const projectUrl = new URL(supabaseUrl);
    if (projectUrl.protocol !== "https:" && projectUrl.hostname !== "localhost") {
      return errorResponse("Registration is temporarily unavailable.", 503);
    }
    signupUrl = new URL("/auth/v1/signup", projectUrl).toString();
  } catch {
    return errorResponse("Registration is temporarily unavailable.", 503);
  }

  try {
    const response = await fetch(signupUrl, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password,
        data: { full_name: fullName },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const result = (await response.json().catch(() => null)) as SignupResponse | null;

    if (!response.ok) {
      const providerError = `${result?.error_code ?? result?.code ?? ""} ${result?.msg ?? result?.message ?? ""}`.toLowerCase();

      if (response.status === 429) {
        return errorResponse("Too many registration attempts. Please wait and try again.", 429);
      }

      if (
        response.status === 409 ||
        providerError.includes("already_registered") ||
        providerError.includes("user_already_exists") ||
        providerError.includes("already been registered")
      ) {
        return errorResponse(
          "We could not create that account. Try signing in if you have registered before.",
          409,
        );
      }

      if (response.status === 400 || response.status === 422) {
        return errorResponse("Registration details were rejected. Check them and try again.", 400);
      }

      return errorResponse("Registration is temporarily unavailable.", 502);
    }

    if (!result?.user?.id) {
      return errorResponse("Registration is temporarily unavailable.", 502);
    }

    return NextResponse.json(
      {
        message:
          "Registration received. Your account is Pending approval. Check your email if address confirmation is enabled.",
      },
      { status: 201 },
    );
  } catch {
    return errorResponse("Registration is temporarily unavailable. Please try again.", 502);
  }
}