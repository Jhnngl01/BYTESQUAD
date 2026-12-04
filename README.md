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

- `homepage/` — public landing page and the starting page for local development.
- `Login/` — sign-in, registration, password recovery, and password update interface.
- `Dashboard/` — authenticated ERP workspace, Supabase client setup, authentication logic, and dashboard modules.
  - `dashboard-live-data.js` renders dashboard metrics and visualizations.
  - `dashboard-modules.js` handles business records, including people and employment history.
  - `dashboard-admin.js` contains administrative account-management behavior.
  - `auth.js` and `supabase-client.js` support session handling and the Supabase client.
  - `*.test.js` files contain JavaScript tests for dashboard behavior.
- `supabase/functions/manage-erp-users/` — Supabase Edge Function for protected ERP user-management operations, with authorization and profile helpers and tests.
- `scripts/` — Python utilities and tests for provisioning and updating Super Admin accounts.
- `wireframes/` — static design references for the authentication pages.
- `package.json` and `package-lock.json` — Node.js project metadata, Vite dependency, and npm scripts.
- `requirements.txt` — Python dependency used by the provisioning utilities.

## Run locally

Install the Node.js dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

Vite opens the homepage at `/homepage/`. The sign-in and dashboard pages require a correctly configured Supabase project. `Dashboard/supabase-config.example.js` shows the expected browser configuration shape; configure the local project settings before using authenticated features. Never put a Supabase service-role key or other server secret in browser code.

## Tests

Run the permission and authentication test group with:

```sh
npm run test:permissions
```

The JavaScript tests use Node's built-in test runner. Python provisioning-script tests are located in `scripts/`.
