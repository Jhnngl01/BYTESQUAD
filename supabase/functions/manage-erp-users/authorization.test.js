import assert from "node:assert/strict";
import test from "node:test";
import { authorizeAccountChange, authorizePendingApproval, authorizeProfileChange, canViewAccount } from "./authorization.js";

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

test("only the Primary Super Admin can change another Super Admin's status", () => {
  assert.equal(authorizeAccountChange("superadmin", "superadmin", {
    role: false,
    status: true
  }, ownerContext).allowed, true);
  assert.equal(authorizeAccountChange("superadmin", "superadmin", {
    role: false,
    status: true
  }).allowed, false);
  assert.equal(authorizeAccountChange("superadmin", "superadmin", {
    role: true,
    status: true,
    roleValue: "admin"
  }, ownerContext).allowed, false);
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

test("only Super Admins can approve pending accounts and approval cannot be repeated", () => {
  assert.equal(authorizePendingApproval("superadmin", "pending").allowed, true);
  assert.equal(authorizePendingApproval("admin", "pending").allowed, false);
  assert.equal(authorizePendingApproval("user", "pending").allowed, false);
  assert.equal(authorizePendingApproval("superadmin", "active").allowed, false);
  assert.equal(authorizePendingApproval("superadmin", "blocked").allowed, false);
});

test("generic account updates cannot activate pending accounts", () => {
  const result = authorizeAccountChange("admin", "user", {
    role: false,
    status: true,
    statusValue: "active",
    currentStatus: "pending"
  });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /only be approved by a Super Admin/);
});

test("Admin cannot manage Admin or Super Admin accounts", () => {
  assert.equal(authorizeAccountChange("admin", "admin", { role: false, status: true }).allowed, false);
  assert.equal(authorizeAccountChange("admin", "superadmin", { role: false, status: true }).allowed, false);
});

test("User roles and empty updates are denied", () => {
  assert.equal(authorizeAccountChange("user", "user", { role: false, status: true }).allowed, false);
  assert.equal(authorizeAccountChange("superadmin", "user", { role: false, status: false }).allowed, false);
});

test("account visibility preserves Admin scope and gives the Primary Super Admin full visibility", () => {
  assert.equal(canViewAccount("admin", "user"), true);
  assert.equal(canViewAccount("admin", "admin"), false);
  assert.equal(canViewAccount("superadmin", "admin"), true);
  assert.equal(canViewAccount("superadmin", "superadmin", ownerContext), true);
  assert.equal(canViewAccount("user", "superadmin"), false);
});

test("profile edits follow account-management scope and protect self and Super Admins", () => {
  assert.equal(authorizeProfileChange("admin", "user").allowed, true);
  assert.equal(authorizeProfileChange("admin", "admin").allowed, false);
  assert.equal(authorizeProfileChange("superadmin", "user").allowed, true);
  assert.equal(authorizeProfileChange("superadmin", "admin").allowed, true);
  assert.equal(authorizeProfileChange("superadmin", "superadmin").allowed, false);
  assert.equal(authorizeProfileChange("superadmin", "user", {
    callerId: "same-id",
    targetId: "same-id"
  }).allowed, false);
  assert.equal(authorizeProfileChange("superadmin", "admin", {
    targetIsPrimarySuperAdmin: true
  }).allowed, false);
  assert.equal(authorizeProfileChange("user", "user").allowed, false);
});
