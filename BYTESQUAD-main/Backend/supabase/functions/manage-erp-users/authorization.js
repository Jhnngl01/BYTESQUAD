const accountRoles = new Set(["superadmin", "admin", "user"]);
const accountStatuses = new Set(["active", "pending", "blocked"]);

export function getAccountMetadata(user) {
  const appMetadata = user?.app_metadata ?? {};
  const isRequesting = user?.user_metadata?.access_request_status === "requesting";
  return {
    role: accountRoles.has(appMetadata.role) ? appMetadata.role : isRequesting ? "user" : null,
    status: accountStatuses.has(appMetadata.status) ? appMetadata.status : isRequesting ? "pending" : null,
    isRequesting
  };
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

export function authorizeAccountDeletion(callerRole, targetRole, targetStatus, {
  callerId,
  targetId,
  isPrimarySuperAdmin = false,
  targetIsPrimarySuperAdmin = false
} = {}) {
  if (callerRole !== "superadmin" || !isPrimarySuperAdmin) {
    return { allowed: false, reason: "Only the Primary Super Admin may delete accounts." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot delete your own account." };
  }
  if (targetRole === "superadmin" || targetIsPrimarySuperAdmin) {
    return { allowed: false, reason: "Super Admin accounts are protected from deletion." };
  }
  if (targetStatus !== "blocked") {
    return { allowed: false, reason: "Only blocked accounts may be deleted." };
  }
  return { allowed: true, reason: null };
}

export function authorizeStorefrontCustomerLink(callerRole, targetRole, {
  callerId,
  targetId,
  callerStatus,
  targetStatus,
  targetEmailVerified = false,
  hasCustomerRead = false
} = {}) {
  if (!["admin", "superadmin"].includes(callerRole) || callerStatus !== "active") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot link your own account." };
  }
  if (targetRole !== "user" || targetStatus !== "active" || !targetEmailVerified) {
    return { allowed: false, reason: "Only active, verified User accounts can be linked." };
  }
  if (callerRole === "admin" && !hasCustomerRead) {
    return { allowed: false, reason: "Customers read access is required to link an ERP customer." };
  }
  return { allowed: true, reason: null };
}
