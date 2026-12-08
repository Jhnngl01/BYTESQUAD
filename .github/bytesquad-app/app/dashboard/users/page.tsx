import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../../auth-actions";
import { getAccountState } from "../../../lib/auth/account-state";
import UserManagement from "./user-management";

export default async function UserManagementPage() {
  const account = await getAccountState();
  if (!account.authenticated) redirect("/login");
  if (account.status !== "approved") redirect("/pending");
  if (account.accountStatus === "blocked") redirect("/login");
  if (account.role !== "admin" && account.role !== "superadmin") redirect("/dashboard");

  return (
    <main className="min-h-screen bg-[#f2f1e8] px-5 py-8 text-[#183b32] sm:px-8">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between border-b border-[#cbd2c7] pb-5">
        <Link className="text-sm font-semibold uppercase" href="/dashboard">BYTESQUAD <span className="text-[#a54c37]">/ WORKSPACE</span></Link>
        <nav className="flex items-center gap-3">
          <Link className="hidden text-sm font-semibold sm:block" href="/dashboard">Dashboard</Link>
          <form action={signOut}>
            <button className="border border-[#183b32] px-4 py-2 text-sm font-semibold transition-colors hover:bg-[#183b32] hover:text-white" type="submit">Sign out</button>
          </form>
        </nav>
      </header>
      <div className="mx-auto w-full max-w-6xl py-10">
        <UserManagement />
      </div>
    </main>
  );
}
