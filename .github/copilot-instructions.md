# Global Copilot Instructions

- Tech Stack: Next.js (App Router), Tailwind CSS, Supabase Auth & Database.
- User Roles: superadmin, admin, user. Public registration must not assign roles or elevated permissions; new accounts start with Pending status.
- Security: Enable Row Level Security (RLS) on all Supabase tables.
- Git Strategy: Never commit directly to main branch. Always create feature branches.