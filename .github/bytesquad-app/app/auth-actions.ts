"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "../lib/supabase/server";
import { getAppOrigin } from "../lib/auth/app-url";

export type AuthActionState = {
  error: string | null;
};

export type PasswordResetRequestState = {
  error: string | null;
  submitted: boolean;
};

export type PasswordUpdateState = {
  error: string | null;
  updated: boolean;
};

const invalidCredentialsMessage =
  "We couldn't sign you in. Check your email and password, then try again.";

function clearAuthCookies(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  cookieStore.getAll()
    .filter(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
    .forEach(({ name }) => cookieStore.delete(name));
  cookieStore.delete("bytesquad-password-reset");
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestPasswordReset(
  _previousState: PasswordResetRequestState,
  formData: FormData,
): Promise<PasswordResetRequestState> {
  const emailValue = formData.get("email");
  const email = typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";

  if (!email || email.length > 254 || !emailPattern.test(email)) {
    return { error: "Enter a valid email address.", submitted: false };
  }

  try {
    const appOrigin = getAppOrigin();
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: new URL("/auth/confirm", appOrigin).toString(),
    });
  } catch {
    // Keep the response identical for unknown emails and Auth service failures.
  }

  return { error: null, submitted: true };
}

export async function updatePassword(
  _previousState: PasswordUpdateState,
  formData: FormData,
): Promise<PasswordUpdateState> {
  const passwordValue = formData.get("password");
  const confirmationValue = formData.get("confirmation");
  const password = typeof passwordValue === "string" ? passwordValue : "";
  const confirmation = typeof confirmationValue === "string" ? confirmationValue : "";

  if (password.length < 12 || password.length > 128) {
    return { error: "Use a password between 12 and 128 characters.", updated: false };
  }

  if (password !== confirmation) {
    return { error: "Passwords do not match.", updated: false };
  }

  const cookieStore = await cookies();
  if (cookieStore.get("bytesquad-password-reset")?.value !== "verified") {
    return {
      error: "This reset link is invalid or expired. Request a new one to continue.",
      updated: false,
    };
  }

  try {
    const supabase = await createClient();
    const { data: { claims }, error: claimsError } = await supabase.auth.getClaims();
    const hasOtpRecoveryMethod =
      Array.isArray(claims?.amr) &&
      claims.amr.some(
        (method) =>
          typeof method === "object" &&
          method !== null &&
          "method" in method &&
          method.method === "otp",
      );

    if (claimsError || typeof claims?.sub !== "string" || !hasOtpRecoveryMethod) {
      clearAuthCookies(cookieStore);
      return {
        error: "This reset link is invalid or expired. Request a new one to continue.",
        updated: false,
      };
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      return {
        error: "We couldn't update your password. The reset link may have expired; request a new one to continue.",
        updated: false,
      };
    }

    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    clearAuthCookies(cookieStore);
    return { error: null, updated: true };
  } catch {
    return { error: "We couldn't update your password. Please try again.", updated: false };
  }
}

export async function signIn(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  const email = typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length === 0 ||
    password.length > 128
  ) {
    return { error: "Enter a valid email address and password." };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.user) {
      return { error: invalidCredentialsMessage };
    }

    const { data: { claims } } = await supabase.auth.getClaims();
    if (typeof claims?.sub !== "string") {
      await supabase.auth.signOut();
      return { error: "Sign-in is temporarily unavailable. Please try again." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("account_status")
      .eq("user_id", claims.sub)
      .maybeSingle();

    if (profile?.account_status === "blocked") {
      await supabase.auth.signOut();
      return { error: "This account is blocked. Contact an administrator for help." };
    }
  } catch {
    return { error: "Sign-in is temporarily unavailable. Please try again." };
  }

  redirect("/dashboard");
}

export async function signOut() {
  const cookieStore = await cookies();

  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    clearAuthCookies(cookieStore);
    redirect("/login");
  }

  clearAuthCookies(cookieStore);

  redirect("/login");
}