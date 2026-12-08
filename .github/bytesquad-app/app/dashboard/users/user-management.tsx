"use client";

import { FormEvent, useEffect, useState } from "react";

type User = {
  id: string;
  fullName: string;
  email: string;
  username: string;
  role: "user";
  accountStatus: "active" | "blocked";
  approvalStatus: string;
  createdAt: string;
};

type ModalMode = "add" | "edit" | null;

type Feedback = { kind: "error" | "success"; message: string } | null;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export default function UserManagement() {
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selected, setSelected] = useState<User | null>(null);
  const [confirmAction, setConfirmAction] = useState<"block" | "unblock" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function loadUsers(nextPage = page, nextSearch = search) {
    setLoading(true);
    setFeedback(null);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "10", search: nextSearch });
      const response = await fetch(`/api/admin/users?${params}`, { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "We could not load users.");
      setUsers(result.users ?? []);
      setPage(result.page ?? 1);
      setPageCount(result.pageCount ?? 1);
      setTotal(result.total ?? 0);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "We could not load users." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers(1, "");
  }, []);

  function openAdd() {
    setSelected(null);
    setFullName("");
    setEmail("");
    setUsername("");
    setPassword("");
    setConfirmation("");
    setFeedback(null);
    setModalMode("add");
  }

  function openEdit(user: User) {
    setSelected(user);
    setFullName(user.fullName);
    setEmail(user.email);
    setUsername(user.username);
    setPassword("");
    setConfirmation("");
    setFeedback(null);
    setModalMode("edit");
  }

  function closeModal() {
    if (!submitting) setModalMode(null);
  }

  async function submitUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (password && password !== confirmation) {
      setFeedback({ kind: "error", message: "Passwords do not match." });
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = modalMode === "edit";
      const response = await fetch(isEdit ? `/api/admin/users/${selected?.id}` : "/api/admin/users", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEdit
          ? { fullName, email, username }
          : { fullName, email, username, password, confirmation }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "The request could not be completed.");

      setFeedback({ kind: "success", message: result?.message ?? (isEdit ? "User updated successfully." : "User created successfully.") });
      setModalMode(null);
      await loadUsers(1, search);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "The request could not be completed." });
    } finally {
      setSubmitting(false);
    }
  }

  async function applyStatusAction() {
    if (!selected || !confirmAction) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/users/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: confirmAction }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "We could not update the account status.");
      setFeedback({ kind: "success", message: result?.message ?? "Account status updated." });
      setConfirmAction(null);
      setSelected(null);
      await loadUsers(page, search);
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "We could not update the account status." });
    } finally {
      setSubmitting(false);
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadUsers(1, search);
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase text-[#a54c37]">Administration</p>
          <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">User Management</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#59675d]">
            Administrators can manage regular user accounts, including profile details and account access.
          </p>
        </div>
        <button
          className="h-11 shrink-0 bg-[#183b32] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#2d5548] disabled:opacity-60"
          onClick={openAdd}
          type="button"
        >
          Add User
        </button>
      </div>

      {feedback && (
        <p
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          className={`border-l-4 px-4 py-3 text-sm ${feedback.kind === "error" ? "border-[#a54c37] bg-[#a54c37]/8 text-[#7b3025]" : "border-[#52734b] bg-[#52734b]/10 text-[#244b33]"}`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      <form className="flex gap-2" onSubmit={submitSearch}>
        <label className="sr-only" htmlFor="user-search">Search users</label>
        <input
          className="h-11 min-w-0 flex-1 border border-[#cbd2c7] bg-white px-3 text-sm outline-none focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="user-search"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, email, or username"
          value={search}
        />
        <button className="h-11 border border-[#183b32] px-4 text-sm font-semibold hover:bg-[#183b32] hover:text-white" type="submit">Search</button>
      </form>

      <div className="overflow-x-auto border border-[#cbd2c7] bg-white">
        <table className="w-full min-w-[780px] border-collapse text-left text-sm">
          <thead className="bg-[#e8eadf] text-xs uppercase text-[#59675d]">
            <tr>
              <th className="px-4 py-3 font-semibold">Full Name</th>
              <th className="px-4 py-3 font-semibold">Email Address</th>
              <th className="px-4 py-3 font-semibold">Username</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Account Status</th>
              <th className="px-4 py-3 font-semibold">Date Created</th>
              <th className="px-4 py-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={7}>Loading users...</td></tr>
            ) : users.length === 0 ? (
              <tr><td className="px-4 py-10 text-center text-[#59675d]" colSpan={7}>No regular users found.</td></tr>
            ) : users.map((user) => (
              <tr className="border-t border-[#dfe3dc]" key={user.id}>
                <td className="px-4 py-4 font-medium">{user.fullName}</td>
                <td className="px-4 py-4 text-[#59675d]">{user.email}</td>
                <td className="px-4 py-4 text-[#59675d]">{user.username || "—"}</td>
                <td className="px-4 py-4"><span className="border border-[#cbd2c7] px-2 py-1 text-xs font-semibold">User</span></td>
                <td className="px-4 py-4">
                  <span className={`inline-block border px-2 py-1 text-xs font-semibold ${user.accountStatus === "active" ? "border-[#52734b] bg-[#52734b]/10 text-[#244b33]" : "border-[#a54c37] bg-[#a54c37]/10 text-[#7b3025]"}`}>
                    {user.accountStatus === "active" ? "Active" : "Blocked"}
                  </span>
                </td>
                <td className="px-4 py-4 text-[#59675d]">{formatDate(user.createdAt)}</td>
                <td className="px-4 py-4">
                  <div className="flex gap-2">
                    <button className="border border-[#183b32] px-3 py-2 text-xs font-semibold hover:bg-[#183b32] hover:text-white" onClick={() => openEdit(user)} type="button">Edit</button>
                    <button
                      className={`border px-3 py-2 text-xs font-semibold ${user.accountStatus === "active" ? "border-[#a54c37] text-[#7b3025] hover:bg-[#a54c37] hover:text-white" : "border-[#52734b] text-[#244b33] hover:bg-[#52734b] hover:text-white"}`}
                      onClick={() => { setSelected(user); setConfirmAction(user.accountStatus === "active" ? "block" : "unblock"); }}
                      type="button"
                    >
                      {user.accountStatus === "active" ? "Block" : "Unblock"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!loading && total > 0 && (
        <div className="flex items-center justify-between text-sm text-[#59675d]">
          <span>{total} regular user{total === 1 ? "" : "s"}</span>
          <div className="flex gap-2">
            <button className="border border-[#cbd2c7] px-3 py-2 disabled:opacity-40" disabled={page <= 1} onClick={() => void loadUsers(page - 1, search)} type="button">Previous</button>
            <span className="px-2 py-2">Page {page} of {pageCount}</span>
            <button className="border border-[#cbd2c7] px-3 py-2 disabled:opacity-40" disabled={page >= pageCount} onClick={() => void loadUsers(page + 1, search)} type="button">Next</button>
          </div>
        </div>
      )}

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#183b32]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="user-modal-title">
          <form className="max-h-[90vh] w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onSubmit={submitUser}>
            <h2 className="text-xl font-semibold" id="user-modal-title">{modalMode === "add" ? "Add User" : "Edit User"}</h2>
            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium" htmlFor="full-name">Full Name</label>
                <input className="h-11 w-full border border-[#cbd2c7] px-3 text-sm" id="full-name" maxLength={100} onChange={(event) => setFullName(event.target.value)} required value={fullName} />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium" htmlFor="email">Email Address</label>
                <input className="h-11 w-full border border-[#cbd2c7] px-3 text-sm" id="email" maxLength={254} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium" htmlFor="username">Username</label>
                <input className="h-11 w-full border border-[#cbd2c7] px-3 text-sm" id="username" maxLength={30} onChange={(event) => setUsername(event.target.value)} value={username} />
              </div>
              {modalMode === "add" && (
                <>
                  <div>
                    <label className="mb-2 block text-sm font-medium" htmlFor="password">Password</label>
                    <input className="h-11 w-full border border-[#cbd2c7] px-3 text-sm" id="password" maxLength={128} minLength={12} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
                    <p className="mt-2 text-xs text-[#59675d]">Use at least 12 characters.</p>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium" htmlFor="confirmation">Confirm Password</label>
                    <input className="h-11 w-full border border-[#cbd2c7] px-3 text-sm" id="confirmation" maxLength={128} minLength={12} onChange={(event) => setConfirmation(event.target.value)} required type="password" value={confirmation} />
                  </div>
                </>
              )}
            </div>
            {feedback && <p className="mt-4 border-l-4 border-[#a54c37] bg-[#a54c37]/8 px-3 py-3 text-sm text-[#7b3025]">{feedback.message}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button className="h-11 border border-[#cbd2c7] px-4 text-sm font-semibold" disabled={submitting} onClick={closeModal} type="button">Cancel</button>
              <button className="h-11 bg-[#183b32] px-5 text-sm font-semibold text-white disabled:opacity-60" disabled={submitting} type="submit">{submitting ? "Saving..." : modalMode === "add" ? "Create User" : "Save Changes"}</button>
            </div>
          </form>
        </div>
      )}

      {confirmAction && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#183b32]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="w-full max-w-md bg-white p-6 shadow-xl">
            <h2 className="text-xl font-semibold" id="confirm-title">{confirmAction === "block" ? "Block user" : "Unblock user"}</h2>
            <p className="mt-3 text-sm leading-6 text-[#59675d]">
              {confirmAction === "block"
                ? `Block ${selected.fullName}? They will lose access to the application and their active sessions will be restricted.`
                : `Unblock ${selected.fullName}? They will regain access to the application.`}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button className="h-11 border border-[#cbd2c7] px-4 text-sm font-semibold" disabled={submitting} onClick={() => { setConfirmAction(null); setSelected(null); }} type="button">Cancel</button>
              <button className={`h-11 px-5 text-sm font-semibold text-white disabled:opacity-60 ${confirmAction === "block" ? "bg-[#a54c37]" : "bg-[#52734b]"}`} disabled={submitting} onClick={() => void applyStatusAction()} type="button">{submitting ? "Updating..." : confirmAction === "block" ? "Block User" : "Unblock User"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
