import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import LoginForm from "../components/login-form";
import { getAccountState } from "../../lib/auth/account-state";

export const metadata: Metadata = {
  title: "Sign in | BYTESQUAD",
  description: "Sign in to the BYTESQUAD project workspace.",
};

export default async function LoginPage() {
  const account = await getAccountState();
  if (account.authenticated) {
    redirect(account.status === "approved" ? "/dashboard" : "/pending");
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f2f1e8] px-5 py-10 text-[#183b32] sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(#9ba99a_0.7px,transparent_0.7px)] [background-size:18px_18px]"
      />
      <div className="relative grid w-full max-w-5xl overflow-hidden border border-[#d1d6c9] bg-[#fbfaf5] shadow-[0_24px_70px_rgba(24,59,50,0.12)] md:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-[#183b32] p-7 text-[#f2f1e8] sm:p-10 md:min-h-[650px]">
          <div aria-hidden="true" className="absolute -right-20 -top-20 h-72 w-72 rounded-full border border-[#66816e]/50" />
          <div aria-hidden="true" className="absolute -right-8 -top-8 h-48 w-48 rounded-full border border-[#66816e]/50" />
          <p className="relative text-sm font-semibold uppercase">
            BYTESQUAD <span className="text-[#d4e58c]">/ MEMBER ACCESS</span>
          </p>
          <div className="relative mt-12 max-w-sm md:mt-0">
            <p className="mb-4 text-xs font-semibold uppercase text-[#d4e58c]">Good to have you back</p>
            <h1 className="text-4xl font-semibold leading-[1.05] sm:text-5xl">
              Your team.
              <br />
              Your next
              <br />
              <span className="text-[#d4e58c]">big idea.</span>
            </h1>
            <p className="mt-6 max-w-xs text-sm leading-6 text-[#d7dfd4]">
              Sign in to continue to the project workspace. Accounts awaiting administrator approval will see their request status.
            </p>
          </div>
          <p className="relative mt-10 text-xs text-[#b8c8bb]">TEAMWORK STARTS HERE</p>
        </aside>

        <section className="flex items-center px-6 py-9 sm:px-10 sm:py-12 lg:px-14">
          <div className="w-full max-w-md">
            <p className="text-xs font-semibold uppercase text-[#a54c37]">Member sign in</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight sm:text-4xl">Welcome back</h2>
            <p className="mt-3 text-sm leading-6 text-[#59675d]">
              Use the email address and password associated with your account.
            </p>
            <LoginForm />
            <p className="mt-6 text-sm text-[#59675d]">
              New to BYTESQUAD?{" "}
              <Link className="font-semibold text-[#183b32] underline underline-offset-4" href="/register">
                Request an account
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}