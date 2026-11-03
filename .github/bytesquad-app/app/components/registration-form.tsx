"use client";

import { useState, type FormEvent } from "react";

type Feedback = {
  kind: "error" | "success";
  message: string;
};

export default function RegistrationForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (password !== confirmation) {
      setFeedback({ kind: "error", message: "Passwords do not match." });
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, password }),
      });
      const result: unknown = await response.json().catch(() => null);
      const message =
        result &&
        typeof result === "object" &&
        "message" in result &&
        typeof result.message === "string"
          ? result.message
          : null;

      if (!response.ok) {
        setFeedback({
          kind: "error",
          message: message ?? "We could not complete registration. Please try again.",
        });
        return;
      }

      setFeedback({
        kind: "success",
        message:
          message ??
          "Registration received. Your account is pending administrator approval.",
      });
      setPassword("");
      setConfirmation("");
    } catch {
      setFeedback({
        kind: "error",
        message: "We could not reach the registration service. Check your connection and try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="fullName">
          Full name <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="name"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="fullName"
          maxLength={100}
          name="fullName"
          onChange={(event) => setFullName(event.target.value)}
          required
          value={fullName}
        />
      </div>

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
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="password">
          Password <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="new-password"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="password"
          maxLength={128}
          minLength={12}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
        <p className="mt-2 text-xs leading-5 text-[#59675d]">
          Use at least 12 characters.
        </p>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="confirmation">
          Confirm password <span aria-hidden="true" className="text-[#a54c37]">*</span>
        </label>
        <input
          autoComplete="new-password"
          className="h-12 w-full border border-[#cbd2c7] bg-white px-3 text-sm outline-none transition focus:border-[#183b32] focus:ring-2 focus:ring-[#183b32]/15"
          id="confirmation"
          maxLength={128}
          minLength={12}
          name="confirmation"
          onChange={(event) => setConfirmation(event.target.value)}
          required
          type="password"
          value={confirmation}
        />
      </div>

      {feedback && (
        <p
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          className={`border-l-4 px-3 py-3 text-sm leading-5 ${
            feedback.kind === "error"
              ? "border-[#a54c37] bg-[#a54c37]/8 text-[#7b3025]"
              : "border-[#52734b] bg-[#52734b]/10 text-[#244b33]"
          }`}
          role={feedback.kind === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </p>
      )}

      <button
        aria-busy={isSubmitting}
        className="flex h-12 w-full items-center justify-center gap-3 bg-[#a54c37] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#873b2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183b32] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isSubmitting}
        type="submit"
      >
        {isSubmitting ? "Creating account..." : "Create account"}
        {!isSubmitting && <span aria-hidden="true">&#8594;</span>}
      </button>
    </form>
  );
}