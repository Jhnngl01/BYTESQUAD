import { redirect } from "next/navigation";
import { signOut } from "../auth-actions";
import { getAccountState } from "../../lib/auth/account-state";

export default async function PendingPage() {
  const account = await getAccountState();
  if (!account.authenticated) redirect("/login");
  if (account.status === "approved") redirect("/dashboard");

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f2f1e8] px-5 py-10 text-[#183b32] sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(#9ba99a_0.7px,transparent_0.7px)] [background-size:18px_18px]" />
      <section className="relative w-full max-w-xl border border-[#d1d6c9] bg-[#fbfaf5] p-7 shadow-[0_24px_70px_rgba(24,59,50,0.12)] sm:p-10">
        <p className="text-xs font-semibold uppercase text-[#a54c37]">BYTESQUAD / ACCOUNT REVIEW</p>
        <h1 className="mt-4 text-3xl font-semibold leading-tight sm:text-4xl">Your request is pending</h1>
        <p className="mt-4 text-sm leading-6 text-[#59675d]">
          Your account is signed in, but workspace access is not available until an administrator approves it. Please check back after your approval.
        </p>
        <form action={signOut} className="mt-8">
          <button className="h-12 bg-[#183b32] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#285346] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a54c37]" type="submit">
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}