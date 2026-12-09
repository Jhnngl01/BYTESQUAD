export const modulePermissionKeys = Object.freeze([
  "customers", "products", "pricing", "employees", "jobs", "departments", "jobhistory", "sales", "payments", "salesdetail",
  "reports", "report_top_customers", "report_product_master", "report_top_products", "report_active_employees",
  "report_all_employees", "report_employee_job_history", "report_top_sales", "report_payments", "report_sources"
]);

const permissionFields = Object.freeze(["can_read", "can_create", "can_update", "can_delete"]);

export function permissionBundleError(value) {
  if (!Array.isArray(value) || value.length !== modulePermissionKeys.length) {
    return "Provide permissions for every supported module.";
  }
  const seen = new Set();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return "Each module permission must be an object.";
    }
    const permission = entry;
    const moduleKey = permission.module_key;
    if (typeof moduleKey !== "string" || !modulePermissionKeys.includes(moduleKey) || seen.has(moduleKey)) {
      return "A module permission key is invalid or duplicated.";
    }
    if (Object.keys(permission).some((key) => key !== "module_key" && !permissionFields.includes(key))) {
      return "The request contains unsupported permission fields.";
    }
    if (permissionFields.some((field) => typeof permission[field] !== "boolean")) {
      return `All actions for ${moduleKey} must be explicitly true or false.`;
    }
    if ((permission.can_create || permission.can_update || permission.can_delete) && !permission.can_read) {
      return `Read permission is required before write access for ${moduleKey}.`;
    }
    if ((moduleKey === "reports" || moduleKey.startsWith("report_"))
      && (permission.can_create || permission.can_update || permission.can_delete)) {
      return "Reports access is read-only.";
    }
    seen.add(moduleKey);
  }
  return seen.size === modulePermissionKeys.length ? null : "Provide permissions for every supported module.";
}

export function canViewAccount(callerRole, targetRole, {
  callerId,
  targetId,
  isPrimarySuperAdmin = false
} = {}) {
  if (callerRole === "admin") return targetRole === "user";
  if (callerRole !== "superadmin") return false;
  if (targetRole !== "superadmin") return true;
  return isPrimarySuperAdmin || (typeof callerId === "string" && callerId === targetId);
}

export function authorizeAccountChange(callerRole, targetRole, changes, {
  callerId,
  targetId,
  isPrimarySuperAdmin = false,
  targetIsPrimarySuperAdmin = false
} = {}) {
  if (callerRole !== "admin" && callerRole !== "superadmin") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot change your own account." };
  }
  if (targetIsPrimarySuperAdmin) {
    return { allowed: false, reason: "The Primary Super Admin account is protected." };
  }
  if (targetRole === "superadmin") {
    if (
      !isPrimarySuperAdmin
      || !changes.role
      || !["admin", "user"].includes(changes.roleValue)
      || changes.status
    ) {
      return { allowed: false, reason: "Only the Primary Super Admin may change another Super Admin's role." };
    }
  }
  if (callerRole === "admin" && targetRole !== "user") {
    return { allowed: false, reason: "Admins may manage ordinary User accounts only." };
  }
  if (changes.role && callerRole !== "superadmin") {
    return { allowed: false, reason: "Only a Super Admin may assign Admin or User roles." };
  }
  if (!changes.role && !changes.status) {
    return { allowed: false, reason: "At least one account field must be provided." };
  }
  return { allowed: true, reason: null };
}

export function authorizeAccountCreation(callerRole, requestedRole, {
  callerId,
  targetRole
} = {}) {
  if (callerRole !== "admin" && callerRole !== "superadmin") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (requestedRole !== "user") {
    if (callerRole !== "superadmin") {
      return { allowed: false, reason: "Admins may create regular User accounts only." };
    }
    if (requestedRole !== "admin") {
      return { allowed: false, reason: "Super Admin accounts cannot be created from User Management." };
    }
  }
  if (targetRole === "superadmin") {
    return { allowed: false, reason: "Super Admin accounts cannot be created or replaced through this operation." };
  }
  return { allowed: true, reason: null };
}

export function authorizeAccountProfileUpdate(callerRole, targetRole, {
  callerId,
  targetId
} = {}) {
  if (callerRole !== "admin" && callerRole !== "superadmin") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot edit your own profile through this account-management operation." };
  }
  if (callerRole === "admin" && targetRole !== "user") {
    return { allowed: false, reason: "Admins may edit regular User accounts only." };
  }
  if (callerRole === "superadmin" && targetRole === "superadmin") {
    return { allowed: false, reason: "Super Admin accounts are protected from this operation." };
  }
  return { allowed: true, reason: null };
}

export function authorizePermissionManagement(callerRole, targetRole, {
  callerId,
  targetId
} = {}) {
  if (callerRole !== "admin" && callerRole !== "superadmin") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot manage your own module rights." };
  }
  if (callerRole === "admin" && targetRole !== "user") {
    return { allowed: false, reason: "Admins may manage User module rights only." };
  }
  if (callerRole === "superadmin" && targetRole !== "user" && targetRole !== "admin") {
    return { allowed: false, reason: "Super Admins may manage User and Admin module rights only." };
  }
  return { allowed: true, reason: null };
}
