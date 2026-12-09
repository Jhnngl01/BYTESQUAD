import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizeAccountChange,
  authorizeAccountCreation,
  authorizeAccountProfileUpdate,
  authorizePermissionManagement,
  canViewAccount,
  modulePermissionKeys,
  permissionBundleError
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

test("regular account creation and profile edits reject Super Admin targets", () => {
  assert.equal(authorizeAccountCreation("admin", "user").allowed, true);
  assert.equal(authorizeAccountCreation("admin", "admin").allowed, false);
  assert.equal(authorizeAccountCreation("admin", "superadmin").allowed, false);
  assert.equal(authorizeAccountCreation("superadmin", "admin").allowed, true);
  assert.equal(authorizeAccountCreation("superadmin", "superadmin").allowed, false);

  assert.equal(authorizeAccountProfileUpdate("admin", "user").allowed, true);
  assert.equal(authorizeAccountProfileUpdate("admin", "admin").allowed, false);
  assert.equal(authorizeAccountProfileUpdate("admin", "superadmin").allowed, false);
  assert.equal(authorizeAccountProfileUpdate("superadmin", "superadmin").allowed, false);
});

test("module-right management follows the Admin and Super Admin target hierarchy", () => {
  assert.equal(authorizePermissionManagement("admin", "user").allowed, true);
  assert.equal(authorizePermissionManagement("admin", "admin").allowed, false);
  assert.equal(authorizePermissionManagement("admin", "superadmin").allowed, false);
  assert.equal(authorizePermissionManagement("superadmin", "user").allowed, true);
  assert.equal(authorizePermissionManagement("superadmin", "admin").allowed, true);
  assert.equal(authorizePermissionManagement("superadmin", "superadmin").allowed, false);
  assert.equal(authorizePermissionManagement("superadmin", "user", {
    callerId: "same-id",
    targetId: "same-id"
  }).allowed, false);
  assert.equal(authorizePermissionManagement("user", "user").allowed, false);
});

test("permission bundles require every supported module and valid independent actions", () => {
  const permissions = modulePermissionKeys.map((module_key) => ({
    module_key,
    can_read: module_key === "customers",
    can_create: module_key === "customers",
    can_update: false,
    can_delete: false
  }));
  assert.equal(permissionBundleError(permissions), null);
  assert.match(permissionBundleError(permissions.slice(1)), /every supported module/);
  assert.match(permissionBundleError([...permissions, permissions[0]]), /every supported module/);

  const invalidWrite = permissions.map((permission) => ({ ...permission }));
  invalidWrite[0].can_read = false;
  invalidWrite[0].can_create = true;
  assert.match(permissionBundleError(invalidWrite), /Read permission is required/);

  const invalidReportWrite = permissions.map((permission) => ({ ...permission }));
  const reportPermission = invalidReportWrite.find((permission) => permission.module_key === "report_top_sales");
  reportPermission.can_read = true;
  reportPermission.can_update = true;
  assert.match(permissionBundleError(invalidReportWrite), /Reports access is read-only/);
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

test("account visibility preserves Admin scope and gives the Primary Super Admin full visibility", () => {
  assert.equal(canViewAccount("admin", "user"), true);
  assert.equal(canViewAccount("admin", "admin"), false);
  assert.equal(canViewAccount("superadmin", "admin"), true);
  assert.equal(canViewAccount("superadmin", "superadmin", ownerContext), true);
  assert.equal(canViewAccount("user", "superadmin"), false);
});
