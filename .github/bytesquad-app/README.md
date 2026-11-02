This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## BYTESQUAD Registration

Registration uses the Supabase JavaScript client with Supabase Auth from a
Next.js App Router route handler. Copy `.env.example` to `.env.local` and set
`SUPABASE_URL` and `SUPABASE_ANON_KEY` from the Supabase project settings. Do
not use a service-role key for public registration.

Before enabling registration, apply
`../../supabase/migrations/20261027000000_create_pending_registration_profiles.sql`
to the Supabase project. The migration creates the profile table, enables RLS,
and creates each profile with a database-assigned `pending` status when Supabase
Auth creates a user.

New passwords must be at least 12 characters. Configure Supabase Auth email
confirmation and allowed redirect URLs in the Supabase dashboard to match the
deployment.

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
