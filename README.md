# Hope, Inc. ERP

Hope, Inc. ERP is a browser-based business dashboard for viewing and managing company operations. The project includes a public homepage, sign-in and account recovery screens, and an authenticated workspace for business data. Supabase provides authentication and the backend services used by the dashboard.

## Project information

- **Course:** Information Management 1
- **Project:** Hope, Inc. ERP
- **Group:** BYTE SQUAD

## Team

- **Scrum Master:** Juanillo, John Angelo D.
- **UI Design:** Gavito, Christian James V.
- **Developer:** Galariana, Jhon Dave T.
- **DB Admin:** Mabato, Rawicz R.
- **Tester:** Aguilar, Josh Philip B.

## Project structure

- `Frontend/` — browser-facing application.
  - `homepage/` — public landing page.
  - `Login/` — sign-in, registration, password recovery, and password update interface.
  - `Dashboard/` — authenticated ERP workspace, Supabase client setup, authentication logic, and dashboard modules.
    - `dashboard-live-data.js` renders dashboard metrics and visualizations.
    - `dashboard-modules.js` handles business records, including people and employment history.
    - `dashboard-admin.js` contains administrative account-management behavior.
    - `auth.js` and `supabase-client.js` support session handling and the Supabase client.
    - `*.test.js` files contain JavaScript tests for dashboard behavior.
  - `Store/` — Hope Market catalog, cart, guest checkout with one-time order codes, optional verified-account history, and test-transaction terms.
- `Backend/` — server-side services, account administration, and review-only database migrations.
  - `supabase/functions/manage-erp-users/` — protected ERP user-management Edge Function and tests.
  - `supabase/functions/request-erp-account/` — public, rate-limited account-request endpoint; the service-role key remains server-side.
  - `supabase/functions/storefront-catalog/` and `storefront-checkout/` — server-side catalog and guest-session checkout endpoints.
  - `supabase/migrations/` — review-only storefront and account-request rate-limit changes; migrations are not applied automatically by this project.
  - `scripts/` — Python utilities and tests for provisioning and updating Super Admin accounts.
  - `requirements.txt` — Python dependency used by the provisioning utilities.
- `package.json`, `package-lock.json`, `vite.config.js`, and `vercel.json` — root-level frontend build, test, and deployment configuration.

## Run locally

Install the Node.js dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

Vite opens the homepage at `/Frontend/homepage/`. The sign-in and dashboard pages require a correctly configured Supabase project. `Frontend/Dashboard/supabase-config.example.js` shows the expected browser configuration shape; configure the local project settings before using authenticated features. Never put a Supabase service-role key or other server secret in browser code.

Hope Market reads the catalog through the `storefront-catalog` Edge Function as the anonymous Supabase role, subject to the narrow catalog RLS policies in the migration. Checkout can use an anonymous session or an existing verified account. Orders placed while signed in are attached to that Auth user and appear in their account history after the account-history migration is applied; anonymous guest orders are not matched to accounts by contact email. Before using it, compare the live schema with the review-only migrations and obtain approval before applying them in order. Enable anonymous sign-ins in Supabase Auth. No service-role key is used by the storefront. Checkout stores customer identity, contact email, payment terms, and unit-price snapshots in ERP tables; it does not create payment rows. A transaction created from the storefront is identifiable by its `HM` number and is displayed in Dashboard Sales as a storefront test. Live checkout has not been verified by the local test suite.

Legacy ERP orders are not matched to Store accounts by name or address. After the reviewed `20261213000000_storefront_customer_linking.sql` migration and updated `manage-erp-users` Edge Function are deployed, an active Super Admin or an active Admin with Customers read access can link an active, verified User to an exact ERP customer number from User Management. Confirm the customer identity first: a link grants access to that customer's Store order history and is audited. The link cannot be reassigned to a different customer through this workflow.

## Storefront Edge Function environment

Both `storefront-catalog` and `storefront-checkout` require the Supabase platform variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Set `STORE_FRONTEND_ORIGINS` to an exact comma-separated allowlist of approved browser origins, for example:

```text
https://your-approved-storefront.example,http://127.0.0.1:5173
```

Do not use a wildcard origin. Do not add or expose `SUPABASE_SERVICE_ROLE_KEY` to these functions. The storefront browser client uses only the publishable key from `Frontend/Dashboard/supabase-config.js`.

