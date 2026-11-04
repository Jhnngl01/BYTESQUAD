"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "../lib/supabase/server";

export type AuthActionState = {
  error: string | null;
};

const invalidCredentialsMessage =
  "We couldn't sign you in. Check your email and password, then try again.";

function clearAuthCookies(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  cookieStore.getAll()
    .filter(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
    .forEach(({ name }) => cookieStore.delete(name));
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