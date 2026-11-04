import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { getAccountState } from "../../lib/auth/account-state";
import PasswordUpdateForm from "../components/password-update-form";

export const metadata: Metadata = {
  title: "Choose a new password | BYTESQUAD",
  description: "Choose a new password for your BYTESQUAD account.",
};

type ResetPasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const [cookieStore, account, params] = await Promise.all([
    cookies(),
    getAccountState(),
    searchParams,
  ]);
  const recoveryVerified = cookieStore.get("bytesquad-password-reset")?.value === "verified";
  const canUpdatePassword = recoveryVerified && account.authenticated && params.error !== "invalid";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f2f1e8] px-5 py-10 text-[#183b32] sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(#9ba99a_0.7px,transparent_0.7px)] [background-size:18px_18px]" />
      <section className="relative w-full max-w-xl border border-[#d1d6c9] bg-[#fbfaf5] p-7 shadow-[0_24px_70px_rgba(24,59,50,0.12)] sm:p-10">
        <p className="text-xs font-semibold uppercase text-[#a54c37]">BYTESQUAD / ACCOUNT RECOVERY</p>
        <h1 className="mt-4 text-3xl font-semibold leading-tight sm:text-4xl">
          {canUpdatePassword ? "Choose a new password" : "Reset link unavailable"}
        </h1>
        {canUpdatePassword ? (
          <>
            <p className="mt-4 text-sm leading-6 text-[#59675d]">Choose a new password for your account.</p>
            <PasswordUpdateForm />
          </>
        ) : (
          <>
            <p className="mt-4 text-sm leading-6 text-[#59675d]">
              This reset link is invalid, expired, or has already been used. Request a new link to continue.
            </p>
            <Link className="mt-8 flex h-12 items-center justify-center bg-[#a54c37] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#873b2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183b32]" href="/forgot-password">
              Request another reset link
            </Link>
          </>
        )}
      </section>
    </main>
  );
}