## ERP account requests

The Login registration form sends requests to `request-erp-account`. The function sends a Supabase Auth invitation email and creates the account with the `user` role and `pending` status. The email link opens a password-setup screen; afterward, the requester returns to sign-in and sees that an Admin or Super Admin must approve access. User Management displays pending requests with the `Requesting` status; an Admin or Super Admin can approve the default User account there.

Before deploying the function, apply and review `Backend/supabase/migrations/20261210000000_erp_access_request_rate_limits.sql`. In Supabase **Authentication → URL Configuration**, set **Site URL** to the deployed Vercel site origin (for example, `https://your-project.vercel.app`), not localhost. Add the exact Login callback URL, `https://your-project.vercel.app/Frontend/Login/index.html`, to **Redirect URLs**. The account-request function builds the invitation redirect from the requesting site's exact approved origin and appends `update-password=1`; add each production/custom-domain origin to `ERP_ACCESS_REQUEST_ALLOWED_ORIGINS` and its Login callback URL to the Supabase redirect allowlist. Configure the invitation email template to link through Supabase's `{{ .ConfirmationURL }}` so the one-time token is verified before redirecting. Set `ERP_ACCESS_REQUEST_RATE_LIMIT_SECRET` to a random server-only secret. The function also requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; never add the service-role key to frontend configuration. The database rate limiter allows up to five requests per IP per hour and three per email per day.

For local development, this repository's Vite server runs at `http://127.0.0.1:5173`; the local Supabase Auth Site URL and Login callback allowlist use that port. If an invitation already expired or was already clicked, it cannot be reused: after fixing the hosted Supabase URL settings, have an administrator send a fresh invitation and use the newest email link.

## Review-only deployment order

1. Back up the deployed Supabase database and export current policies, triggers, and function definitions.
2. Review `Backend/supabase/migrations/20261208000000_storefront_orders.sql` and confirm it matches the deployed schema.
3. Get explicit approval for the migration.
4. Apply the base migration, then review and obtain separate approval for `Backend/supabase/migrations/20261209000000_storefront_guest_order_codes.sql`; apply it only after the base migration is confirmed.
5. Enable anonymous sign-ins in Supabase Auth and configure Auth rate limits. If CAPTCHA is mandatory, add a storefront CAPTCHA token flow before public use; the current client does not send one.
6. Set `STORE_FRONTEND_ORIGINS` and confirm `SUPABASE_URL`/`SUPABASE_ANON_KEY` are available to both Edge Functions.
7. Deploy `storefront-catalog` and `storefront-checkout`.
8. For account requests, review and apply the rate-limit migration, configure the Auth email provider and redirect allowlist, then deploy `request-erp-account` with its required secrets and exact origin allowlist.
9. To enable legacy ERP order mapping, separately review and approve `Backend/supabase/migrations/20261213000000_storefront_customer_linking.sql`, apply it, then deploy the updated `manage-erp-users` function. Only active Admins with Customers read access or active Super Admins may link an active, verified User to a customer number; confirm identity because the link grants access to that customer's Store history.
10. To enable account-specific Store history, review and approve `Backend/supabase/migrations/20261214000000_storefront_account_order_history.sql` after the base and guest migrations. It scopes history to the signed-in Auth user; anonymous orders are not associated by contact email.
11. To use the signed-in account name and keep its editable address on the customer profile, review and approve `Backend/supabase/migrations/20261216000000_storefront_editable_customer_profile.sql` after the saved-customer lookup migration. The checkout RPC can update only the customer record linked to the current Auth user.
12. Deploy the frontend only after the Edge Function smoke tests pass.

Live verification is not complete until Supabase has been queried and browser checkout tested. Before deployment, prepare a rollback export and a down migration that does not delete existing ERP records or `audit_log` rows.
Run `Backend/supabase/diagnostics/storefront_production_compatibility.sql` in the Supabase SQL Editor and preserve the exact `dashboard_summary()` result set as the required rollback artifact. The migration does not replace that live function.

## Tests

Run the permission and authentication test group with:

```sh
npm run test:permissions
```

Run the storefront catalog, checkout API, and request-validation tests with:

```sh
npm run test:store
```

The JavaScript tests use Node's built-in test runner. Python provisioning-script tests are located in `Backend/scripts/` and can be run with `python -m unittest discover -s Backend/scripts -p "test_*.py"`.
