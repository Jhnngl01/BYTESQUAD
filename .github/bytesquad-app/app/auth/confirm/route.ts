import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../lib/supabase/server";
import { getAppOrigin } from "../../../lib/auth/app-url";

const resetCookieName = "bytesquad-password-reset";

function redirectToReset(origin: string, invalid: boolean) {
  const destination = new URL("/reset-password", origin);
  if (invalid) destination.searchParams.set("error", "invalid");

  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  let appOrigin: string;
  try {
    appOrigin = getAppOrigin();
  } catch {
    const response = NextResponse.json({ message: "Password reset is unavailable." }, { status: 503 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (!tokenHash || tokenHash.length > 512 || type !== "recovery") {
    return redirectToReset(appOrigin, true);
  }

  const response = redirectToReset(appOrigin, true);
  response.headers.set("Location", new URL("/reset-password", appOrigin).toString());
  try {
    const supabase = await createClient(response);
    const { data, error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });

    if (error || !data.session || !data.user) {
      response.headers.set("Location", new URL("/reset-password?error=invalid", appOrigin).toString());
      return response;
    }

    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    if (claimsError || claimsData.claims?.sub !== data.user.id) {
      response.headers.set("Location", new URL("/reset-password?error=invalid", appOrigin).toString());
      return response;
    }

    response.cookies.set(resetCookieName, "verified", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 10 * 60,
    });

    return response;
  } catch {
    response.headers.set("Location", new URL("/reset-password?error=invalid", appOrigin).toString());
    return response;
  }
}