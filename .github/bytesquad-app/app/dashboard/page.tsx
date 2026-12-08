import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../auth-actions";
import { getAccountState } from "../../lib/auth/account-state";

export default async function DashboardPage() {
  const account = await getAccountState();
  if (!account.authenticated) redirect("/login");
  if (account.status !== "approved") redirect("/pending");
  if (account.accountStatus === "blocked") redirect("/login");

  return (
    <main className="min-h-screen bg-[#f2f1e8] px-5 py-8 text-[#183b32] sm:px-8">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between border-b border-[#cbd2c7] pb-5">
        <p className="text-sm font-semibold uppercase">BYTESQUAD <span className="text-[#a54c37]">/ WORKSPACE</span></p>
        <nav className="flex items-center gap-3">
          {(account.role === "admin" || account.role === "superadmin") && (
            <Link className="hidden text-sm font-semibold sm:block" href="/dashboard/users">User Management</Link>
          )}
          <form action={signOut}>
            <button className="border border-[#183b32] px-4 py-2 text-sm font-semibold transition-colors hover:bg-[#183b32] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a54c37]" type="submit">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <section className="mx-auto w-full max-w-5xl py-14 sm:py-20">
        <p className="text-xs font-semibold uppercase text-[#a54c37]">Member workspace</p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight sm:text-5xl">You're signed in.</h1>
        <p className="mt-4 max-w-xl text-sm leading-6 text-[#59675d]">
          Your BYTESQUAD account is approved. Workspace tools will appear here as they become available.
        </p>
      </section>
    </main>
  );
}