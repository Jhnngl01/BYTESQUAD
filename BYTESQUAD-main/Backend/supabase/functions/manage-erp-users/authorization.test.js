import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizeAccountChange,
  authorizeAccountDeletion,
  authorizeStorefrontCustomerLink,
  canViewAccount,
  getAccountMetadata
} from "./authorization.js";

const ownerContext = {
  callerId: "owner-id",
  targetId: "other-id",
  isPrimarySuperAdmin: true
};

test("Super Admin can assign Admin or User to an ordinary account", () => {
  assert.equal(authorizeAccountChange("superadmin", "user", { role: true, status: false }).allowed, true);
  assert.equal(authorizeAccountChange("superadmin", "admin", { role: true, status: false }).allowed, true);
});

test("ordinary Super Admin cannot view or change other Super Admin accounts", () => {
  assert.equal(canViewAccount("superadmin", "superadmin", {
    callerId: "other-id",
    targetId: "owner-id"
  }), false);
  const result = authorizeAccountChange("superadmin", "superadmin", { role: true, status: false });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /Primary Super Admin/);
});

test("Super Admin can still view their own account but not change it", () => {
  assert.equal(canViewAccount("superadmin", "superadmin", {
    callerId: "same-id",
    targetId: "same-id"
  }), true);
  const result = authorizeAccountChange("superadmin", "superadmin", { role: true, status: false }, {
    callerId: "same-id",
    targetId: "same-id",
    isPrimarySuperAdmin: true
  });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /own account/);
});

test("Primary Super Admin can demote another Super Admin to Admin or User only", () => {
  for (const role of ["admin", "user"]) {
    assert.equal(authorizeAccountChange(
      "superadmin",
      "superadmin",
      { role: true, status: false, roleValue: role },
      ownerContext
    ).allowed, true);
  }
  assert.equal(authorizeAccountChange(
    "superadmin",
    "superadmin",
    { role: true, status: false, roleValue: "superadmin" },
    ownerContext
  ).allowed, false);
  assert.equal(authorizeAccountChange(
    "superadmin",
    "superadmin",
    { role: true, status: true },
    ownerContext
  ).allowed, false);
  assert.equal(authorizeAccountChange(
    "superadmin",
    "superadmin",
    { role: false, status: true },
    ownerContext
  ).allowed, false);
});

test("Primary Super Admin cannot change its own account or another protected owner", () => {
  const self = authorizeAccountChange("superadmin", "superadmin", { role: true, status: false }, {
    callerId: "owner-id",
    targetId: "owner-id",
    isPrimarySuperAdmin: true
  });
  const protectedOwner = authorizeAccountChange("superadmin", "superadmin", { role: true, status: false }, {
    ...ownerContext,
    targetIsPrimarySuperAdmin: true
  });
  assert.equal(self.allowed, false);
  assert.equal(protectedOwner.allowed, false);
});

test("Admin can change status but cannot assign roles to a User", () => {
  assert.equal(authorizeAccountChange("admin", "user", { role: false, status: true }).allowed, true);
  const result = authorizeAccountChange("admin", "user", { role: true, status: true });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /Only a Super Admin/);
});

test("Admin cannot manage Admin or Super Admin accounts", () => {
  assert.equal(authorizeAccountChange("admin", "admin", { role: false, status: true }).allowed, false);
  assert.equal(authorizeAccountChange("admin", "superadmin", { role: false, status: true }).allowed, false);
});

test("User roles and empty updates are denied", () => {
  assert.equal(authorizeAccountChange("user", "user", { role: false, status: true }).allowed, false);
  assert.equal(authorizeAccountChange("superadmin", "user", { role: false, status: false }).allowed, false);
});

test("only the Primary Super Admin can delete blocked non-Super Admin accounts", () => {
  const context = {
    callerId: "owner-id",
    targetId: "blocked-id",
    isPrimarySuperAdmin: true
  };
  assert.equal(authorizeAccountDeletion("superadmin", "user", "blocked", context).allowed, true);
  assert.equal(authorizeAccountDeletion("superadmin", "admin", "blocked", context).allowed, true);
  assert.equal(authorizeAccountDeletion("admin", "user", "blocked", context).allowed, false);
  assert.equal(authorizeAccountDeletion("superadmin", "user", "blocked", {
    ...context,
    isPrimarySuperAdmin: false
  }).allowed, false);
  assert.equal(authorizeAccountDeletion("superadmin", "user", "active", context).allowed, false);
  assert.equal(authorizeAccountDeletion("superadmin", "user", "pending", context).allowed, false);
  assert.equal(authorizeAccountDeletion("superadmin", "superadmin", "blocked", context).allowed, false);
  assert.equal(authorizeAccountDeletion("superadmin", "user", "blocked", {
    ...context,
    callerId: "blocked-id",
    targetId: "blocked-id"
  }).allowed, false);
});

test("account visibility preserves Admin scope and gives the Primary Super Admin full visibility", () => {
  assert.equal(canViewAccount("admin", "user"), true);
  assert.equal(canViewAccount("admin", "admin"), false);
  assert.equal(canViewAccount("superadmin", "admin"), true);
  assert.equal(canViewAccount("superadmin", "superadmin", ownerContext), true);
  assert.equal(canViewAccount("user", "superadmin"), false);
});

test("account requests default to a pending User until an administrator assigns trusted metadata", () => {
  assert.deepEqual(getAccountMetadata({
    user_metadata: { access_request_status: "requesting" },
    app_metadata: {}
  }), {
    role: "user",
    status: "pending",
    isRequesting: true
  });
  assert.deepEqual(getAccountMetadata({
    user_metadata: { access_request_status: "requesting" },
    app_metadata: { role: "user", status: "active" }
  }), {
    role: "user",
    status: "active",
    isRequesting: true
  });
  assert.deepEqual(getAccountMetadata({
    user_metadata: {},
    app_metadata: {}
  }), {
    role: null,
    status: null,
    isRequesting: false
  });
});

test("customer linking requires an active admin, a verified active User, and customers read access", () => {
  const context = {
    callerId: "admin-id",
    targetId: "user-id",
    callerStatus: "active",
    targetStatus: "active",
    targetEmailVerified: true,
    hasCustomerRead: true
  };
  assert.equal(authorizeStorefrontCustomerLink("admin", "user", context).allowed, true);
  assert.equal(authorizeStorefrontCustomerLink("superadmin", "user", {
    ...context,
    hasCustomerRead: false
  }).allowed, true);
  assert.equal(authorizeStorefrontCustomerLink("admin", "user", {
    ...context,
    hasCustomerRead: false
  }).allowed, false);
  assert.equal(authorizeStorefrontCustomerLink("admin", "user", {
    ...context,
    targetEmailVerified: false
  }).allowed, false);
  assert.equal(authorizeStorefrontCustomerLink("admin", "user", {
    ...context,
    targetStatus: "blocked"
  }).allowed, false);
  assert.equal(authorizeStorefrontCustomerLink("admin", "admin", context).allowed, false);
  assert.equal(authorizeStorefrontCustomerLink("admin", "user", {
    ...context,
    targetId: "admin-id"
  }).allowed, false);
});
