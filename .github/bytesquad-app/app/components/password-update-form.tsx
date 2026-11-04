"use client";

import Link from "next/link";
import { useActionState } from "react";
import { updatePassword, type PasswordUpdateState } from "../auth-actions";

const initialState: PasswordUpdateState = { error: null, updated: false };

export default function PasswordUpdateForm() {
  const [state, formAction, isPending] = useActionState(updatePassword, initialState);

  if (state.updated) {
    return (
      <div className="mt-8 space-y-5">
        <p className="border-l-4 border-[#52734b] bg-[#52734b]/10 px-4 py-4 text-sm leading-6 text-[#244b33]" role="status">
          Your password has been updated. Sign in with your new password to continue.
        </p>
        <Link className="flex h-12 w-full items-center justify-center bg-[#a54c37] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#873b2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183b32]" href="/login">
          Continue to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="mt-8 space-y-5">
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="password">
          New password <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="new-password"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="password"
          maxLength={128}
          minLength={12}
          name="password"
          required
          type="password"
        />
        <p className="mt-2 text-xs leading-5 text-[#59675d]">Use 12 to 128 characters.</p>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="confirmation">
          Confirm new password <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="new-password"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="confirmation"
          maxLength={128}
          minLength={12}
          name="confirmation"
          required
          type="password"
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
        {isPending ? "Updating password..." : "Update password"}
        {!isPending && <span aria-hidden="true">&#8594;</span>}
      </button>
    </form>
  );
}