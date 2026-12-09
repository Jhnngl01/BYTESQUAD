import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "dashboard-admin.js"), "utf8");

function createAdminApi() {
  const window = { confirm: () => true };
  vm.runInNewContext(source, { window, Object, Array, Set, RegExp, Error, TypeError });
  return window.HopeDashboardAdmin;
}

function createAdminRoot() {
  const elements = new Map();
  const listeners = new Map();
  return {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, {
          dataset: {},
          addEventListener(eventName, handler) {
            const elementListeners = listeners.get(selector) ?? new Map();
            const eventHandlers = elementListeners.get(eventName) ?? [];
            eventHandlers.push(handler);
            elementListeners.set(eventName, eventHandlers);
            listeners.set(selector, elementListeners);
          },
          setAttribute() {},
          querySelectorAll() { return []; }
        });
      }
      return elements.get(selector);
    },
    elements,
    dispatch(selector, eventName, event) {
      for (const handler of listeners.get(selector)?.get(eventName) ?? []) handler(event);
    }
  };
}

const account = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "Hope User",
  email: "user@example.test",
  created_at: "2026-01-01T00:00:00Z",
  role: "user",
  status: "active",
  isPrimarySuperAdmin: false
};

test("admin access follows the Super Admin, Admin, User hierarchy", () => {
  const api = createAdminApi();
  assert.equal(api.canManageAccount("superadmin", "admin"), true);
  assert.equal(api.canManageAccount("superadmin", "user"), true);
  assert.equal(api.canManageAccount("superadmin", "superadmin"), false);
  assert.equal(api.canManageAccount("admin", "user"), true);
  assert.equal(api.canManageAccount("admin", "admin"), false);
  assert.equal(api.canManageAccount("user", "user"), false);
  assert.equal(api.canManageAccount("superadmin", "superadmin", {
    isPrimarySuperAdmin: true,
    isSelf: true
  }), false);
  assert.equal(api.canManageAccount("superadmin", "superadmin", {
    isPrimarySuperAdmin: true,
    targetIsPrimarySuperAdmin: true
  }), false);
  assert.equal(api.canManageAccount("admin", "superadmin", {
    isPrimarySuperAdmin: true
  }), false);
  assert.equal(api.canManageUserPermissions("admin", "user"), true);
  assert.equal(api.canManageUserPermissions("admin", "admin"), false);
  assert.equal(api.canManageUserPermissions("superadmin", "admin"), true);
  assert.equal(api.canManageUserPermissions("superadmin", "superadmin"), false);
  assert.equal(api.canManageUserPermissions("superadmin", "user", {
    callerId: account.id,
    targetId: account.id
  }), false);
});

test("the selected Super Admin permission row is read-only only for its own account", () => {
  const api = createAdminApi();
  const ownAccount = { ...account, role: "superadmin" };
  const anotherSuperAdmin = { ...ownAccount, id: "another-id" };
  assert.equal(api.isReadOnlySuperAdminPermissions(ownAccount, account.id), true);
  assert.equal(api.isReadOnlySuperAdminPermissions(anotherSuperAdmin, account.id), false);
  assert.equal(api.isReadOnlySuperAdminPermissions(account, account.id), false);
  assert.deepEqual(JSON.parse(JSON.stringify(api.fullAccessPermissions())), Object.fromEntries(
    api.permissionKeys.map((key) => [key, {
      can_read: true,
      can_create: key !== "reports" && !key.startsWith("report_"),
      can_update: key !== "reports" && !key.startsWith("report_"),
      can_delete: key !== "reports" && !key.startsWith("report_")
    }])
  ));
});

