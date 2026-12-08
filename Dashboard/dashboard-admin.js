(() => {
  const accountRoles = new Set(["superadmin", "admin", "user"]);
  const accountStatuses = new Set(["active", "pending", "blocked"]);
  const permissionKeys = Object.freeze([
    "customers",
    "products",
    "pricing",
    "employees",
    "jobs",
    "departments",
    "jobhistory",
    "sales",
    "payments",
    "salesdetail",
    "reports",
    "report_top_customers",
    "report_product_master",
    "report_top_products",
    "report_active_employees",
    "report_all_employees",
    "report_employee_job_history",
    "report_top_sales",
    "report_payments",
    "report_sources"
  ]);
  const permissionActions = Object.freeze(["can_read", "can_create", "can_update", "can_delete"]);
  const permissionGroups = Object.freeze([
    {
      key: "customers",
      label: "Customer Management",
      readKeys: ["customers"],
      items: [
        { key: "customers", action: "can_create", label: "Add Customer" },
        { key: "customers", action: "can_update", label: "Edit Customer" },
        { key: "customers", action: "can_delete", label: "Delete Customer" }
      ]
    },
    {
      key: "products",
      label: "Product Management",
      readKeys: ["products", "pricing"],
      items: [
        { key: "products", action: "can_create", label: "Add Product" },
        { key: "products", action: "can_update", label: "Edit Product" },
        { key: "products", action: "can_delete", label: "Delete Product" },
        { key: "pricing", action: "can_create", label: "Add Price" },
        { key: "pricing", action: "can_update", label: "Edit Price" },
        { key: "pricing", action: "can_delete", label: "Delete Price" }
      ]
    },
    {
      key: "human-resources",
      label: "Human Resources",
      readKeys: ["employees", "jobs", "departments"],
      items: [
        { key: "jobs", action: "can_create", label: "Add Job" },
        { key: "jobs", action: "can_update", label: "Edit Job" },
        { key: "jobs", action: "can_delete", label: "Delete Job" },
        { key: "departments", action: "can_create", label: "Add Department" },
        { key: "departments", action: "can_update", label: "Edit Department" },
        { key: "departments", action: "can_delete", label: "Delete Department" },
        { key: "employees", action: "can_create", label: "Add Employee" },
        { key: "employees", action: "can_update", label: "Edit Employee" },
        { key: "employees", action: "can_delete", label: "Delete Employee" },
        { key: "jobhistory", action: "can_read", label: "View Job History" },
        { key: "jobhistory", action: "can_create", label: "Add Job History", requiresRead: "jobhistory" },
        { key: "jobhistory", action: "can_update", label: "Edit Job History", requiresRead: "jobhistory" },
        { key: "jobhistory", action: "can_delete", label: "Delete Job History", requiresRead: "jobhistory" }
      ]
    },
    {
      key: "sales",
      label: "Sales",
      readKeys: ["sales", "salesdetail"],
      items: [
        { key: "sales", action: "can_create", label: "Add Sale" },
        { key: "sales", action: "can_update", label: "Edit Sale" },
        { key: "sales", action: "can_delete", label: "Delete Sale" },
        { key: "salesdetail", action: "can_read", label: "View Sale Details" },
        { key: "salesdetail", action: "can_create", label: "Add Sale Detail", requiresRead: "salesdetail" },
        { key: "salesdetail", action: "can_update", label: "Edit Sale Detail", requiresRead: "salesdetail" },
        { key: "salesdetail", action: "can_delete", label: "Delete Sale Detail", requiresRead: "salesdetail" }
      ]
    },
    {
      key: "payments",
      label: "Payments",
      readKeys: ["payments"],
      items: [
        { key: "payments", action: "can_create", label: "Add Payment" },
        { key: "payments", action: "can_update", label: "Edit Payment" },
        { key: "payments", action: "can_delete", label: "Delete Payment" }
      ]
    },
    {
      key: "reports",
      label: "Reports",
      readKeys: ["reports"],
      items: [
        { key: "report_top_customers", action: "can_read", label: "Top Customers", requiresRead: "reports" },
        { key: "report_product_master", action: "can_read", label: "Product Master List", requiresRead: "reports" },
        { key: "report_top_products", action: "can_read", label: "Top Products", requiresRead: "reports" },
        { key: "report_active_employees", action: "can_read", label: "Active Employees", requiresRead: "reports" },
        { key: "report_all_employees", action: "can_read", label: "All Employees", requiresRead: "reports" },
        { key: "report_employee_job_history", action: "can_read", label: "Employee Job History", requiresRead: "reports" },
        { key: "report_top_sales", action: "can_read", label: "Top Sales", requiresRead: "reports" },
        { key: "report_payments", action: "can_read", label: "Payment Report", requiresRead: "reports" },
        { key: "report_sources", action: "can_read", label: "Data Sources", requiresRead: "reports" }
      ]
    }
  ]);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function isAccount(account) {
    return account
      && typeof account.id === "string"
      && uuidPattern.test(account.id)
      && typeof account.email === "string"
      && (account.name == null || typeof account.name === "string")
      && (account.role == null || accountRoles.has(account.role))
      && (account.status == null || accountStatuses.has(account.status))
      && (account.isPrimarySuperAdmin == null || typeof account.isPrimarySuperAdmin === "boolean")
      && (!account.isPrimarySuperAdmin || account.role === "superadmin")
      && (account.created_at == null || typeof account.created_at === "string");
  }

  function canManageAccount(callerRole, targetRole, {
    isPrimarySuperAdmin = false,
    isSelf = false,
    targetIsPrimarySuperAdmin = false
  } = {}) {
    if (isSelf || targetIsPrimarySuperAdmin) return false;
    if (callerRole === "superadmin") {
      return targetRole !== "superadmin" || isPrimarySuperAdmin;
    }
    return callerRole === "admin" && targetRole === "user";
  }

  function isReadOnlySuperAdminPermissions(account, currentUserId) {
    return account?.role === "superadmin" && account.id === currentUserId;
  }

  function fullAccessPermissions() {
    return Object.fromEntries(permissionKeys.map((key) => [
      key,
      {
        can_read: true,
        can_create: key !== "reports" && !key.startsWith("report_"),
        can_update: key !== "reports" && !key.startsWith("report_"),
        can_delete: key !== "reports" && !key.startsWith("report_")
      }
    ]));
  }

  function emptyPermissions() {
    return Object.fromEntries(permissionKeys.map((key) => [
      key,
      { can_read: false, can_create: false, can_update: false, can_delete: false }
    ]));
  }

  async function getFunctionError(error, action) {
    const response = error?.context;
    const status = Number.isInteger(response?.status) ? response.status : null;
    let responseBody;
    if (typeof response?.clone === "function") {
      try {
        responseBody = await response.clone().json();
      } catch {
        responseBody = null;
      }
    }
    if (typeof responseBody?.error === "string" && responseBody.error.trim()) {
      return new Error(status === null
        ? responseBody.error
        : `${responseBody.error} (HTTP ${status})`);
    }
    if (status === 404 && action === "list") {
      return new Error(
        "The manage-erp-users Edge Function route was not found in the configured Supabase project (HTTP 404). Verify the project URL and function deployment."
      );
    }
    if (status !== null) {
      return new Error(`Account management request failed (HTTP ${status}).`);
    }
    if (error?.message && error.message !== "Edge Function returned a non-2xx status code") {
      return error;
    }
    const errorType = typeof error?.name === "string" && error.name
      ? error.name
      : "UnknownError";
    return new Error(`Account management request failed (${errorType}); response details were unavailable.`);
  }

  async function invokeManagementFunction(client, body) {
    if (!client?.functions?.invoke) {
      throw new Error("Supabase account management is unavailable.");
    }
    const { data, error } = await client.functions.invoke("manage-erp-users", { body });
    if (error) throw await getFunctionError(error, body.action);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TypeError("The account-management response was invalid.");
    }
    if (typeof data.error === "string" && data.error) throw new Error(data.error);
    return data;
  }

  async function listAccounts(client, page) {
    if (!Number.isInteger(page) || page < 1) {
      throw new TypeError("The account page must be a positive integer.");
    }
    const data = await invokeManagementFunction(client, { action: "list", page });
    if (!Array.isArray(data.users)
      || data.page !== page
      || typeof data.hasMore !== "boolean"
      || !data.users.every(isAccount)) {
      throw new TypeError("The account-management response did not contain valid accounts.");
    }
    return { users: data.users, page: data.page, hasMore: data.hasMore };
  }

  async function updateAccount(client, userId, changes) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
      throw new TypeError("Account changes must be an object.");
    }
    const keys = Object.keys(changes);
    if (!keys.length || keys.some((key) => key !== "role" && key !== "status")) {
      throw new TypeError("Only account role and status can be changed.");
    }
    if (Object.hasOwn(changes, "role") && changes.role !== "admin" && changes.role !== "user") {
      throw new TypeError("Only Admin and User roles can be assigned.");
    }
    if (Object.hasOwn(changes, "status") && !accountStatuses.has(changes.status)) {
      throw new TypeError("The account status is invalid.");
    }

    const data = await invokeManagementFunction(client, {
      action: "update-account",
      userId,
      ...changes
    });
    if (!isAccount(data.user) || data.user.id !== userId) {
      throw new TypeError("The account-management response did not contain the updated account.");
    }
    return data.user;
  }

  async function createAccount(client, details) {
    if (!details || typeof details !== "object" || Array.isArray(details)) {
      throw new TypeError("Account details must be an object.");
    }
    const allowedKeys = new Set(["fullName", "email", "password", "confirmation"]);
    if (Object.keys(details).some((key) => !allowedKeys.has(key))) {
      throw new TypeError("Only name, email, and password details can be submitted.");
    }
    const fullName = typeof details.fullName === "string" ? details.fullName.trim() : "";
    const email = typeof details.email === "string" ? details.email.trim().toLowerCase() : "";
    const password = typeof details.password === "string" ? details.password : "";
    const confirmation = typeof details.confirmation === "string" ? details.confirmation : "";
    if (!fullName || fullName.length > 100) throw new TypeError("Enter a full name between 1 and 100 characters.");
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TypeError("Enter a valid email address.");
    if (password.length < 12 || password.length > 128) throw new TypeError("Use a password between 12 and 128 characters.");
    if (password !== confirmation) throw new TypeError("Passwords do not match.");

    const data = await invokeManagementFunction(client, {
      action: "create-account",
      fullName,
      email,
      password,
      confirmation
    });
    if (!isAccount(data.user) || data.user.role !== "user" || data.user.status !== "pending") {
      throw new TypeError("The account-management response did not contain a pending User account.");
    }
    return data.user;
  }

  async function updateProfile(client, userId, details) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!details || typeof details !== "object" || Array.isArray(details)) {
      throw new TypeError("Profile details must be an object.");
    }
    const allowedKeys = new Set(["fullName", "email"]);
    const keys = Object.keys(details);
    if (keys.length !== 2 || keys.some((key) => !allowedKeys.has(key))) {
      throw new TypeError("Both name and email must be provided.");
    }
    const fullName = typeof details.fullName === "string" ? details.fullName.trim() : "";
    const email = typeof details.email === "string" ? details.email.trim().toLowerCase() : "";
    if (!fullName || fullName.length > 100) throw new TypeError("Enter a full name between 1 and 100 characters.");
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TypeError("Enter a valid email address.");

    const data = await invokeManagementFunction(client, {
      action: "update-profile",
      userId,
      fullName,
      email
    });
    if (!isAccount(data.user) || data.user.id !== userId) {
      throw new TypeError("The account-management response did not contain the updated profile.");
    }
    return data.user;
  }

  async function approvePendingUser(client, userId, currentRole) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!accountRoles.has(currentRole) || currentRole === "superadmin") {
      throw new TypeError("Only an assigned User or Admin account can be approved.");
    }
    const data = await invokeManagementFunction(client, { action: "approve-pending", userId });
    if (!isAccount(data.user)
      || data.user.id !== userId
      || data.user.status !== "active"
      || data.user.role !== currentRole) {
      throw new TypeError("The account-management response did not preserve and activate the pending account.");
    }
    return data.user;
  }

  async function loadModulePermissions(client, userId) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    const { data, error } = await client
      .from("erp_module_permissions")
      .select("module_key,can_read,can_create,can_update,can_delete")
      .eq("user_id", userId);
    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new TypeError("The module-permission response was invalid.");
    }

    const permissions = emptyPermissions();
    for (const row of data) {
      if (!permissionKeys.includes(row.module_key)
        || !permissionActions.every((key) => typeof row[key] === "boolean")) {
        throw new TypeError("The module-permission response contained invalid values.");
      }
      permissions[row.module_key] = {
        can_read: row.can_read,
        can_create: row.can_create,
        can_update: row.can_update,
        can_delete: row.can_delete
      };
    }
    return permissions;
  }

  async function saveModulePermission(client, userId, moduleKey, permissions) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!permissionKeys.includes(moduleKey)) {
      throw new TypeError("The module key is invalid.");
    }
    if (!permissions || permissionActions.some((key) => typeof permissions[key] !== "boolean")) {
      throw new TypeError("All module permissions must be explicitly true or false.");
    }
    if ((permissions.can_create || permissions.can_update || permissions.can_delete) && !permissions.can_read) {
      throw new TypeError("Read permission is required before create, update, or delete access.");
    }
    if ((moduleKey === "reports" || moduleKey.startsWith("report_"))
      && (permissions.can_create || permissions.can_update || permissions.can_delete)) {
      throw new TypeError("Reports access is read-only.");
    }
    const { error } = await client.rpc("set_erp_module_permissions", {
      p_user_id: userId,
      p_module_key: moduleKey,
      p_can_read: permissions.can_read,
      p_can_create: permissions.can_create,
      p_can_update: permissions.can_update,
      p_can_delete: permissions.can_delete
    });
    if (error) throw error;
  }

  async function savePermissionBundle(client, userId, permissions) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
      throw new TypeError("Module permissions must be provided as an object.");
    }
    const keys = Object.keys(permissions).sort();
    if (keys.length !== permissionKeys.length
      || keys.some((key, index) => key !== [...permissionKeys].sort()[index])) {
      throw new TypeError("The permission set does not match the supported ERP rights.");
    }
    const rows = permissionKeys.map((moduleKey) => {
      const rights = permissions[moduleKey];
      if (!rights || permissionActions.some((key) => typeof rights[key] !== "boolean")) {
        throw new TypeError(`The ${moduleKey} permissions must be explicitly true or false.`);
      }
      if ((rights.can_create || rights.can_update || rights.can_delete) && !rights.can_read) {
        throw new TypeError(`Read permission is required before write access for ${moduleKey}.`);
      }
      if ((moduleKey === "reports" || moduleKey.startsWith("report_"))
        && (rights.can_create || rights.can_update || rights.can_delete)) {
        throw new TypeError("Reports access is read-only.");
      }
      return { module_key: moduleKey, ...rights };
    });
    const { error } = await client.rpc("set_erp_module_permissions_batch", {
      p_user_id: userId,
      p_permissions: rows
    });
    if (error) throw error;
  }

  function initializeView({
    root,
    client,
    role,
    currentUserId = "",
    isPrimarySuperAdmin = false,
    notify
  }) {
    if (!root || !["admin", "superadmin"].includes(role) || typeof notify !== "function") {
      throw new TypeError("An authorized Administrator view is required.");
    }
    const get = (selector) => {
      const element = root.querySelector(selector);
      if (!element) throw new Error(`Administrator view markup is missing ${selector}.`);
      return element;
    };
    const elements = {
      accountsTab: get("#admin-accounts-tab"),
      permissionsTab: get("#admin-permissions-tab"),
      accountsPanel: get("#admin-accounts-panel"),
      permissionsPanel: get("#admin-permissions-panel"),
      accountFeedback: get("#admin-feedback"),
      accountsBody: get("#admin-accounts-body"),
      accountCount: get("#admin-account-count"),
      accountAllFilter: get("#admin-account-filter-all"),
      accountPendingFilter: get("#admin-account-filter-pending"),
      accountAdd: get("#admin-account-add"),
      accountModal: get("#admin-account-modal"),
      accountModalClose: get("#admin-account-close"),
      accountModalCancel: get("#admin-account-cancel"),
      accountForm: get("#admin-account-form"),
      accountModalTitle: get("#admin-account-modal-title"),
      accountName: get("#admin-account-name-input"),
      accountEmail: get("#admin-account-email-input"),
      accountPasswordFields: get("#admin-account-password-fields"),
      accountPassword: get("#admin-account-password"),
      accountConfirmation: get("#admin-account-confirmation"),
      accountModalFeedback: get("#admin-account-modal-feedback"),
      accountSave: get("#admin-account-save"),
      search: get("#admin-search"),
      loadMore: get("#admin-load-more"),
      refresh: get("#admin-refresh"),
      permissionUser: get("#admin-permission-user"),
      permissionLoadMore: get("#admin-permission-load-accounts"),
      permissionGroups: get("#admin-permission-groups"),
      permissionSave: get("#admin-permission-save")
    };
    const state = {
      accounts: [],
      page: 0,
      hasMore: false,
      loaded: false,
      loading: false,
      search: "",
      accountFilter: "all",
      activeTab: "accounts",
      selectedPermissionUser: "",
      permissions: null,
      permissionsForUser: "",
      draftPermissions: null,
      accountRequestId: 0,
      permissionRequestId: 0,
      savingPermissions: false,
      savingAccount: false,
      editingAccountId: "",
      open: false
    };
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
    const setFeedback = (element, message, kind = "error") => {
      element.textContent = message;
      element.dataset.kind = kind;
      element.hidden = !message;
    };
    const roleLabel = (value) => ({
      superadmin: "Super Admin", admin: "Admin", user: "User"
    })[value] || "Unassigned";
    const statusLabel = (value) => ({
      active: "Active", pending: "Pending", blocked: "Blocked"
    })[value] || "Unassigned";
    const renderAccounts = () => {
      const roleOrder = { superadmin: 0, admin: 1, user: 2 };
      const needle = state.search.trim().toLocaleLowerCase();
      const accounts = state.accounts
        .filter((user) => (state.accountFilter !== "pending" || user.status === "pending")
          && `${user.name || ""} ${user.email} ${roleLabel(user.role)} ${statusLabel(user.status)}`
          .toLocaleLowerCase().includes(needle))
        .sort((left, right) => (roleOrder[left.role] ?? 3) - (roleOrder[right.role] ?? 3)
          || left.email.localeCompare(right.email));
      const actionsFor = (user) => {
        const isSelf = user.id === currentUserId;
        if (!canManageAccount(role, user.role, {
          isPrimarySuperAdmin,
          isSelf,
          targetIsPrimarySuperAdmin: user.isPrimarySuperAdmin === true
        })) {
          return user.role === "superadmin" ? "<span>Protected account</span>" : "—";
        }
        const actions = [];
        if (user.status === "pending") {
          if (role === "superadmin" && (user.role === "user" || user.role === "admin")) {
            actions.push(`<button class="admin-action" type="button" data-admin-approve="true" data-user-id="${escapeHtml(user.id)}">Approve</button>`);
          } else {
            actions.push("<span>Pending Super Admin approval</span>");
          }
        }
        if (user.role === "user" || (role === "superadmin" && user.role === "admin")) {
          actions.push(`<button class="admin-action" type="button" data-admin-edit="true" data-user-id="${escapeHtml(user.id)}">Edit</button>`);
        }
        if (role === "superadmin") {
          if (user.role === "superadmin") {
            if (isPrimarySuperAdmin && !user.isPrimarySuperAdmin) {
              actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Make Admin</button>`);
              actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Set as User</button>`);
              if (user.status === "active") {
                actions.push(`<button class="admin-action" type="button" data-admin-change="status" data-admin-value="blocked" data-user-id="${escapeHtml(user.id)}">Block</button>`);
              } else if (user.status === "blocked") {
                actions.push(`<button class="admin-action" type="button" data-admin-change="status" data-admin-value="active" data-user-id="${escapeHtml(user.id)}">Activate</button>`);
              }
            }
          } else if (user.role === "user" && user.status === "active") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Make Admin</button>`);
          } else if (user.role === "admin") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Set as User</button>`);
          } else if (!user.role && user.status === "active") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Assign User</button>`);
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Assign Admin</button>`);
          }
        }
        if (user.role !== "superadmin" && user.status !== "pending") {
          if (user.status !== "active") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="status" data-admin-value="active" data-user-id="${escapeHtml(user.id)}">Activate</button>`);
          }
          if (user.status !== "blocked") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="status" data-admin-value="blocked" data-user-id="${escapeHtml(user.id)}">Block</button>`);
          }
        }
        return actions.length ? actions.join("") : "—";
      };
      elements.accountsBody.innerHTML = accounts.length
        ? accounts.map((user) => {
            const createdAt = user.created_at ? Date.parse(user.created_at) : NaN;
            const created = Number.isFinite(createdAt)
              ? new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(createdAt)
              : "—";
            return `<tr>
              <td><span class="admin-account-name">${escapeHtml(user.name || "—")}</span><span class="admin-account-id">${escapeHtml(user.id)}</span></td>
              <td><span class="admin-account-email">${escapeHtml(user.email || "No email")}</span></td>
              <td><span class="role-badge role-${escapeHtml(user.role || "unassigned")}">${roleLabel(user.role)}</span></td>
              <td><span class="status ${escapeHtml(user.status || "unassigned")}">${statusLabel(user.status)}</span></td>
              <td>${escapeHtml(created)}</td>
              <td><div class="admin-actions">${actionsFor(user)}</div></td>
            </tr>`;
          }).join("")
        : `<tr><td class="admin-empty" colspan="6">${state.accountFilter === "pending"
          ? state.hasMore ? "No pending users in the loaded accounts. Load more to check later pages." : "No pending users are awaiting approval."
          : state.accounts.length ? "No accounts match your search." : state.loading ? "Loading accounts…" : "No accounts are available."}</td></tr>`;
      elements.accountCount.textContent = needle
        ? `${accounts.length} matching · ${state.accounts.length} loaded`
        : `${state.accounts.length} loaded${state.hasMore ? " · More available" : ""}`;
      const pendingCount = state.accounts.filter((user) => user.status === "pending").length;
      elements.accountAllFilter.setAttribute("aria-pressed", String(state.accountFilter === "all"));
      elements.accountPendingFilter.setAttribute("aria-pressed", String(state.accountFilter === "pending"));
      elements.accountPendingFilter.textContent = `Pending (${pendingCount})`;
      elements.loadMore.hidden = !state.hasMore;
      elements.loadMore.disabled = state.loading;
      elements.loadMore.textContent = state.loading ? "Loading…" : "Load more accounts";
      elements.accountAdd.disabled = state.loading || state.savingAccount;
    };
    const renderPermissions = () => {
      if (!state.selectedPermissionUser) {
        elements.permissionGroups.innerHTML = `<p class="admin-empty">Load an account from the Accounts tab to assign permissions.</p>`;
        elements.permissionSave.disabled = true;
        return;
      }
      if (!state.permissions || state.permissionsForUser !== state.selectedPermissionUser) {
        elements.permissionGroups.innerHTML = `<p class="admin-empty">Loading module permissions…</p>`;
        elements.permissionSave.disabled = true;
        return;
      }
      const selectedAccount = state.accounts.find((user) => user.id === state.selectedPermissionUser);
      const readOnlySuperAdmin = isReadOnlySuperAdminPermissions(selectedAccount, currentUserId);
      const groups = state.draftPermissions ?? state.permissions;
      elements.permissionGroups.innerHTML = permissionGroups.map((group) => {
        const groupRead = group.readKeys.every((key) => groups[key].can_read);
        const items = group.items.map((item) => {
          const permission = groups[item.key];
          const disabled = readOnlySuperAdmin
            || (item.action !== "can_read" && !permission.can_read)
            || (item.requiresRead != null && !groups[item.requiresRead].can_read);
          return `<label class="admin-rights-item">
            <input type="checkbox" data-permission-group-item data-resource-key="${item.key}" data-permission-action="${item.action}" ${permission[item.action] ? "checked" : ""} ${disabled ? "disabled" : ""}>
            <span>${item.label}</span>
          </label>`;
        }).join("");
        return `<section class="admin-rights-group" data-permission-group="${group.key}">
          <header class="admin-rights-group-header">
            <label class="admin-rights-group-title">
              <input type="checkbox" data-permission-group-read="${group.key}" ${groupRead ? "checked" : ""} ${readOnlySuperAdmin ? "disabled" : ""}>
              <span>${group.label}</span>
            </label>
            <div class="admin-rights-group-actions">
              <button class="admin-action" type="button" data-permission-group-action="all" data-permission-group-key="${group.key}" ${readOnlySuperAdmin ? "disabled" : ""}>All</button>
              <button class="admin-action" type="button" data-permission-group-action="none" data-permission-group-key="${group.key}" ${readOnlySuperAdmin ? "disabled" : ""}>None</button>
            </div>
          </header>
          <div class="admin-rights-items">${items}</div>
        </section>`;
      }).join("");
      elements.permissionSave.disabled = readOnlySuperAdmin || state.savingPermissions;
      elements.permissionSave.textContent = state.savingPermissions ? "Saving…" : "Save Rights";
    };
    const loadPermissions = async (userId) => {
      state.selectedPermissionUser = userId;
      state.permissions = null;
      state.permissionsForUser = "";
      state.draftPermissions = null;
      const requestId = ++state.permissionRequestId;
      renderPermissions();
      if (!userId) return;
      const selectedAccount = state.accounts.find((user) => user.id === userId);
      if (isReadOnlySuperAdminPermissions(selectedAccount, currentUserId)) {
        state.permissions = fullAccessPermissions();
        state.draftPermissions = fullAccessPermissions();
        state.permissionsForUser = userId;
        renderPermissions();
        return;
      }
      try {
        const result = await loadModulePermissions(client, userId);
        if (requestId !== state.permissionRequestId || !state.open) return;
        state.permissions = result;
        state.draftPermissions = Object.fromEntries(permissionKeys.map((key) => [key, { ...result[key] }]));
        state.permissionsForUser = userId;
        renderPermissions();
      } catch (error) {
        if (requestId !== state.permissionRequestId || !state.open) return;
        const message = error?.message || "Module permissions could not be loaded.";
        elements.permissionGroups.innerHTML = `<p class="admin-empty" role="alert">${escapeHtml(message)}</p>`;
        elements.permissionSave.disabled = true;
        notify(message);
        console.error("Could not load ERP module permissions.", error);
      }
    };
    const renderPermissionAccounts = () => {
      const available = state.accounts.filter((user) => user.role === "user"
        || user.role === "admin"
        || (user.id === currentUserId && user.role === "superadmin"));
      const selectedAvailable = available.some((user) => user.id === state.selectedPermissionUser);
      const selected = selectedAvailable ? state.selectedPermissionUser : available[0]?.id || "";
      elements.permissionUser.innerHTML = available.length
        ? available.map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.email)} · ${roleLabel(user.role)}${user.role === "superadmin" ? " (full access)" : ""}</option>`).join("")
        : `<option value="">No eligible accounts loaded</option>`;
      elements.permissionUser.disabled = !available.length || state.loading;
      elements.permissionLoadMore.hidden = !state.hasMore;
      elements.permissionLoadMore.disabled = state.loading;
      if (selected !== state.selectedPermissionUser) {
        void loadPermissions(selected);
      } else {
        elements.permissionUser.value = selected;
        renderPermissions();
      }
    };
    const loadAccounts = async (reset = false) => {
      if (state.loading || !state.open) return;
      const page = reset ? 1 : state.page + 1;
      const requestId = ++state.accountRequestId;
      state.loading = true;
      setFeedback(elements.accountFeedback, "");
      renderAccounts();
      try {
        const result = await listAccounts(client, page);
        if (requestId !== state.accountRequestId || !state.open) return;
        const updated = new Map((reset ? [] : state.accounts).map((user) => [user.id, user]));
        result.users.forEach((user) => updated.set(user.id, { ...updated.get(user.id), ...user }));
        state.accounts = [...updated.values()];
        state.page = result.page;
        state.hasMore = result.hasMore;
        state.loaded = true;
        renderAccounts();
        if (role === "superadmin") renderPermissionAccounts();
      } catch (error) {
        if (requestId !== state.accountRequestId || !state.open) return;
        setFeedback(elements.accountFeedback, error?.message || "Accounts could not be loaded.");
        console.error("Could not load administrative accounts.", error);
      } finally {
        if (requestId === state.accountRequestId) {
          state.loading = false;
          renderAccounts();
          if (role === "superadmin") renderPermissionAccounts();
        }
      }
    };
    const closeAccountModal = () => {
      if (state.savingAccount) return;
      elements.accountModal.hidden = true;
      state.editingAccountId = "";
      elements.accountAdd.focus?.();
    };
    const openAccountModal = (account = null) => {
      state.editingAccountId = account?.id ?? "";
      elements.accountModalTitle.textContent = account ? "Edit user" : "Add user";
      elements.accountName.value = account?.name ?? "";
      elements.accountEmail.value = account?.email ?? "";
      elements.accountPassword.value = "";
      elements.accountConfirmation.value = "";
      elements.accountPasswordFields.hidden = Boolean(account);
      elements.accountPassword.required = !account;
      elements.accountConfirmation.required = !account;
      setFeedback(elements.accountModalFeedback, "");
      elements.accountSave.disabled = false;
      elements.accountSave.textContent = account ? "Save changes" : "Create user";
      elements.accountModal.hidden = false;
      elements.accountName.focus?.();
    };
    const submitAccount = async (event) => {
      event.preventDefault();
      if (state.savingAccount) return;
      const details = {
        fullName: elements.accountName.value,
        email: elements.accountEmail.value
      };
      const editingAccountId = state.editingAccountId;
      state.savingAccount = true;
      elements.accountSave.disabled = true;
      elements.accountSave.textContent = editingAccountId ? "Saving…" : "Creating…";
      elements.accountAdd.disabled = true;
      setFeedback(elements.accountModalFeedback, "");
      try {
        if (editingAccountId) {
          const updated = await updateProfile(client, editingAccountId, details);
          state.accounts = state.accounts.map((account) => account.id === updated.id ? { ...account, ...updated } : account);
          elements.accountModal.hidden = true;
          state.editingAccountId = "";
          setFeedback(elements.accountFeedback, "User profile updated.", "success");
          renderAccounts();
          if (role === "superadmin") renderPermissionAccounts();
        } else {
          await createAccount(client, {
            ...details,
            password: elements.accountPassword.value,
            confirmation: elements.accountConfirmation.value
          });
          elements.accountModal.hidden = true;
          state.editingAccountId = "";
          await loadAccounts(true);
          setFeedback(elements.accountFeedback, "User created with pending access.", "success");
        }
        elements.accountAdd.focus?.();
      } catch (error) {
        setFeedback(elements.accountModalFeedback, error?.message || "The user could not be saved.");
      } finally {
        state.savingAccount = false;
        elements.accountSave.disabled = false;
        elements.accountAdd.disabled = state.loading;
        elements.accountSave.textContent = editingAccountId ? "Save changes" : "Create user";
      }
    };
    const selectTab = (name) => {
      state.activeTab = name === "permissions" && role === "superadmin" ? "permissions" : "accounts";
      const accountsSelected = state.activeTab === "accounts";
      elements.accountsTab.setAttribute("aria-selected", String(accountsSelected));
      elements.accountsTab.tabIndex = accountsSelected ? 0 : -1;
      elements.permissionsTab.setAttribute("aria-selected", String(!accountsSelected));
      elements.permissionsTab.tabIndex = accountsSelected ? -1 : 0;
      elements.accountsPanel.hidden = !accountsSelected;
      elements.permissionsPanel.hidden = accountsSelected;
      if (!accountsSelected) renderPermissionAccounts();
    };
    const updateAccount = async (button) => {
      const user = state.accounts.find((account) => account.id === button.dataset.userId);
      const key = button.dataset.adminChange;
      const value = button.dataset.adminValue;
      if (!user || !canManageAccount(role, user.role, {
        isPrimarySuperAdmin,
        isSelf: user.id === currentUserId,
        targetIsPrimarySuperAdmin: user.isPrimarySuperAdmin === true
      })) return;
      if (key === "role" && (role !== "superadmin" || !["admin", "user"].includes(value))) return;
      if (key === "status" && !["active", "blocked"].includes(value)) return;
      if (key === "status" && value === "active" && user.status === "pending") return;
      const label = key === "role" ? roleLabel(value) : statusLabel(value);
      const confirmation = key === "role" && value === "admin"
        ? `Assign the Admin role to ${user.name || user.email}?`
        : `Set ${user.email} to ${label}?`;
      if (!window.confirm(confirmation)) return;
      button.disabled = true;
      setFeedback(elements.accountFeedback, "");
      try {
        const updated = await updateAccount(client, user.id, { [key]: value });
        state.accounts = state.accounts.map((account) => account.id === updated.id ? { ...account, ...updated } : account);
        renderAccounts();
        if (role === "superadmin") renderPermissionAccounts();
        setFeedback(elements.accountFeedback, "Account updated.", "success");
      } catch (error) {
        setFeedback(elements.accountFeedback, error?.message || "The account could not be updated.");
        console.error("Could not update an administrative account.", error);
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
    const approveAccount = async (button) => {
      const user = state.accounts.find((account) => account.id === button.dataset.userId);
      if (role !== "superadmin" || !user || user.status !== "pending") return;
      if (!window.confirm(`Approve ${user.name || user.email}? Their current role will be preserved.`)) return;
      button.disabled = true;
      setFeedback(elements.accountFeedback, "");
      try {
        const updated = await approvePendingUser(client, user.id, user.role);
        state.accounts = state.accounts.map((account) => account.id === updated.id ? { ...account, ...updated } : account);
        renderAccounts();
        if (role === "superadmin") renderPermissionAccounts();
        setFeedback(elements.accountFeedback, `${updated.name || updated.email} was approved.`, "success");
      } catch (error) {
        setFeedback(elements.accountFeedback, error?.message || "The pending account could not be approved.");
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
    const updatePermissionGroup = (groupKey, action) => {
      const group = permissionGroups.find((entry) => entry.key === groupKey);
      if (!group || !state.draftPermissions) return;
      const affectedKeys = new Set([
        ...group.readKeys,
        ...group.items.map((item) => item.key),
        ...group.items.map((item) => item.requiresRead).filter(Boolean)
      ]);
      if (action === "none") {
        for (const key of affectedKeys) {
          for (const permissionAction of permissionActions) {
            state.draftPermissions[key][permissionAction] = false;
          }
        }
      } else {
        for (const key of group.readKeys) state.draftPermissions[key].can_read = true;
        if (action === "all") {
          for (const item of group.items) {
            state.draftPermissions[item.key][item.action] = true;
          }
        }
      }
      renderPermissions();
    };
    const savePermissions = async () => {
      const selectedAccount = state.accounts.find((user) => user.id === state.selectedPermissionUser);
      if (
        !state.selectedPermissionUser
        || !state.draftPermissions
        || state.savingPermissions
        || isReadOnlySuperAdminPermissions(selectedAccount, currentUserId)
      ) return;
      state.savingPermissions = true;
      elements.permissionSave.disabled = true;
      elements.permissionSave.textContent = "Saving…";
      try {
        await savePermissionBundle(client, state.selectedPermissionUser, state.draftPermissions);
        state.permissions = Object.fromEntries(permissionKeys.map((key) => [
          key,
          { ...state.draftPermissions[key] }
        ]));
        notify("Module rights saved.");
      } catch (error) {
        notify(error?.message || "Module rights could not be saved.");
        console.error("Could not save ERP module rights.", error);
      } finally {
        state.savingPermissions = false;
        renderPermissions();
      }
    };
    const tabs = get("#admin-tabs");
    tabs.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-admin-tab]");
      if (tab && !tab.hidden) selectTab(tab.dataset.adminTab);
    });
    tabs.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const available = [...tabs.querySelectorAll('[role="tab"]:not([hidden])')];
      const currentIndex = available.indexOf(document.activeElement);
      if (currentIndex < 0 || !available.length) return;
      event.preventDefault();
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? available.length - 1
          : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + available.length) % available.length;
      available[nextIndex].focus();
      available[nextIndex].click();
    });
    elements.refresh.addEventListener("click", () => void loadAccounts(true));
    elements.accountAllFilter.addEventListener("click", () => {
      state.accountFilter = "all";
      renderAccounts();
    });
    elements.accountPendingFilter.addEventListener("click", () => {
      state.accountFilter = "pending";
      renderAccounts();
    });
    elements.accountAdd.addEventListener("click", () => openAccountModal());
    elements.accountModalClose.addEventListener("click", closeAccountModal);
    elements.accountModalCancel.addEventListener("click", closeAccountModal);
    elements.accountForm.addEventListener("submit", (event) => void submitAccount(event));
    elements.accountModal.addEventListener("click", (event) => {
      if (event.target === elements.accountModal) closeAccountModal();
    });
    elements.accountModal.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAccountModal();
    });
    elements.loadMore.addEventListener("click", () => void loadAccounts(false));
    elements.search.addEventListener("input", () => {
      state.search = elements.search.value;
      renderAccounts();
    });
    elements.accountsBody.addEventListener("click", (event) => {
      const approveButton = event.target.closest("[data-admin-approve]");
      if (approveButton) {
        void approveAccount(approveButton);
        return;
      }
      const editButton = event.target.closest("[data-admin-edit]");
      if (editButton) {
        const account = state.accounts.find((entry) => entry.id === editButton.dataset.userId);
        if (account && canManageAccount(role, account.role, {
          isPrimarySuperAdmin,
          isSelf: account.id === currentUserId,
          targetIsPrimarySuperAdmin: account.isPrimarySuperAdmin === true
        })) openAccountModal(account);
        return;
      }
      const button = event.target.closest("[data-admin-change]");
      if (button) void updateAccount(button);
    });
    elements.permissionUser.addEventListener("change", () => void loadPermissions(elements.permissionUser.value));
    elements.permissionLoadMore.addEventListener("click", () => void loadAccounts(false));
    elements.permissionGroups.addEventListener("change", (event) => {
      const groupInput = event.target.closest("[data-permission-group-read]");
      if (groupInput) {
        updatePermissionGroup(groupInput.dataset.permissionGroupRead, groupInput.checked ? "read" : "none");
        return;
      }
      const input = event.target.closest("[data-permission-group-item]");
      if (!input || !state.draftPermissions) return;
      const key = input.dataset.resourceKey;
      const action = input.dataset.permissionAction;
      if (!permissionKeys.includes(key) || !permissionActions.includes(action)) return;
      state.draftPermissions[key][action] = input.checked;
      if (action === "can_read" && !input.checked) {
        state.draftPermissions[key].can_create = false;
        state.draftPermissions[key].can_update = false;
        state.draftPermissions[key].can_delete = false;
      }
      renderPermissions();
    });
    elements.permissionGroups.addEventListener("click", (event) => {
      const button = event.target.closest("[data-permission-group-action]");
      if (button) {
        updatePermissionGroup(button.dataset.permissionGroupKey, button.dataset.permissionGroupAction);
      }
    });
    elements.permissionSave.addEventListener("click", () => void savePermissions());
    elements.permissionsTab.hidden = role !== "superadmin";
    get("#admin-role-guidance").textContent = role === "superadmin"
      ? isPrimarySuperAdmin
        ? "Primary Super Admins can manage other Super Admin roles. Your own account is protected."
        : "Super Admins have full access. Other Super Admin accounts are private and protected."
      : "Admins can manage User accounts only. Role assignment and higher-level accounts are protected.";
    selectTab("accounts");

    return Object.freeze({
      close() {
        state.open = false;
        state.loading = false;
        state.accountRequestId += 1;
        state.permissionRequestId += 1;
      },
      open() {
        state.open = true;
        selectTab(state.activeTab);
        renderAccounts();
        if (!state.loaded) void loadAccounts(true);
      }
    });
  }

  let adminViewController = null;

  window.HopeDashboardAdmin = Object.freeze({
    canManageAccount,
    closeView: () => adminViewController?.close(),
    initializeView: (options) => { adminViewController = initializeView(options); },
    isReadOnlySuperAdminPermissions,
    fullAccessPermissions,
    listAccounts,
    loadModulePermissions,
    permissionGroups,
    permissionKeys,
    openView: () => adminViewController?.open(),
    savePermissionBundle,
    saveModulePermission,
    updateAccount,
    createAccount,
    updateProfile,
    approvePendingUser
  });
})();
