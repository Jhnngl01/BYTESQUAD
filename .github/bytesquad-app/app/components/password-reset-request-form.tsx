"use client";

import { useActionState } from "react";
import {
  requestPasswordReset,
  type PasswordResetRequestState,
} from "../auth-actions";

const initialState: PasswordResetRequestState = { error: null, submitted: false };

export default function PasswordResetRequestForm() {
  const [state, formAction, isPending] = useActionState(requestPasswordReset, initialState);

  if (state.submitted) {
    return (
      <p className="mt-8 border-l-4 border-[#52734b] bg-[#52734b]/10 px-4 py-4 text-sm leading-6 text-[#244b33]" role="status">
        If an account exists for that email, we'll send a password reset link. Check your inbox.
      </p>
    );
  }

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

      {state.error && (
        <p aria-live="assertive" className="border-l-4 border-[#a54c37] bg-[#a54c37]/8 px-3 py-3 text-sm leading-5 text-[#7b3025]" role="alert">
          {state.error}
        </p>
      )}

      <button
        aria-busy={isPending}
        className="flex h-12 w-full items-center justify-center gap-3 bg-[#a54c37] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#873b2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183b32] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isPending}
        type="submit"
      >
        {isPending ? "Sending link..." : "Send reset link"}
        {!isPending && <span aria-hidden="true">&#8594;</span>}
      </button>
    </form>
  );
}