test("the signed-in Super Admin row renders full permissions without querying or saving them", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const ownSuperAdmin = {
    ...account,
    role: "superadmin",
    isPrimarySuperAdmin: true
  };
  let tableReads = 0;
  const client = {
    functions: {
      async invoke() {
        return { data: { users: [ownSuperAdmin], page: 1, hasMore: false }, error: null };
      }
    },
    from() {
      tableReads += 1;
      throw new Error("Super Admin permissions are not stored as editable rows.");
    }
  };

  api.initializeView({
    root,
    client,
    role: "superadmin",
    currentUserId: account.id,
    isPrimarySuperAdmin: true,
    notify() {}
  });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const permissionSelector = root.elements.get("#admin-permission-user");
  const permissionRows = root.elements.get("#admin-permission-groups").innerHTML;
  assert.match(permissionSelector.innerHTML, /Super Admin \(full access\)/);
  assert.equal(tableReads, 0);
  assert.match(permissionRows, /data-permission-group-read="customers" checked disabled/);
  assert.match(permissionRows, /data-resource-key="customers" data-permission-action="can_create" checked disabled/);
  assert.match(permissionRows, /data-permission-group-action="all"/);
  assert.match(permissionRows, /data-permission-group-action="none"/);
  assert.equal(root.elements.get("#admin-permission-save").disabled, true);
});

test("permission groups expose reference-style rights and report-specific controls", () => {
  const api = createAdminApi();
  const groupLabels = api.permissionGroups.map((group) => group.label);
  assert.deepEqual(JSON.parse(JSON.stringify(groupLabels)), [
    "Customer Management",
    "Product Management",
    "Human Resources",
    "Sales",
    "Payments",
    "Reports"
  ]);
  const allItems = api.permissionGroups.flatMap((group) => group.items.map((item) => item.label));
  for (const label of [
    "Add Customer",
    "Edit Customer",
    "Delete Customer",
    "Add Product",
    "Add Price",
    "Add Job",
    "Add Department",
    "Add Employee",
    "View Job History",
    "Add Job History",
    "View Sale Details",
    "Delete Sale Detail",
    "Top Customers",
    "Payment Report"
  ]) {
    assert(allItems.includes(label), `Expected a permission control for ${label}`);
  }
});

test("module All and None change only that module and expose partial selection", () => {
  const api = createAdminApi();
  const permissions = Object.fromEntries(api.permissionKeys.map((key) => [key, {
    can_read: false,
    can_create: false,
    can_update: false,
    can_delete: false
  }]));
  permissions.products.can_read = true;

  api.applyPermissionGroup(permissions, "customers", "all");
  assert.equal(api.permissionGroupSelection("customers", permissions), "all");
  assert.deepEqual(JSON.parse(JSON.stringify(permissions.customers)), {
    can_read: true,
    can_create: true,
    can_update: true,
    can_delete: true
  });
  assert.equal(permissions.products.can_read, true);

  permissions.customers.can_update = false;
  assert.equal(api.permissionGroupSelection("customers", permissions), "partial");
  api.applyPermissionGroup(permissions, "customers", "none");
  assert.equal(api.permissionGroupSelection("customers", permissions), "none");
  assert.deepEqual(JSON.parse(JSON.stringify(permissions.customers)), {
    can_read: false,
    can_create: false,
    can_update: false,
    can_delete: false
  });
  assert.equal(permissions.products.can_read, true);
});

test("Rights actions are offered only for accounts within the Admin and Super Admin scopes", async () => {
  const targetUser = { ...account };
  const targetAdmin = { ...account, id: "223e4567-e89b-42d3-a456-426614174001", email: "admin@example.test", role: "admin" };
  const rights = Object.fromEntries(createAdminApi().permissionKeys.map((key) => [key, {
    can_read: false,
    can_create: false,
    can_update: false,
    can_delete: false
  }]));
  const client = {
    functions: {
      async invoke(_name, options) {
        if (options.body.action === "get-permissions") return { data: { permissions: rights }, error: null };
        return { data: { users: [targetUser, targetAdmin], page: 1, hasMore: false }, error: null };
      }
    }
  };

  for (const role of ["admin", "superadmin"]) {
    const api = createAdminApi();
    const root = createAdminRoot();
    api.initializeView({ root, client, role, currentUserId: "323e4567-e89b-42d3-a456-426614174002", notify() {} });
    api.openView();
    await new Promise((resolve) => setImmediate(resolve));
    const rows = root.elements.get("#admin-accounts-body").innerHTML;
    assert.match(rows, /data-admin-rights="true"/);
    assert.equal(root.elements.get("#admin-permissions-tab").hidden, false);
    const adminRow = rows.split("<tr>").find((row) => row.includes("admin@example.test"));
    assert.ok(adminRow);
    if (role === "admin") assert.doesNotMatch(adminRow, /data-admin-rights="true"/);
    else assert.match(adminRow, /data-admin-rights="true"/);
  }
});

