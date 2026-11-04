"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn, type AuthActionState } from "../auth-actions";

const initialState: AuthActionState = { error: null };

export default function LoginForm() {
  const [state, formAction, isPending] = useActionState(signIn, initialState);

  return (
    <form action={formAction} className="mt-8 space-y-5">
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="email">
          Email address <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="email"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="email"
          maxLength={254}
          name="email"
          required
          type="email"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="password">
          Password <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="current-password"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="password"
          maxLength={128}
          name="password"
          required
          type="password"
        />
        <div className="mt-2 text-right">
          <Link className="text-xs font-semibold text-[#183b32] underline underline-offset-4" href="/forgot-password">
            Forgot password?
          </Link>
        </div>
      </div>

      {state.error && (
        <p
          aria-live="assertive"
          className="border-l-4 border-[#a54c37] bg-[#a54c37]/8 px-3 py-3 text-sm leading-5 text-[#7b3025]"
          role="alert"
        >
          {state.error}
        </p>
      )}

      <button
        aria-busy={isPending}
        className="flex h-12 w-full items-center justify-center gap-3 bg-[#a54c37] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#873b2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183b32] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Signing in..." : "Sign in"}
        {!isPending && <span aria-hidden="true">&#8594;</span>}
      </button>
    </form>
  );
}