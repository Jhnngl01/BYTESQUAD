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

  function permissionGroupSelection(groupKey, permissions) {
    const group = permissionGroups.find((entry) => entry.key === groupKey);
    if (!group || !permissions) return "none";
    const moduleKeys = new Set([
      ...group.readKeys,
      ...group.items.map((item) => item.key),
      ...group.items.map((item) => item.requiresRead).filter(Boolean)
    ]);
    const values = [...moduleKeys].flatMap((moduleKey) => permissionActions
      .filter((action) => action === "can_read" || (moduleKey !== "reports" && !moduleKey.startsWith("report_")))
      .map((action) => permissions[moduleKey][action]));
    if (values.every(Boolean)) return "all";
    if (values.every((value) => !value)) return "none";
    return "partial";
  }

  function applyPermissionGroup(permissions, groupKey, action) {
    const group = permissionGroups.find((entry) => entry.key === groupKey);
    if (!group || !permissions || !["all", "none", "read"].includes(action)) return permissions;
    const moduleKeys = new Set([
      ...group.readKeys,
      ...group.items.map((item) => item.key),
      ...group.items.map((item) => item.requiresRead).filter(Boolean)
    ]);
    if (action === "none") {
      for (const moduleKey of moduleKeys) {
        for (const permissionAction of permissionActions) permissions[moduleKey][permissionAction] = false;
      }
      return permissions;
    }
    for (const moduleKey of group.readKeys) permissions[moduleKey].can_read = true;
    if (action === "all") {
      for (const item of group.items) permissions[item.key][item.action] = true;
    }
    return permissions;
  }

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function isAccount(account) {
    return account
      && typeof account.id === "string"
      && uuidPattern.test(account.id)
      && typeof account.email === "string"
      && (account.name == null || typeof account.name === "string")
      && (account.username == null || typeof account.username === "string")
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

  function canManageUserPermissions(callerRole, targetRole, { callerId, targetId } = {}) {
    if (callerId && targetId && callerId === targetId) return false;
    if (callerRole === "admin") return targetRole === "user";
    return callerRole === "superadmin" && (targetRole === "user" || targetRole === "admin");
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

  async function createUser(client, account) {
    if (!account || typeof account !== "object" || Array.isArray(account)) {
      throw new TypeError("Account details are required.");
    }
    const email = typeof account.email === "string" ? account.email.trim().toLowerCase() : "";
    const fullName = typeof account.fullName === "string" ? account.fullName.trim() : "";
    const username = typeof account.username === "string" ? account.username.trim() : "";
    const role = account.role === "admin" ? "admin" : "user";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TypeError("A valid email address is required.");
    if (!fullName || fullName.length > 100) throw new TypeError("Full name is required and must be 100 characters or fewer.");
    if (username.length > 50) throw new TypeError("Username must be 50 characters or fewer.");
    const data = await invokeManagementFunction(client, { action: "create-user", email, fullName, username, role });
    if (!isAccount(data.user)) throw new TypeError("The account-management response did not contain the created user.");
    return data.user;
  }

  async function updateUserProfile(client, userId, profile) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      throw new TypeError("Profile details are required.");
    }
    const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
    const fullName = typeof profile.fullName === "string" ? profile.fullName.trim() : "";
    const username = typeof profile.username === "string" ? profile.username.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TypeError("A valid email address is required.");
    if (!fullName || fullName.length > 100) throw new TypeError("Full name is required and must be 100 characters or fewer.");
    if (username.length > 50) throw new TypeError("Username must be 50 characters or fewer.");
    const data = await invokeManagementFunction(client, { action: "update-user-profile", userId, email, fullName, username });
    if (!isAccount(data.user)) throw new TypeError("The account-management response did not contain the updated user.");
    return data.user;
  }

  async function setUserAccess(client, userId, blocked) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    const data = await invokeManagementFunction(client, {
      action: blocked ? "block-user" : "unblock-user",
      userId
    });
    if (!isAccount(data.user)) throw new TypeError("The account-management response did not contain the updated user.");
    return data.user;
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

  async function loadModulePermissions(client, userId) {
    if (typeof userId !== "string" || !uuidPattern.test(userId)) {
      throw new TypeError("A valid account ID is required.");
    }
    const data = await invokeManagementFunction(client, { action: "get-permissions", userId });
    if (!data.permissions || typeof data.permissions !== "object" || Array.isArray(data.permissions)) {
      throw new TypeError("The module-permission response was invalid.");
    }

    const permissions = emptyPermissions();
    const responseKeys = Object.keys(data.permissions).sort();
    if (responseKeys.length !== permissionKeys.length
      || responseKeys.some((key, index) => key !== [...permissionKeys].sort()[index])) {
      throw new TypeError("The module-permission response did not contain the supported modules.");
    }
    for (const moduleKey of permissionKeys) {
      const rights = data.permissions[moduleKey];
      if (!rights || permissionActions.some((key) => typeof rights[key] !== "boolean")) {
        throw new TypeError("The module-permission response contained invalid values.");
      }
      permissions[moduleKey] = { ...rights };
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
    const currentPermissions = await loadModulePermissions(client, userId);
    currentPermissions[moduleKey] = { ...permissions };
    return savePermissionBundle(client, userId, currentPermissions);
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
    const data = await invokeManagementFunction(client, {
      action: "save-permissions",
      userId,
      permissions: rows
    });
    if (!Array.isArray(data.permissions) || data.permissions.length !== permissionKeys.length
      || !Number.isInteger(data.changes) || data.changes < 0) {
      throw new TypeError("The module-permission save response was invalid.");
    }
    const savedPermissions = emptyPermissions();
    const seenModules = new Set();
    for (const row of data.permissions) {
      if (!permissionKeys.includes(row.module_key)
        || seenModules.has(row.module_key)
        || permissionActions.some((key) => typeof row[key] !== "boolean")) {
        throw new TypeError("The module-permission save response contained invalid values.");
      }
      seenModules.add(row.module_key);
      savedPermissions[row.module_key] = Object.fromEntries(permissionActions.map((key) => [key, row[key]]));
    }
    return { permissions: savedPermissions, changes: data.changes };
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
      addUser: get("#admin-add-user"),
      userEditor: get("#admin-user-editor"),
      userEditorTitle: get("#admin-user-editor-title"),
      userEditorForm: get("#admin-user-editor-form"),
      userEditorFullName: get("#admin-user-full-name"),
      userEditorUsername: get("#admin-user-username"),
      userEditorEmail: get("#admin-user-email"),
      userEditorRole: get("#admin-user-role"),
      userEditorCancel: get("#admin-user-editor-cancel"),
      permissionsPanel: get("#admin-permissions-panel"),
      accountFeedback: get("#admin-feedback"),
      accountsBody: get("#admin-accounts-body"),
      accountCount: get("#admin-account-count"),
      search: get("#admin-search"),
      loadMore: get("#admin-load-more"),
      refresh: get("#admin-refresh"),
      permissionUser: get("#admin-permission-user"),
      permissionUserInfo: get("#admin-permission-user-info"),
      permissionLoadMore: get("#admin-permission-load-accounts"),
      permissionGroups: get("#admin-permission-groups"),
      permissionSave: get("#admin-permission-save"),
      permissionCancel: get("#admin-permission-cancel"),
      permissionClose: get("#admin-permission-close"),
      permissionFeedback: get("#admin-permission-feedback")
    };
    const state = {
      accounts: [],
      page: 0,
      hasMore: false,
      loaded: false,
      loading: false,
      search: "",
      activeTab: "accounts",
      selectedPermissionUser: "",
      permissions: null,
      permissionsForUser: "",
      draftPermissions: null,
      accountRequestId: 0,
      permissionRequestId: 0,
      savingPermissions: false,
      editingUserId: "",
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
        .filter((user) => `${user.name || ""} ${user.email} ${roleLabel(user.role)} ${statusLabel(user.status)}`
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
        if (role === "admin" || role === "superadmin") {
          actions.push(`<button class="admin-action" type="button" data-admin-edit="true" data-user-id="${escapeHtml(user.id)}">Edit</button>`);
        }
        if (canManageUserPermissions(role, user.role, { callerId: currentUserId, targetId: user.id })) {
          actions.push(`<button class="admin-action" type="button" data-admin-rights="true" data-user-id="${escapeHtml(user.id)}">Rights</button>`);
        }
        if (role === "superadmin") {
          if (user.role === "superadmin") {
            if (isPrimarySuperAdmin && !user.isPrimarySuperAdmin) {
              actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Make Admin</button>`);
              actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Set as User</button>`);
            }
          } else if (user.role === "user") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Make Admin</button>`);
          } else if (user.role === "admin") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Set as User</button>`);
          } else if (!user.role) {
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="user" data-user-id="${escapeHtml(user.id)}">Assign User</button>`);
            actions.push(`<button class="admin-action" type="button" data-admin-change="role" data-admin-value="admin" data-user-id="${escapeHtml(user.id)}">Assign Admin</button>`);
          }
        }
        if (user.role !== "superadmin") {
          if (user.status !== "active") {
            actions.push(`<button class="admin-action" type="button" data-admin-change="status" data-admin-value="active" data-user-id="${escapeHtml(user.id)}">${user.status === "pending" ? "Approve" : "Activate"}</button>`);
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
        : `<tr><td class="admin-empty" colspan="6">${state.accounts.length ? "No accounts match your search." : state.loading ? "Loading accounts…" : "No accounts are available."}</td></tr>`;
      elements.accountCount.textContent = needle
        ? `${accounts.length} matching · ${state.accounts.length} loaded`
        : `${state.accounts.length} loaded${state.hasMore ? " · More available" : ""}`;
      elements.loadMore.hidden = !state.hasMore;
      elements.loadMore.disabled = state.loading;
      elements.loadMore.textContent = state.loading ? "Loading…" : "Load more accounts";
    };
    const renderPermissions = () => {
      const selectedAccount = state.accounts.find((user) => user.id === state.selectedPermissionUser);
      elements.permissionUserInfo.textContent = selectedAccount
        ? `${selectedAccount.name || "Unnamed user"} · ${selectedAccount.email} · ${roleLabel(selectedAccount.role)}`
        : "";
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
      const readOnlySuperAdmin = isReadOnlySuperAdminPermissions(selectedAccount, currentUserId);
      const groups = state.draftPermissions ?? state.permissions;
      elements.permissionGroups.innerHTML = permissionGroups.map((group) => {
        const selectionState = permissionGroupSelection(group.key, groups);
        const allSelected = selectionState === "all";
        const noneSelected = selectionState === "none";
        const selectionLabel = allSelected ? "All actions enabled" : noneSelected ? "No actions enabled" : "Some actions enabled";
        const groupRead = group.readKeys.every((key) => groups[key].can_read);
        const items = group.items.map((item) => {
          const permission = groups[item.key];
          const disabled = readOnlySuperAdmin
            || state.savingPermissions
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
              <input type="checkbox" data-permission-group-read="${group.key}" ${groupRead ? "checked" : ""} ${readOnlySuperAdmin || state.savingPermissions ? "disabled" : ""}>
              <span>${group.label}</span>
            </label>
            <span class="admin-rights-state" data-permission-selection="${selectionState}">${selectionLabel}</span>
            <div class="admin-rights-group-actions">
              <button class="admin-action" type="button" data-permission-group-action="all" data-permission-group-key="${group.key}" aria-pressed="${allSelected}" ${readOnlySuperAdmin || state.savingPermissions ? "disabled" : ""}>All</button>
              <button class="admin-action" type="button" data-permission-group-action="none" data-permission-group-key="${group.key}" aria-pressed="${noneSelected}" ${readOnlySuperAdmin || state.savingPermissions ? "disabled" : ""}>None</button>
            </div>
          </header>
          <div class="admin-rights-items">${items}</div>
        </section>`;
      }).join("");
      elements.permissionSave.disabled = readOnlySuperAdmin || state.savingPermissions;
      elements.permissionSave.textContent = state.savingPermissions ? "Saving…" : "Save Rights";
      elements.permissionCancel.disabled = state.savingPermissions;
    };
    const loadPermissions = async (userId) => {
      state.selectedPermissionUser = userId;
      state.permissions = null;
      state.permissionsForUser = "";
      state.draftPermissions = null;
      const requestId = ++state.permissionRequestId;
      setFeedback(elements.permissionFeedback, "");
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
        setFeedback(elements.permissionFeedback, message);
        notify(message);
        console.error("Could not load ERP module permissions.", error);
      }
    };
    const renderPermissionAccounts = () => {
      const available = state.accounts.filter((user) => canManageUserPermissions(role, user.role, {
        callerId: currentUserId,
        targetId: user.id
      }) || isReadOnlySuperAdminPermissions(user, currentUserId));
      const selectedAvailable = available.some((user) => user.id === state.selectedPermissionUser);
      const selected = selectedAvailable ? state.selectedPermissionUser : available[0]?.id || "";
      elements.permissionUser.innerHTML = available.length
        ? available.map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.email)} · ${roleLabel(user.role)}${user.role === "superadmin" ? " (full access)" : ""}</option>`).join("")
        : `<option value="">No eligible accounts loaded</option>`;
      elements.permissionUser.disabled = !available.length || state.loading || state.savingPermissions;
      elements.permissionLoadMore.hidden = !state.hasMore;
      elements.permissionLoadMore.disabled = state.loading || state.savingPermissions;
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
        renderPermissionAccounts();
      } catch (error) {
        if (requestId !== state.accountRequestId || !state.open) return;
        setFeedback(elements.accountFeedback, error?.message || "Accounts could not be loaded.");
        console.error("Could not load administrative accounts.", error);
      } finally {
        if (requestId === state.accountRequestId) {
          state.loading = false;
          renderAccounts();
          renderPermissionAccounts();
        }
      }
    };
    const selectTab = (name) => {
      state.activeTab = name === "permissions" ? "permissions" : "accounts";
      const accountsSelected = state.activeTab === "accounts";
      elements.accountsTab.setAttribute("aria-selected", String(accountsSelected));
      elements.accountsTab.tabIndex = accountsSelected ? 0 : -1;
      elements.permissionsTab.setAttribute("aria-selected", String(!accountsSelected));
      elements.permissionsTab.tabIndex = accountsSelected ? -1 : 0;
      elements.accountsPanel.hidden = !accountsSelected;
      elements.permissionsPanel.hidden = accountsSelected;
      if (!accountsSelected) {
        renderPermissionAccounts();
        elements.permissionClose.focus?.();
      }
    };
    const hasUnsavedPermissionChanges = () => state.permissions && state.draftPermissions
      && JSON.stringify(state.permissions) !== JSON.stringify(state.draftPermissions);
    const openRightsFor = (userId) => {
      const account = state.accounts.find((user) => user.id === userId);
      if (!account || !canManageUserPermissions(role, account.role, {
        callerId: currentUserId,
        targetId: account.id
      })) return;
      if (userId !== state.selectedPermissionUser && hasUnsavedPermissionChanges()
        && !window.confirm("Discard unsaved rights for the current user?")) return;
      const changedTarget = userId !== state.selectedPermissionUser;
      if (changedTarget) {
        state.selectedPermissionUser = userId;
        state.permissions = null;
        state.permissionsForUser = "";
        state.draftPermissions = null;
      }
      selectTab("permissions");
      if (changedTarget) void loadPermissions(userId);
    };
    const closeUserEditor = () => {
      state.editingUserId = "";
      elements.userEditor.hidden = true;
      elements.userEditorForm.reset();
      elements.accountsTab.focus?.();
    };
    const openUserEditor = (account = null) => {
      state.editingUserId = account?.id ?? "";
      elements.userEditorTitle.textContent = account ? "Edit User" : "Add User";
      elements.userEditorFullName.value = account?.name ?? "";
      elements.userEditorUsername.value = account?.username ?? "";
      elements.userEditorEmail.value = account?.email ?? "";
      elements.userEditorRole.value = account?.role === "admin" ? "admin" : "user";
      elements.userEditorRole.disabled = Boolean(account) || role === "admin";
      elements.userEditor.hidden = false;
      elements.userEditorFullName.focus?.();
    };
    const closeRightsDialog = () => {
      if (state.savingPermissions) return;
      if (hasUnsavedPermissionChanges() && !window.confirm("Discard unsaved permission changes?")) return;
      if (state.permissions) {
        state.draftPermissions = Object.fromEntries(permissionKeys.map((key) => [key, { ...state.permissions[key] }]));
      }
      setFeedback(elements.permissionFeedback, "");
      selectTab("accounts");
      elements.accountsTab.focus?.();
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
      const label = key === "role" ? roleLabel(value) : statusLabel(value);
      if (!window.confirm(`Set ${user.email} to ${label}?`)) return;
      button.disabled = true;
      setFeedback(elements.accountFeedback, "");
      try {
        const updated = await updateAccount(client, user.id, { [key]: value });
        state.accounts = state.accounts.map((account) => account.id === updated.id ? { ...account, ...updated } : account);
        renderAccounts();
        renderPermissionAccounts();
        setFeedback(elements.accountFeedback, "Account updated.", "success");
      } catch (error) {
        setFeedback(elements.accountFeedback, error?.message || "The account could not be updated.");
        console.error("Could not update an administrative account.", error);
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
    const updatePermissionGroup = (groupKey, action) => {
      if (!state.draftPermissions) return;
      applyPermissionGroup(state.draftPermissions, groupKey, action);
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
      elements.permissionCancel.disabled = true;
      elements.permissionSave.textContent = "Saving…";
      setFeedback(elements.permissionFeedback, "");
      try {
        const result = await savePermissionBundle(client, state.selectedPermissionUser, state.draftPermissions);
        state.permissions = Object.fromEntries(permissionKeys.map((key) => [key, { ...result.permissions[key] }]));
        state.draftPermissions = Object.fromEntries(permissionKeys.map((key) => [key, { ...result.permissions[key] }]));
        state.permissionsForUser = state.selectedPermissionUser;
        renderPermissions();
        setFeedback(elements.permissionFeedback, result.changes === 0
          ? "No permission changes were needed."
          : `${result.changes} permission change${result.changes === 1 ? "" : "s"} saved.`, "success");
        notify(result.changes === 0 ? "No permission changes were needed." : "Module rights saved.");
        selectTab("accounts");
      } catch (error) {
        setFeedback(elements.permissionFeedback, error?.message || "Module rights could not be saved.");
        notify(error?.message || "Module rights could not be saved.");
        console.error("Could not save ERP module rights.", error);
      } finally {
        state.savingPermissions = false;
        elements.permissionCancel.disabled = false;
        renderPermissions();
      }
    };
    const tabs = get("#admin-tabs");
    tabs.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-admin-tab]");
      if (!tab || tab.hidden) return;
      if (tab.dataset.adminTab === "accounts" && state.activeTab === "permissions") {
        closeRightsDialog();
        return;
      }
      selectTab(tab.dataset.adminTab);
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
    elements.addUser.addEventListener("click", () => openUserEditor());
    elements.userEditorCancel.addEventListener("click", closeUserEditor);
    get("#admin-user-editor-close").addEventListener("click", closeUserEditor);
    elements.userEditor.addEventListener("click", (event) => {
      if (event.target === elements.userEditor) closeUserEditor();
    });
    elements.userEditorForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!elements.userEditorForm.reportValidity()) return;
      const profile = {
        fullName: elements.userEditorFullName.value,
        username: elements.userEditorUsername.value,
        email: elements.userEditorEmail.value
      };
      const saveButton = get("#admin-user-editor-save");
      saveButton.disabled = true;
      setFeedback(elements.accountFeedback, "");
      const wasEditing = Boolean(state.editingUserId);
      try {
        if (wasEditing) {
          const updated = await updateUserProfile(client, state.editingUserId, profile);
          state.accounts = state.accounts.map((account) => account.id === updated.id ? { ...account, ...updated } : account);
          setFeedback(elements.accountFeedback, "User profile updated.", "success");
        } else {
          const created = await createUser(client, {
            ...profile,
            role: role === "superadmin" ? elements.userEditorRole.value : "user"
          });
          state.accounts = [created, ...state.accounts];
          setFeedback(elements.accountFeedback, "User invitation created.", "success");
        }
        closeUserEditor();
        renderAccounts();
        renderPermissionAccounts();
        notify(wasEditing ? "User profile updated." : "User invitation created.");
      } catch (error) {
        setFeedback(elements.accountFeedback, error?.message || "The account could not be saved.");
        notify(error?.message || "The account could not be saved.");
        console.error("Could not save an administrative account.", error);
      } finally {
        saveButton.disabled = false;
      }
    });
    elements.refresh.addEventListener("click", () => void loadAccounts(true));
    elements.loadMore.addEventListener("click", () => void loadAccounts(false));
    elements.search.addEventListener("input", () => {
      state.search = elements.search.value;
      renderAccounts();
    });
    elements.accountsBody.addEventListener("click", (event) => {
      const editButton = event.target.closest("[data-admin-edit]");
      if (editButton) {
        const account = state.accounts.find((entry) => entry.id === editButton.dataset.userId);
        if (account) openUserEditor(account);
        return;
      }
      const rightsButton = event.target.closest("[data-admin-rights]");
      if (rightsButton) {
        openRightsFor(rightsButton.dataset.userId);
        return;
      }
      const button = event.target.closest("[data-admin-change]");
      if (button) void updateAccount(button);
    });
    elements.permissionUser.addEventListener("change", () => {
      const nextUserId = elements.permissionUser.value;
      if (nextUserId !== state.selectedPermissionUser && hasUnsavedPermissionChanges()
        && !window.confirm("Discard unsaved rights for the current user?")) {
        elements.permissionUser.value = state.selectedPermissionUser;
        return;
      }
      void loadPermissions(nextUserId);
    });
    elements.permissionLoadMore.addEventListener("click", () => void loadAccounts(false));
    elements.permissionCancel.addEventListener("click", closeRightsDialog);
    elements.permissionClose.addEventListener("click", closeRightsDialog);
    elements.permissionsPanel.addEventListener("click", (event) => {
      if (event.target === elements.permissionsPanel) closeRightsDialog();
    });
    elements.permissionsPanel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeRightsDialog();
    });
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
    elements.permissionsTab.hidden = false;
    get("#admin-role-guidance").textContent = role === "superadmin"
      ? isPrimarySuperAdmin
        ? "Primary Super Admins can manage accounts and module rights. Your own account and other Super Admin rights are protected."
        : "Super Admins can manage User and Admin accounts and their module rights. Super Admin rights are protected."
      : "Admins can manage User accounts and their module rights only. Role assignment and higher-level accounts are protected.";
    selectTab("accounts");

    return Object.freeze({
      close() {
        state.open = false;
        state.loading = false;
        state.activeTab = "accounts";
        elements.permissionsPanel.hidden = true;
        elements.accountsPanel.hidden = false;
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
    canManageUserPermissions,
    createUser,
    closeView: () => adminViewController?.close(),
    initializeView: (options) => { adminViewController = initializeView(options); },
    isReadOnlySuperAdminPermissions,
    fullAccessPermissions,
    listAccounts,
    loadModulePermissions,
    applyPermissionGroup,
    permissionGroupSelection,
    permissionGroups,
    permissionKeys,
    openView: () => adminViewController?.open(),
    savePermissionBundle,
    saveModulePermission,
    setUserAccess,
    updateAccount,
    updateUserProfile
  });
})();