test("Rights opens for the selected user and Cancel discards unsaved module changes", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const rights = Object.fromEntries(api.permissionKeys.map((key) => [key, {
    can_read: false,
    can_create: false,
    can_update: false,
    can_delete: false
  }]));
  let saveRequests = 0;
  const client = {
    functions: {
      async invoke(_name, options) {
        if (options.body.action === "get-permissions") return { data: { permissions: rights }, error: null };
        if (options.body.action === "save-permissions") saveRequests += 1;
        return { data: { users: [account], page: 1, hasMore: false }, error: null };
      }
    }
  };

  api.initializeView({
    root,
    client,
    role: "admin",
    currentUserId: "223e4567-e89b-42d3-a456-426614174001",
    notify() {}
  });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const rightsButton = { dataset: { userId: account.id } };
  root.dispatch("#admin-accounts-body", "click", {
    target: { closest: (selector) => selector === "[data-admin-rights]" ? rightsButton : null }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(root.elements.get("#admin-permissions-panel").hidden, false);
  assert.match(root.elements.get("#admin-permission-user-info").textContent, /Hope User.*user@example\.test/);

  const allButton = { dataset: { permissionGroupKey: "customers", permissionGroupAction: "all" } };
  root.dispatch("#admin-permission-groups", "click", {
    target: { closest: (selector) => selector === "[data-permission-group-action]" ? allButton : null }
  });
  assert.match(root.elements.get("#admin-permission-groups").innerHTML, /data-permission-selection="all"/);

  root.dispatch("#admin-permission-cancel", "click", { target: root.elements.get("#admin-permission-cancel") });
  assert.equal(root.elements.get("#admin-permissions-panel").hidden, true);
  assert.equal(saveRequests, 0);

  root.dispatch("#admin-accounts-body", "click", {
    target: { closest: (selector) => selector === "[data-admin-rights]" ? rightsButton : null }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(root.elements.get("#admin-permission-groups").innerHTML, /data-permission-selection="none"/);
});

test("the Primary Super Admin can see and change another Super Admin, not themselves", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const otherSuperAdmin = {
    ...account,
    id: "223e4567-e89b-42d3-a456-426614174001",
    email: "other-superadmin@example.test",
    role: "superadmin",
    isPrimarySuperAdmin: false
  };
  const owner = {
    ...account,
    role: "superadmin",
    isPrimarySuperAdmin: true
  };
  const client = {
    functions: {
      async invoke() {
        return { data: { users: [owner, otherSuperAdmin], page: 1, hasMore: false }, error: null };
      }
    }
  };

  api.initializeView({
    root,
    client,
    role: "superadmin",
    currentUserId: account.id,
    isPrimarySuperAdmin: true,
    notify() {}
  });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const accountRows = root.elements.get("#admin-accounts-body").innerHTML;
  const permissionSelector = root.elements.get("#admin-permission-user").innerHTML;
  assert.match(accountRows, /other-superadmin@example\.test/);
  assert.match(accountRows, /data-admin-value="admin" data-user-id="223e4567-e89b-42d3-a456-426614174001"/);
  assert.match(accountRows, /data-admin-value="user" data-user-id="223e4567-e89b-42d3-a456-426614174001"/);
  assert.match(accountRows, /Protected account/);
  assert.doesNotMatch(permissionSelector, /other-superadmin@example\.test/);
});

test("account listing uses the protected management function and validates its response", async () => {
  const api = createAdminApi();
  const calls = [];
  const client = {
    functions: {
      async invoke(name, options) {
        calls.push({ name, options });
        return { data: { users: [account], page: 2, hasMore: true }, error: null };
      }
    }
  };

  const result = await api.listAccounts(client, 2);

  assert.equal(calls[0].name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].options.body)), { action: "list", page: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { users: [account], page: 2, hasMore: true });
  await assert.rejects(api.listAccounts(client, 0), /positive integer/);
});

