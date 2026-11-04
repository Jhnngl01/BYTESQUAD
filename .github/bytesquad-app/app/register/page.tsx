import Link from "next/link";
import RegistrationForm from "../components/registration-form";

export default function RegisterPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f2f1e8] px-5 py-10 text-[#183b32] sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-50 [background-image:radial-gradient(#9ba99a_0.7px,transparent_0.7px)] [background-size:18px_18px]"
      />
      <div className="relative grid w-full max-w-5xl overflow-hidden border border-[#d1d6c9] bg-[#fbfaf5] shadow-[0_24px_70px_rgba(24,59,50,0.12)] md:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-[#183b32] p-7 text-[#f2f1e8] sm:p-10 md:min-h-[650px]">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-20 h-72 w-72 rounded-full border border-[#66816e]/50"
          />
          <div
            aria-hidden="true"
            className="absolute -right-8 -top-8 h-48 w-48 rounded-full border border-[#66816e]/50"
          />
          <p className="relative text-sm font-semibold uppercase">
            BYTESQUAD <span className="text-[#d4e58c]">/ MEMBER ACCESS</span>
          </p>
          <div className="relative mt-12 max-w-sm md:mt-0">
            <p className="mb-4 text-xs font-semibold uppercase text-[#d4e58c]">
              A place on the team
            </p>
            <h1 className="text-4xl font-semibold leading-[1.05] sm:text-5xl">
              Make room
              <br />
              for your next
              <br />
              <span className="text-[#d4e58c]">big idea.</span>
            </h1>
            <p className="mt-6 max-w-xs text-sm leading-6 text-[#d7dfd4]">
              Create your account to join the project workspace. New accounts
              stay pending until a project administrator approves them.
            </p>
          </div>
          <p className="relative mt-10 text-xs text-[#b8c8bb]">
            TEAMWORK STARTS HERE
          </p>
        </aside>

        <section className="flex items-center px-6 py-9 sm:px-10 sm:py-12 lg:px-14">
          <div className="w-full max-w-md">
            <p className="text-xs font-semibold uppercase text-[#a54c37]">
              New member registration
            </p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight sm:text-4xl">
              Create your account
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#59675d]">
              All fields are required. Your account will be marked Pending
              while it awaits approval.
            </p>
            <RegistrationForm />
            <p className="mt-6 text-sm text-[#59675d]">
              Already registered?{" "}
              <Link className="font-semibold text-[#183b32] underline underline-offset-4" href="/login">
                Sign in
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}