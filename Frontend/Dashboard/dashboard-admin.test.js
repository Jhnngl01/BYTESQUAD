import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "dashboard-admin.js"), "utf8");

function createAdminApi(timers = [], confirm = () => true, prompt = () => null) {
  const window = {
    confirm,
    prompt,
    setInterval(callback, delay) {
      const timer = { callback, delay, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearInterval(timer) {
      timer.cleared = true;
    }
  };
  vm.runInNewContext(source, { window, Object, Array, Set, RegExp, Error, TypeError });
  return window.HopeDashboardAdmin;
}

function createAdminRoot() {
  const elements = new Map();
  return {
    querySelector(selector) {
      if (!elements.has(selector)) {
        const listeners = new Map();
        elements.set(selector, {
          dataset: {},
          listeners,
          addEventListener(type, callback) {
            listeners.set(type, callback);
          },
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
  emailVerified: true,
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

test("customer-link API validates account and customer number and checks the RPC response", async () => {
  const api = createAdminApi();
  const requests = [];
  const client = {
    functions: {
      async invoke(name, { body }) {
        requests.push({ name, body });
        return {
          data: { linked: true, alreadyLinked: false, customerNo: "C0001" },
          error: null
        };
      }
    }
  };
  const result = await api.linkStorefrontCustomer(client, account.id, " c0001 ");
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    customerNo: "C0001",
    alreadyLinked: false
  });
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0])), {
    name: "manage-erp-users",
    body: {
      action: "link-storefront-customer",
      userId: account.id,
      customerNo: "C0001"
    }
  });
  await assert.rejects(api.linkStorefrontCustomer(client, "invalid", "C0001"), /account ID/);
  await assert.rejects(api.linkStorefrontCustomer(client, account.id, "bad customer"), /customer number/);
});

test("open admin view automatically refreshes accounts and stops polling when closed", async () => {
  const timers = [];
  const api = createAdminApi(timers);
  const root = createAdminRoot();
  const addedAccount = {
    ...account,
    id: "223e4567-e89b-42d3-a456-426614174001",
    email: "new-user@example.test"
  };
  let users = [account];
  const client = {
    functions: {
      async invoke() {
        return { data: { users, page: 1, hasMore: false }, error: null };
      }
    }
  };

  api.initializeView({ root, client, role: "admin", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 15_000);
  assert.doesNotMatch(root.elements.get("#admin-accounts-body").innerHTML, /new-user@example\.test/);

  users = [addedAccount, account];
  timers[0].callback();
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(root.elements.get("#admin-accounts-body").innerHTML, /new-user@example\.test/);
  api.closeView();
  assert.equal(timers[0].cleared, true);
});

test("Approve and Block actions update the account and refresh its rendered status", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const pendingAccount = { ...account, status: "pending" };
  const updates = [];
  const client = {
    functions: {
      async invoke(name, { body }) {
        assert.equal(name, "manage-erp-users");
        if (body.action === "list") {
          return { data: { users: [pendingAccount], page: 1, hasMore: false }, error: null };
        }
        updates.push(body.status);
        return {
          data: { user: { ...pendingAccount, status: body.status } },
          error: null
        };
      }
    }
  };
  api.initializeView({ root, client, role: "admin", currentUserId: "admin-id", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const accountBody = root.elements.get("#admin-accounts-body");
  assert.match(accountBody.innerHTML, /Approve/);
  assert.match(accountBody.innerHTML, /Remove/);
  assert.doesNotMatch(accountBody.innerHTML, />Block</);
  const clickAction = (value) => {
    const button = {
      dataset: {
        userId: pendingAccount.id,
        adminChange: "status",
        adminValue: value
      },
      isConnected: true,
      closest() { return this; }
    };
    accountBody.listeners.get("click")({
      target: {
        closest(selector) {
          return selector === "[data-admin-change]" ? button : null;
        }
      }
    });
  };

  clickAction("active");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(updates, ["active"]);
  assert.match(accountBody.innerHTML, /Active/);
  assert.doesNotMatch(accountBody.innerHTML, />Approve</);
  assert.match(accountBody.innerHTML, /Block/);
  assert.doesNotMatch(accountBody.innerHTML, />Remove</);

  clickAction("blocked");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(updates, ["active", "blocked"]);
  assert.match(accountBody.innerHTML, /Blocked/);
  assert.doesNotMatch(accountBody.innerHTML, />Block</);
});

test("active verified Users can be linked to an ERP customer with explicit confirmation", async () => {
  const confirmations = [];
  const requests = [];
  const api = createAdminApi([], (message) => {
    confirmations.push(message);
    return true;
  }, () => " c0001 ");
  const root = createAdminRoot();
  const client = {
    functions: {
      async invoke(name, { body }) {
        assert.equal(name, "manage-erp-users");
        requests.push(body);
        if (body.action === "list") {
          return { data: { users: [account], page: 1, hasMore: false }, error: null };
        }
        return {
          data: { linked: true, alreadyLinked: false, customerNo: "C0001" },
          error: null
        };
      }
    }
  };
  api.initializeView({ root, client, role: "admin", currentUserId: "admin-id", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const accountBody = root.elements.get("#admin-accounts-body");
  assert.match(accountBody.innerHTML, /data-admin-link-customer[^>]*>Link ERP customer/);
  const linkButton = {
    dataset: { userId: account.id },
    isConnected: true,
    disabled: false
  };
  accountBody.listeners.get("click")({
    target: {
      closest(selector) {
        return selector === "[data-admin-link-customer]" ? linkButton : null;
      }
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(confirmations[0], /customer's Store order history/);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[1])), {
    action: "link-storefront-customer",
    userId: account.id,
    customerNo: "C0001"
  });
  assert.match(accountBody.innerHTML, /ERP customer linked/);
  assert.equal(root.elements.get("#admin-feedback").textContent, "ERP customer C0001 linked to user@example.test.");
});

test("the Primary Super Admin can permanently remove a blocked account", async () => {
  const confirmations = [];
  const api = createAdminApi([], (message) => {
    confirmations.push(message);
    return true;
  });
  const root = createAdminRoot();
  const blockedAccount = { ...account, status: "blocked" };
  const requests = [];
  const client = {
    functions: {
      async invoke(name, { body }) {
        assert.equal(name, "manage-erp-users");
        requests.push(body);
        if (body.action === "list") {
          return { data: { users: [blockedAccount], page: 1, hasMore: false }, error: null };
        }
        return { data: { deleted: true, userId: body.userId }, error: null };
      }
    }
  };
  api.initializeView({
    root,
    client,
    role: "superadmin",
    currentUserId: "owner-id",
    isPrimarySuperAdmin: true,
    notify() {}
  });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const accountBody = root.elements.get("#admin-accounts-body");
  assert.match(accountBody.innerHTML, /Activate/);
  assert.match(accountBody.innerHTML, /data-admin-remove[^>]*>Remove</);
  const removeButton = {
    dataset: { userId: blockedAccount.id },
    isConnected: true,
    disabled: false
  };
  accountBody.listeners.get("click")({
    target: { closest: (selector) => selector === "[data-admin-remove]" ? removeButton : null }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(confirmations[0], /Permanently remove user@example\.test/);
  assert.match(confirmations[0], /cannot be undone/);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[1])), {
    action: "delete-blocked-account",
    userId: blockedAccount.id
  });
  assert.match(accountBody.innerHTML, /No accounts are available/);
  assert.equal(root.elements.get("#admin-feedback").textContent, "Blocked account permanently removed.");
});

test("Remove rejects a requesting account without deleting it", async () => {
  const confirmations = [];
  const api = createAdminApi([], (message) => {
    confirmations.push(message);
    return true;
  });
  const root = createAdminRoot();
  const pendingAccount = { ...account, status: "pending" };
  const updates = [];
  const client = {
    functions: {
      async invoke(_name, { body }) {
        if (body.action === "list") {
          return { data: { users: [pendingAccount], page: 1, hasMore: false }, error: null };
        }
        updates.push(body.status);
        return { data: { user: { ...pendingAccount, status: body.status } }, error: null };
      }
    }
  };
  api.initializeView({ root, client, role: "admin", currentUserId: "admin-id", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));

  const accountBody = root.elements.get("#admin-accounts-body");
  const removeButton = {
    dataset: {
      userId: pendingAccount.id,
      adminChange: "status",
      adminValue: "blocked"
    },
    isConnected: true
  };
  accountBody.listeners.get("click")({
    target: {
      closest(selector) {
        return selector === "[data-admin-change]" ? removeButton : null;
      }
    }
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(updates, ["blocked"]);
  assert.match(confirmations[0], /Remove user@example\.test from requesting accounts/);
  assert.match(confirmations[0], /account will be retained/);
  assert.match(accountBody.innerHTML, /Blocked/);
  assert.doesNotMatch(accountBody.innerHTML, />Remove</);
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

test("the signed-in Super Admin row keeps read-only controls visible without querying permissions", async () => {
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
  assert.match(permissionSelector.innerHTML, /Hope User · Super Admin \(full access\)/);
  assert.doesNotMatch(permissionSelector.innerHTML, /user@example\.test/);
  assert.equal(tableReads, 0);
  assert.match(permissionRows, /data-permission-group-read="customers" checked disabled/);
  assert.match(permissionRows, /data-resource-key="customers" data-permission-action="can_create" checked disabled/);
  assert.match(permissionRows, /data-permission-group-action="all"/);
  assert.match(permissionRows, /data-permission-group-action="none"/);
  assert.doesNotMatch(permissionRows, /Add Job History|Edit Job History|Delete Job History/);
  assert.equal(root.elements.get("#admin-permission-save").disabled, true);
});

test("job-history write controls remain interactive and can enable their read prerequisite", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const client = {
    functions: {
      async invoke() {
        return { data: { users: [account], page: 1, hasMore: false }, error: null };
      }
    },
    from() {
      return {
        select() {
          return {
            async eq() {
              return {
                data: [{
                  module_key: "jobhistory",
                  can_read: false,
                  can_create: false,
                  can_update: false,
                  can_delete: false
                }],
                error: null
              };
            }
          };
        }
      };
    }
  };

  api.initializeView({ root, client, role: "superadmin", currentUserId: "admin-id", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));

  const permissionRows = root.elements.get("#admin-permission-groups").innerHTML;
  assert.match(permissionRows, /View Job History/);
  assert.match(permissionRows, /data-resource-key="jobhistory" data-permission-action="can_create"/);
  assert.match(permissionRows, /data-resource-key="jobhistory" data-permission-action="can_update"/);
  assert.match(permissionRows, /data-resource-key="jobhistory" data-permission-action="can_delete"/);
  assert.match(permissionRows, /class="admin-rights-items" aria-disabled="true"/);
  assert.match(permissionRows, /data-resource-key="jobhistory" data-permission-action="can_create"\s+disabled/);

  const headerInput = {
    checked: true,
    dataset: { permissionGroupRead: "human-resources" }
  };
  root.elements.get("#admin-permission-groups").listeners.get("change")({
    target: {
      closest(selector) {
        return selector === "[data-permission-group-read]" ? headerInput : null;
      }
    }
  });
  const enabledRows = root.elements.get("#admin-permission-groups").innerHTML;
  assert.match(enabledRows, /class="admin-rights-items" aria-disabled="false"/);
  assert.doesNotMatch(enabledRows, /data-resource-key="jobhistory" data-permission-action="can_create"\s+disabled/);

  const createInput = {
    checked: true,
    dataset: { resourceKey: "jobhistory", permissionAction: "can_create" }
  };
  root.elements.get("#admin-permission-groups").listeners.get("change")({
    target: {
      closest(selector) {
        return selector === "[data-permission-group-item]" ? createInput : null;
      }
    }
  });
  const updatedRows = root.elements.get("#admin-permission-groups").innerHTML;
  assert.match(updatedRows, /data-resource-key="jobhistory" data-permission-action="can_read" checked/);
  assert.match(updatedRows, /data-resource-key="jobhistory" data-permission-action="can_create" checked/);
});

test("module permissions only list and load permissions for approved accounts", async () => {
  const api = createAdminApi();
  const root = createAdminRoot();
  const pendingAccount = { ...account, id: "323e4567-e89b-42d3-a456-426614174002", status: "pending", name: "Requesting User" };
  const blockedAccount = { ...account, id: "423e4567-e89b-42d3-a456-426614174003", status: "blocked", name: "Blocked User" };
  const approvedAccount = { ...account, name: "Approved User" };
  const permissionQueries = [];
  const client = {
    functions: {
      async invoke() {
        return {
          data: { users: [pendingAccount, blockedAccount, approvedAccount], page: 1, hasMore: false },
          error: null
        };
      }
    },
    from() {
      return {
        select() {
          return {
            async eq(_column, userId) {
              permissionQueries.push(userId);
              return { data: [], error: null };
            }
          };
        }
      };
    }
  };

  api.initializeView({ root, client, role: "superadmin", currentUserId: "admin-id", notify() {} });
  api.openView();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));

  const selector = root.elements.get("#admin-permission-user").innerHTML;
  assert.match(selector, /Approved User/);
  assert.doesNotMatch(selector, /Requesting User|Blocked User/);
  assert.deepEqual(permissionQueries, [approvedAccount.id]);

  const permissionRows = root.elements.get("#admin-permission-groups").innerHTML;
  assert.match(permissionRows, /data-permission-group-read="sales" checked disabled/);
  assert.match(permissionRows, /Sales read access is enabled for all approved accounts/);
  const saleDetailsControl = permissionRows.match(
    /<input type="checkbox" data-permission-group-item data-resource-key="salesdetail" data-permission-action="can_read"([^>]*)>/
  );
  assert.ok(saleDetailsControl);
  assert.doesNotMatch(saleDetailsControl[1], /checked|disabled/);

  const permissionGroupRoot = root.elements.get("#admin-permission-groups");
  permissionGroupRoot.listeners.get("click")({
    target: {
      closest(selector) {
        return selector === "[data-permission-group-action]"
          ? { dataset: { permissionGroupKey: "sales", permissionGroupAction: "none" } }
          : null;
      }
    }
  });
  const clearedSalesRights = permissionGroupRoot.innerHTML;
  assert.match(clearedSalesRights, /data-permission-group-read="sales" checked disabled/);
  assert.doesNotMatch(
    clearedSalesRights,
    /data-resource-key="salesdetail" data-permission-action="can_read" checked/
  );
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

test("global Sales read is represented without a stored row or Sales Details access", async () => {
  const api = createAdminApi();
  const client = {
    from() {
      return {
        select() {
          return {
            async eq() {
              return { data: [], error: null };
            }
          };
        }
      };
    }
  };

  const permissions = await api.loadModulePermissions(client, account.id);

  assert.equal(permissions.sales.can_read, true);
  assert.equal(permissions.sales.can_create, false);
  assert.equal(permissions.salesdetail.can_read, false);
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
