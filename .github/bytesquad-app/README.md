This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## BYTESQUAD Authentication

Registration, sign-in, and password recovery use Supabase Auth. Copy
`.env.example` to `.env.local` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`
from the Supabase project settings. Set `APP_URL` to the app's origin (for
example, `http://localhost:3000` locally and `https://your-domain.example` in
production). These values are read on the server.

Before enabling registration and User Management, apply
`../../supabase/migrations/20261027000000_create_pending_registration_profiles.sql`
and `../../supabase/migrations/20261208000000_add_user_management_profiles.sql`
to the Supabase project. The migrations create the profile table, enable RLS,
assign pending status and the regular `user` role to new accounts, and add
username/account-status fields for administration.

Set `SUPABASE_SERVICE_ROLE_KEY` only in trusted server environment variables.
The key must never be exposed to browser code or `NEXT_PUBLIC_*` variables. Users can sign in while pending, but only profiles whose
status is `approved` can access `/dashboard`; pending and unknown statuses are
sent to `/pending`.

New passwords must be at least 12 characters. Configure Supabase Auth email
confirmation and allowed redirect URLs in the Supabase dashboard to match the
deployment.

The app uses `@supabase/ssr` for cookie-backed sessions and Next.js 16's
`proxy.ts` convention to refresh them. Install dependencies with `npm install`
before running the checks below.

### Supabase Password Reset Setup

In Supabase Authentication URL Configuration, set the Site URL to match
`APP_URL` and add these Redirect URLs:

- `http://localhost:3000/auth/confirm` for local development.
- `https://your-domain.example/auth/confirm` for production, replacing the
	example with the deployed app origin.

Update the Reset Password email template to send the recovery token hash to the
app callback:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Reset password</a>
```

The callback accepts only `type=recovery`, verifies the token with Supabase,
and redirects to the fixed `/reset-password` route. It does not accept a
user-supplied redirect destination.

## Manual Authentication Checks

There is no test framework configured. After setting the environment values,
applying the migration, and creating a test account in Supabase:

1. Sign in with valid credentials for a `pending` profile. The app should show
	the approval page, not the dashboard.
2. Sign in with an incorrect email/password combination. The form should show
	a generic error without revealing whether the account exists.
3. Open `/dashboard` in a signed-out browser. It should redirect to `/login`.
4. Sign in, refresh the page, and revisit `/dashboard` to verify the session
	persists.
5. Sign out, then revisit `/dashboard`; it should redirect to `/login`.
6. To verify approved access, change the test profile's status to `approved`
	through the trusted Supabase admin workflow, then sign in and confirm the
	dashboard loads.
7. Request a reset for a registered and an unregistered email; both should
	display the same confirmation message.
8. Use a valid email link in the same browser session to set a matching
	12-to-128-character password, then sign in with the new password.
9. Open an expired, already-used, or malformed recovery link; it should show
	the invalid-link state and must not allow a password update.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