test("account listing shows the safe Edge Function error and HTTP status", async () => {
  const api = createAdminApi();
  const client = {
    functions: {
      async invoke() {
        return {
          data: null,
          error: {
            message: "Edge Function returned a non-2xx status code",
            context: {
              status: 403,
              clone() {
                return {
                  async json() {
                    return { error: "Active Admin or Super Admin access is required." };
                  }
                };
              }
            }
          }
        };
      }
    }
  };

  await assert.rejects(
    api.listAccounts(client, 1),
    /Active Admin or Super Admin access is required\. \(HTTP 403\)/
  );
});

test("account listing reports HTTP status when an error body is not JSON", async () => {
  const api = createAdminApi();
  const client = {
    functions: {
      async invoke() {
        return {
          data: null,
          error: {
            message: "Edge Function returned a non-2xx status code",
            context: {
              status: 503,
              clone() {
                return {
                  async json() {
                    throw new SyntaxError("invalid JSON");
                  }
                };
              }
            }
          }
        };
      }
    }
  };

  await assert.rejects(api.listAccounts(client, 1), /HTTP 503/);
});

test("account listing identifies a missing deployed function route", async () => {
  const api = createAdminApi();
  const client = {
    functions: {
      async invoke() {
        return {
          data: null,
          error: {
            name: "FunctionsHttpError",
            message: "Edge Function returned a non-2xx status code",
            context: {
              status: 404,
              clone() {
                return {
                  async json() {
                    throw new SyntaxError("not JSON");
                  }
                };
              }
            }
          }
        };
      }
    }
  };

  await assert.rejects(
    api.listAccounts(client, 1),
    /manage-erp-users Edge Function route was not found.*HTTP 404/
  );
});

test("account listing identifies the SDK error when no response details are available", async () => {
  const api = createAdminApi();
  const client = {
    functions: {
      async invoke() {
        return {
          data: null,
          error: {
            name: "FunctionsHttpError",
            message: "Edge Function returned a non-2xx status code",
            context: null
          }
        };
      }
    }
  };

  await assert.rejects(
    api.listAccounts(client, 1),
    /FunctionsHttpError.*response details were unavailable/
  );
});

test("account updates only submit role or status changes", async () => {
  const api = createAdminApi();
  let request;
  const client = {
    functions: {
      async invoke(name, options) {
        request = { name, options };
        return { data: { user: { ...account, status: "blocked" } }, error: null };
      }
    }
  };

  const updated = await api.updateAccount(client, account.id, { status: "blocked" });

  assert.equal(request.name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)), {
    action: "update-account",
    userId: account.id,
    status: "blocked"
  });
  assert.equal(updated.status, "blocked");
  await assert.rejects(api.updateAccount(client, account.id, { email: "other@example.test" }), /Only account role and status/);
});

test("module permissions load and save through the protected management function", async () => {
  const api = createAdminApi();
  const calls = [];
  const storedPermissions = Object.fromEntries(api.permissionKeys.map((moduleKey) => [moduleKey, {
    can_read: moduleKey === "sales",
    can_create: false,
    can_update: moduleKey === "sales",
    can_delete: false
  }]));
  const client = {
    functions: {
      async invoke(name, options) {
        calls.push({ name, options });
        if (options.body.action === "get-permissions") {
          return { data: { permissions: storedPermissions }, error: null };
        }
        return { data: { permissions: options.body.permissions, changes: 1 }, error: null };
      }
    }
  };

  const permissions = await api.loadModulePermissions(client, account.id);
  const saved = await api.saveModulePermission(client, account.id, "sales", {
    ...permissions.sales,
    can_delete: true
  });

  assert.equal(calls[0].name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].options.body)), {
    action: "get-permissions",
    userId: account.id
  });
  assert.deepEqual(JSON.parse(JSON.stringify(permissions.sales)), {
    can_read: true,
    can_create: false,
    can_update: true,
    can_delete: false
  });
  assert.equal(calls[1].options.body.action, "get-permissions");
  assert.equal(calls[2].name, "manage-erp-users");
  assert.equal(calls[2].options.body.action, "save-permissions");
  assert.equal(calls[2].options.body.userId, account.id);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2].options.body.permissions.find((row) => row.module_key === "sales"))), {
    module_key: "sales",
    can_read: true,
    can_create: false,
    can_update: true,
    can_delete: true
  });
  assert.equal(saved.changes, 1);
});

