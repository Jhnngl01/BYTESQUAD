"use client";

import { FormEvent, useEffect, useState } from "react";

type PendingUser = {
  id: string;
  fullName: string;
  email: string;
  username: string;
  status: string;
  accountStatus: string;
  createdAt: string;
};

type EligibleUser = {
  id: string;
  fullName: string;
  email: string;
  username: string;
  role: string;
  accountStatus: string;
  status: string;
  createdAt: string;
};

type Feedback = { kind: "error" | "success"; message: string } | null;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export default function SuperadminManagement() {
  const [tab, setTab] = useState<"pending" | "eligible">("pending");
  const [pending, setPending] = useState<PendingUser[]>([]);
  const [eligible, setEligible] = useState<EligibleUser[]>([]);
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [selected, setSelected] = useState<{ id: string; name: string; email: string } | null>(null);
  const [confirmMode, setConfirmMode] = useState<"approve" | "admin" | null>(null);

  async function loadPending(nextPage = 1, nextSearch = search) {
    setLoading(true);
    setFeedback(null);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "10", search: nextSearch });
      const response = await fetch(`/api/superadmin/pending?${params}`, { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "We could not load pending users.");
      setPending(result.users ?? []);
      setTotal(result.total ?? 0);
      setPage(result.page ?? 1);
      setPageCount(result.pageCount ?? 1);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "We could not load pending users." });
    } finally {
      setLoading(false);
    }
  }

  async function loadEligible(nextSearch = search) {
    setLoading(true);
    setFeedback(null);
    try {
      const params = new URLSearchParams({ search: nextSearch });
      const response = await fetch(`/api/superadmin/eligible?${params}`, { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "We could not load eligible users.");
      setEligible(result.users ?? []);
      setTotal(result.users?.length ?? 0);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "We could not load eligible users." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPending(1, "");
  }, []);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tab === "pending") void loadPending(1, search);
    else void loadEligible(search);
  }

  function switchTab(nextTab: "pending" | "eligible") {
    setTab(nextTab);
    setSearch("");
    setFeedback(null);
    if (nextTab === "pending") void loadPending(1, "");
    else void loadEligible("");
  }

  async function confirmAction() {
    if (!selected || !confirmMode) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const url = confirmMode === "approve"
        ? `/api/superadmin/users/${selected.id}/approve`
        : `/api/superadmin/users/${selected.id}/role`;
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: confirmMode === "admin" ? JSON.stringify({ role: "admin" }) : undefined,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "The request could not be completed.");

      setFeedback({ kind: "success", message: result?.message ?? "User updated successfully." });
      setSelected(null);
      setConfirmMode(null);
      if (tab === "pending") await loadPending(page, search);
      else await loadEligible(search);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "The request could not be completed." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase text-[#a54c37]">Superadmin</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">Pending User Approvals</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#59675d]">
          Superadmins can review registrations and assign Admin privileges to eligible approved users.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#cbd2c7]">
        <button className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === "pending" ? "border-[#183b32] text-[#183b32]" : "border-transparent text-[#59675d]"}`} onClick={() => switchTab("pending")} type="button">Pending Approvals</button>
        <button className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === "eligible" ? "border-[#183b32] text-[#183b32]" : "border-transparent text-[#59675d]"}`} onClick={() => switchTab("eligible")} type="button">Eligible for Admin</button>
      </div>

      {feedback && (
        <p aria-live={feedback.kind === "error" ? "assertive" : "polite"} className={`border-l-4 px-4 py-3 text-sm ${feedback.kind === "error" ? "border-[#a54c37] bg-[#a54c37]/8 text-[#7b3025]" : "border-[#52734b] bg-[#52734b]/10 text-[#244b33]"}`} role={feedback.kind === "error" ? "alert" : "status"}>{feedback.message}</p>
      )}

      <form className="flex gap-2" onSubmit={handleSearch}>
        <label className="sr-only" htmlFor="superadmin-search">Search users</label>
        <input className="h-11 min-w-0 flex-1 border border-[#cbd2c7] bg-white px-3 text-sm outline-none focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15" id="superadmin-search" onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, email, or username" value={search} />
        <button className="h-11 border border-[#183b32] px-4 text-sm font-semibold hover:bg-[#183b32] hover:text-white" type="submit">Search</button>
      </form>

      <div className="overflow-x-auto border border-[#cbd2c7] bg-white">
        {tab === "pending" ? (
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="bg-[#e8eadf] text-xs uppercase text-[#59675d]"><tr><th className="px-4 py-3">Full Name</th><th className="px-4 py-3">Email Address</th><th className="px-4 py-3">Username</th><th className="px-4 py-3">Registration Date</th><th className="px-4 py-3">Account Status</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={6}>Loading pending users...</td></tr> : pending.length === 0 ? <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={6}>No pending users found.</td></tr> : pending.map((user) => (
                <tr className="border-t border-[#dfe3dc]" key={user.id}>
                  <td className="px-4 py-4 font-medium">{user.fullName}</td><td className="px-4 py-4 text-[#59675d]">{user.email}</td><td className="px-4 py-4 text-[#59675d]">{user.username || "—"}</td><td className="px-4 py-4 text-[#59675d]">{formatDate(user.createdAt)}</td>
                  <td className="px-4 py-4"><span className="border border-[#a54c37] bg-[#a54c37]/10 px-2 py-1 text-xs font-semibold text-[#7b3025]">Pending</span></td>
                  <td className="px-4 py-4"><button className="border border-[#52734b] px-3 py-2 text-xs font-semibold text-[#244b33] hover:bg-[#52734b] hover:text-white" onClick={() => { setSelected({ id: user.id, name: user.fullName, email: user.email }); setConfirmMode("approve"); }} type="button">Approve</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="bg-[#e8eadf] text-xs uppercase text-[#59675d]"><tr><th className="px-4 py-3">Full Name</th><th className="px-4 py-3">Email Address</th><th className="px-4 py-3">Username</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={6}>Loading eligible users...</td></tr> : eligible.length === 0 ? <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={6}>No eligible users found.</td></tr> : eligible.map((user) => (
                <tr className="border-t border-[#dfe3dc]" key={user.id}><td className="px-4 py-4 font-medium">{user.fullName}</td><td className="px-4 py-4 text-[#59675d]">{user.email}</td><td className="px-4 py-4 text-[#59675d]">{user.username || "—"}</td><td className="px-4 py-4"><span className="border border-[#cbd2c7] px-2 py-1 text-xs font-semibold">User</span></td><td className="px-4 py-4"><span className="border border-[#52734b] px-2 py-1 text-xs font-semibold text-[#244b33]">Active</span></td><td className="px-4 py-4"><button className="border border-[#183b32] px-3 py-2 text-xs font-semibold hover:bg-[#183b32] hover:text-white" onClick={() => { setSelected({ id: user.id, name: user.fullName, email: user.email }); setConfirmMode("admin"); }} type="button">Assign Admin</button></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {tab === "pending" && !loading && total > 0 && <div className="flex items-center justify-between text-sm text-[#59675d]"><span>{total} pending user{total === 1 ? "" : "s"}</span><div className="flex gap-2"><button className="border border-[#cbd2c7] px-3 py-2 disabled:opacity-40" disabled={page <= 1} onClick={() => void loadPending(page - 1, search)} type="button">Previous</button><span className="px-2 py-2">Page {page} of {pageCount}</span><button className="border border-[#cbd2c7] px-3 py-2 disabled:opacity-40" disabled={page >= pageCount} onClick={() => void loadPending(page + 1, search)} type="button">Next</button></div></div>}

      {selected && confirmMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#183b32]/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold">{confirmMode === "approve" ? "Approve pending user" : "Assign Admin role"}</h2>
            <p className="mt-3 text-sm leading-6 text-[#59675d]"><strong className="text-[#183b32]">{selected.name}</strong><br />{selected.email}</p>
            <p className="mt-3 text-sm leading-6 text-[#59675d]">{confirmMode === "approve" ? "Approving this account will allow the user to access the application, subject to existing authentication rules. The account will remain a regular User." : "This user will receive Admin privileges and will be able to manage regular User accounts."}</p>
            <div className="mt-6 flex justify-end gap-2"><button className="h-11 border border-[#cbd2c7] px-4 text-sm font-semibold" disabled={submitting} onClick={() => { setSelected(null); setConfirmMode(null); }} type="button">Cancel</button><button className="h-11 bg-[#183b32] px-5 text-sm font-semibold text-white disabled:opacity-60" disabled={submitting} onClick={() => void confirmAction()} type="button">{submitting ? "Updating..." : confirmMode === "approve" ? "Approve User" : "Assign Admin"}</button></div>
          </div>
        </div>
      )}
    </section>
  );
}
