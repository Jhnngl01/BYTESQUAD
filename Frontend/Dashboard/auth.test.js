import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "auth.js"), "utf8");
const window = {};
vm.runInNewContext(source, { window, URL, URLSearchParams });
const auth = window.HopeAuth;

test("auth redirect errors are read from query strings and fragments", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(auth.getAuthRedirectError(
    "https://hope.example/Frontend/Login/index.html#error=access_denied&error_code=otp_expired"
  ))), { code: "otp_expired" });
  assert.deepEqual(JSON.parse(JSON.stringify(auth.getAuthRedirectError(
    "https://hope.example/Frontend/Login/index.html?error=access_denied"
  ))), { code: "access_denied" });
  assert.equal(auth.getAuthRedirectError("https://hope.example/Frontend/Login/index.html"), null);
});

test("full_name has first priority", () => {
  assert.equal(
    auth.getDisplayName({
      email: "john01angelojuanillo@gmail.com",
      user_metadata: {
        full_name: "John Angelo Juanillo",
        first_name: "Different",
        last_name: "Name",
        name: "Other Name"
      }
    }),
    "John Angelo Juanillo"
  );
});

test("first and last names are combined before the name fallback", () => {
  assert.equal(
    auth.getDisplayName({
      user_metadata: {
        first_name: "John Angelo",
        last_name: "Juanillo",
        name: "Fallback Name"
      }
    }),
    "John Angelo Juanillo"
  );
});

test("compound first name supplies the requested JA profile avatar initials", () => {
  const user = {
    user_metadata: {
      full_name: "John Angelo Juanillo",
      first_name: "John Angelo",
      last_name: "Juanillo"
    }
  };

  assert.equal(auth.getDisplayName(user), "John Angelo Juanillo");
  assert.equal(auth.getDisplayNameInitials(user), "JA");
});

test("name is used when full and first/last metadata are unavailable", () => {
  assert.equal(auth.getDisplayName({ user_metadata: { name: "Hope User" } }), "Hope User");
});

test("email is the final profile-name fallback", () => {
  assert.equal(auth.getDisplayName({ email: "hope@example.test", user_metadata: {} }), "hope@example.test");
});

test("Super Admin authorization uses trusted app_metadata", () => {
  const access = auth.getAuthorization({
    app_metadata: { role: "superadmin", status: "active" },
    user_metadata: { role: "user" }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(access)), {
    allowed: true,
    reason: null,
    role: "superadmin",
    status: "active",
    isPrimarySuperAdmin: false
  });
});

test("Primary Super Admin status is read only from trusted app_metadata", () => {
  assert.equal(auth.getAuthorization({
    app_metadata: { role: "superadmin", status: "active", hope_erp_owner: true },
    user_metadata: { hope_erp_owner: false }
  }).isPrimarySuperAdmin, true);
  assert.equal(auth.getAuthorization({
    app_metadata: { role: "user", status: "active", hope_erp_owner: true },
    user_metadata: { hope_erp_owner: true }
  }).isPrimarySuperAdmin, false);
  assert.equal(auth.getAuthorization({
    app_metadata: { role: "superadmin", status: "active" },
    user_metadata: { hope_erp_owner: true }
  }).isPrimarySuperAdmin, false);
});

test("user-editable metadata cannot grant Super Admin access", () => {
  const access = auth.getAuthorization({
    user_metadata: { role: "superadmin", status: "active" }
  });
  assert.equal(access.allowed, false);
  assert.equal(access.reason, "unconfigured");
});

test("normal Admin and User authorization remains unchanged", () => {
  for (const role of ["admin", "user"]) {
    const access = auth.getAuthorization({ app_metadata: { role, status: "active" } });
    assert.equal(access.allowed, true);
    assert.equal(access.role, role);
    assert.equal(access.isPrimarySuperAdmin, false);
  }
});