test("permission bundle save sends all granular keys in one atomic RPC payload", async () => {
  const api = createAdminApi();
  const permissions = Object.fromEntries(api.permissionKeys.map((key) => [key, {
    can_read: key === "customers" || key === "report_top_customers",
    can_create: key === "customers",
    can_update: false,
    can_delete: false
  }]));
  let call;
  const client = {
    functions: {
      async invoke(name, options) {
        call = { name, options };
        return { data: { permissions: options.body.permissions, changes: 2 }, error: null };
      }
    }
  };

  const result = await api.savePermissionBundle(client, account.id, permissions);

  assert.equal(call.name, "manage-erp-users");
  assert.equal(call.options.body.action, "save-permissions");
  assert.equal(call.options.body.userId, account.id);
  assert.equal(call.options.body.permissions.length, api.permissionKeys.length);
  assert.equal(result.changes, 2);
  assert.deepEqual(
    JSON.parse(JSON.stringify(call.options.body.permissions.map((row) => row.module_key))),
    JSON.parse(JSON.stringify(api.permissionKeys))
  );
  assert.deepEqual(JSON.parse(JSON.stringify(call.options.body.permissions[0])), {
    module_key: "customers",
    can_read: true,
    can_create: true,
    can_update: false,
    can_delete: false
  });
});

test("permission bundle validation rejects write-without-read and report writes before RPC", async () => {
  const api = createAdminApi();
  const permissions = Object.fromEntries(api.permissionKeys.map((key) => [key, {
    can_read: false,
    can_create: false,
    can_update: false,
    can_delete: false
  }]));
  let calls = 0;
  const client = { functions: { async invoke() { calls += 1; return { data: {}, error: null }; } } };

  permissions.customers.can_create = true;
  await assert.rejects(api.savePermissionBundle(client, account.id, permissions), /Read permission is required/);
  permissions.customers.can_create = false;
  permissions.report_top_customers.can_read = true;
  permissions.report_top_customers.can_update = true;
  await assert.rejects(api.savePermissionBundle(client, account.id, permissions), /Reports access is read-only/);
  assert.equal(calls, 0);
});

test("regular-user account creation, profile edit, and access actions use protected Edge Function requests", async () => {
  const api = createAdminApi();
  const calls = [];
  const client = {
    functions: {
      async invoke(name, options) {
        calls.push({ name, options });
        const action = options.body.action;
        if (action === "create-user") {
          return { data: { user: { ...account, name: options.body.fullName, username: options.body.username, role: "user", status: "pending" } }, error: null };
        }
        return {
          data: { user: { ...account, name: options.body.fullName ?? account.name, username: options.body.username ?? account.username, status: action === "block-user" ? "blocked" : action === "unblock-user" ? "active" : account.status } },
          error: null
        };
      }
    }
  };

  const created = await api.createUser(client, {
    email: "new-user@example.test",
    fullName: "New User",
    username: "new.user",
    role: "user"
  });
  assert.equal(created.status, "pending");

  const updated = await api.updateUserProfile(client, account.id, {
    email: "updated@example.test",
    fullName: "Updated User",
    username: "updated.user"
  });
  assert.equal(updated.name, "Updated User");

  const blocked = await api.setUserAccess(client, account.id, true);
  assert.equal(blocked.status, "blocked");
  const unblocked = await api.setUserAccess(client, account.id, false);
  assert.equal(unblocked.status, "active");

  assert.deepEqual(JSON.parse(JSON.stringify(calls.map((call) => call.options.body.action))), [
    "create-user", "update-user-profile", "block-user", "unblock-user"
  ]);
  await assert.rejects(api.createUser(client, {
    email: "invalid",
    fullName: "Invalid User",
    username: "invalid",
    role: "superadmin"
  }), /valid email|role|Super Admin/i);
});
