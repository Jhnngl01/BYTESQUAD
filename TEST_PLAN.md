# Sprint 1 Test Plan & Acceptance Criteria

## 1. Scope
- Module: Authentication & User Management
- Target Roles: Superadmin, Admin, User

## 2. Test Cases

### TC-01: User Registration
- Expected Outcome: New user account created in pending status with User role.

### TC-02: User Login
- Expected Outcome: Successful login redirects to Dashboard with correct role badge.

### TC-03: Access Control
- Expected Outcome: User Management screen is hidden from standard users.

### TC-04: Password Reset
- Expected Outcome: User triggers password reset and receives confirmation link or prompt.

### TC-05: Supabase Auth & Database Sync
- Expected Outcome: Created user record correctly maps to Supabase database.

## 3. Test Execution Results

| Test Case | Expected Outcome | Actual Result | Status |
| :--- | :--- | :--- | :--- |
| **TC-01: Form Validation** | Triggers error on empty fields or password under 12 characters. | HTML5 & frontend validation showed correct error messages. | **PASSED** <br> ![Screenshot 1](https://github.com/user-attachments/assets/0202b000-7deb-45e8-932a-88c06b16cd87) <br> ![Screenshot 2](https://github.com/user-attachments/assets/39616a79-ffdc-458a-9b08-f0fa1c8dda16) |
| **TC-01: Account Submission** | Creates pending account in database. | Submission blocked due to missing local Supabase environment variables. | **FAILED / BLOCKED** <br> ![Screenshot 3](https://github.com/user-attachments/assets/5b76003b-8115-4eff-8a48-a9f2923cd4c1)

## QA Execution Summary — 2026-11-04

| Test Case | Result | Evidence |
| :--- | :--- | :--- |
| **TC-01: User Registration** | **PARTIAL — STATIC ONLY** | Form and API validation are present in [registration-form.tsx] and [register/route.ts]. A database trigger creates a Pending profile in [20261027000000_create_pending_registration_profiles.sql]. Account creation was not exercised; the inspected profile schema does not assign a `User` role. |
| **TC-02: User Login & Supabase Auth Sync** | **FAIL — LOGIN ABSENT; SYNC STATIC ONLY** | The app root redirects to `/register` in [page.tsx]. No login form/route or runtime Auth-to-profile sync was found or tested. Static signup metadata-to-profile mapping is defined in [register/route.ts] and [20261027000000_create_pending_registration_profiles.sql]. |
| **TC-04: Password Reset with Secure Email Tokens** | **FAIL — APPLICATION FLOW ABSENT** | [04_password_reset_tokens_migration.sql] defines token storage protections, but no reset UI/API, token generation/verification, email dispatch, or token-consumption flow was found. |
| **Unauthenticated access / RLS** | **STATIC CHECK ONLY; RUNTIME NOT VERIFIED** | The profile migration enables RLS, revokes anon access, and limits authenticated reads to the matching user. The password-reset-token migration revokes access from anon/authenticated and grants it to `service_role`. These are static findings; no live policy probes were run. The role/permission migration’s tables need RLS and privilege review before relying on them. |

| Test Case | Result | Evidence / Notes |
| :--- | :--- | :--- |
| **TC-03: Role-Based Access / Permission Matrix** | **BLOCKED / SCOPE GAP** | The app has no User Management route, so the expected role visibility behavior could not be exercised. Dashboard and pending pages have server-side authentication/status checks. The role/permission migration defines no RLS policies or RLS enablement; deployed exposure was not verified. |
| **Unauthenticated access / RLS** | **STATIC CHECK ONLY — RUNTIME NOT VERIFIED** | The profile migration enables RLS, restricts grants, and allows authenticated users to read their own profile. The password-reset-token migration restricts table access to `service_role`. The role/permission migration lacks RLS policies; no live policy probes were run. |


