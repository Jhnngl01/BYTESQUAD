import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "dashboard-admin.js"), "utf8");

function createAdminApi() {
  const window = {};
  vm.runInNewContext(source, { window, Object, Array, Set, RegExp, Error, TypeError });
  return window.HopeDashboardAdmin;
}

function createAdminRoot() {
  const elements = new Map();
  return {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, {
          dataset: {},
          addEventListener() {},
          setAttribute() {},
          querySelectorAll() { return []; }
        });
      }
      return elements.get(selector);
    },
    elements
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
});

test("only the Primary Super Admin can manage another Super Admin account", () => {
  const api = createAdminApi();
  assert.equal(api.canManageAccount("superadmin", "superadmin"), false);
  assert.equal(api.canManageAccount("superadmin", "superadmin", {
    isPrimarySuperAdmin: true
  }), true);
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

test("account creation submits a validated pending User with normalized details", async () => {
  const api = createAdminApi();
  let request;
  const pendingAccount = { ...account, name: "Hope User", email: "new@example.test", status: "pending" };
  const client = {
    functions: {
      async invoke(name, options) {
        request = { name, options };
        return { data: { user: pendingAccount }, error: null };
      }
    }
  };

  const created = await api.createAccount(client, {
    fullName: " Hope User ",
    email: " New@Example.Test ",
    password: "a-secure-password",
    confirmation: "a-secure-password"
  });

  assert.equal(request.name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)), {
    action: "create-account",
    fullName: "Hope User",
    email: "new@example.test",
    password: "a-secure-password",
    confirmation: "a-secure-password"
  });
  assert.equal(created.status, "pending");
  await assert.rejects(api.createAccount(client, {
    fullName: "Hope User",
    email: "new@example.test",
    password: "short",
    confirmation: "short"
  }), /between 12 and 128 characters/);
});

test("profile updates submit only the normalized name and email", async () => {
  const api = createAdminApi();
  let request;
  const client = {
    functions: {
      async invoke(name, options) {
        request = { name, options };
        return { data: { user: { ...account, name: "New Name", email: "new@example.test" } }, error: null };
      }
    }
  };

  const updated = await api.updateProfile(client, account.id, {
    fullName: " New Name ",
    email: " New@Example.Test "
  });

  assert.equal(request.name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)), {
    action: "update-profile",
    userId: account.id,
    fullName: "New Name",
    email: "new@example.test"
  });
  assert.equal(updated.name, "New Name");
  await assert.rejects(api.updateProfile(client, account.id, {
    fullName: "New Name",
    email: "not-an-email"
  }), /valid email address/);
});

test("pending approval uses the dedicated action and preserves the assigned role", async () => {
  const api = createAdminApi();
  let request;
  const activeAccount = { ...account, status: "active" };
  const client = {
    functions: {
      async invoke(name, options) {
        request = { name, options };
        return { data: { user: activeAccount }, error: null };
      }
    }
  };

  const approved = await api.approvePendingUser(client, account.id, "user");

  assert.equal(request.name, "manage-erp-users");
  assert.deepEqual(JSON.parse(JSON.stringify(request.options.body)), {
    action: "approve-pending",
    userId: account.id
  });
  assert.equal(approved.status, "active");
  assert.equal(approved.role, "user");
  await assert.rejects(api.approvePendingUser(client, "invalid-id", "user"), /valid account ID/);
  await assert.rejects(api.approvePendingUser(client, account.id, "superadmin"), /assigned User or Admin/);
});

test("only Super Admins see Approve for pending accounts", async () => {
  const pendingAccount = { ...account, status: "pending" };
  const activeAccount = {
    ...account,
    id: "323e4567-e89b-42d3-a456-426614174002",
    name: "Active User",
    email: "active@example.test"
  };
  const createClient = () => ({
    functions: {
      async invoke() {
        return { data: { users: [pendingAccount, activeAccount], page: 1, hasMore: false }, error: null };
      }
    },
    from() {
      return {
        select() {
          return this;
        },
        async eq() {
          return { data: [], error: null };
        }
      };
    }
  });

  for (const role of ["admin", "superadmin"]) {
    const api = createAdminApi();
    const root = createAdminRoot();
    api.initializeView({
      root,
      client: createClient(),
      role,
      currentUserId: "223e4567-e89b-42d3-a456-426614174001",
      isPrimarySuperAdmin: role === "superadmin",
      notify() {}
    });
    api.openView();
    await new Promise((resolve) => setImmediate(resolve));

    const rows = root.elements.get("#admin-accounts-body").innerHTML;
    if (role === "superadmin") {
      assert.match(rows, /data-admin-approve="true"/);
      assert.match(rows, /data-admin-change="role" data-admin-value="admin"/);
    } else {
      assert.doesNotMatch(rows, /data-admin-approve="true"/);
      assert.doesNotMatch(rows, /data-admin-change="role" data-admin-value="admin"/);
      assert.match(rows, /Pending Super Admin approval/);
    }
    assert.doesNotMatch(rows, /data-admin-change="status" data-admin-value="active"/);
  }
});

test("module permissions use the protected table and superadmin RPC", async () => {
  const api = createAdminApi();
  const calls = [];
  const client = {
    from(table) {
      calls.push({ table });
      return {
        select(columns) {
          calls[calls.length - 1].columns = columns;
          return this;
        },
        eq(field, value) {
          calls[calls.length - 1].filter = [field, value];
          return Promise.resolve({
            data: [{ module_key: "sales", can_read: true, can_create: false, can_update: true, can_delete: false }],
            error: null
          });
        }
      };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { error: null };
    }
  };

  const permissions = await api.loadModulePermissions(client, account.id);
  await api.saveModulePermission(client, account.id, "sales", permissions.sales);

  assert.equal(calls[0].table, "erp_module_permissions");
  assert.equal(calls[0].columns, "module_key,can_read,can_create,can_update,can_delete");
  assert.deepEqual(calls[0].filter, ["user_id", account.id]);
  assert.deepEqual(JSON.parse(JSON.stringify(permissions.sales)), {
    can_read: true,
    can_create: false,
    can_update: true,
    can_delete: false
  });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), {
    name: "set_erp_module_permissions",
    args: {
      p_user_id: account.id,
      p_module_key: "sales",
      p_can_read: true,
      p_can_create: false,
      p_can_update: true,
      p_can_delete: false
    }
  });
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
    async rpc(name, args) {
      call = { name, args };
      return { error: null };
    }
  };

  await api.savePermissionBundle(client, account.id, permissions);

  assert.equal(call.name, "set_erp_module_permissions_batch");
  assert.equal(call.args.p_user_id, account.id);
  assert.equal(call.args.p_permissions.length, api.permissionKeys.length);
  assert.deepEqual(
    JSON.parse(JSON.stringify(call.args.p_permissions.map((row) => row.module_key))),
    JSON.parse(JSON.stringify(api.permissionKeys))
  );
  assert.deepEqual(JSON.parse(JSON.stringify(call.args.p_permissions[0])), {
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
  const client = { async rpc() { calls += 1; return { error: null }; } };

  permissions.customers.can_create = true;
  await assert.rejects(api.savePermissionBundle(client, account.id, permissions), /Read permission is required/);
  permissions.customers.can_create = false;
  permissions.report_top_customers.can_read = true;
  permissions.report_top_customers.can_update = true;
  await assert.rejects(api.savePermissionBundle(client, account.id, permissions), /Reports access is read-only/);
  assert.equal(calls, 0);
});
