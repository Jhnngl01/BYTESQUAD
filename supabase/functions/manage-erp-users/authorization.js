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
  if (changes.status && changes.currentStatus === "pending" && changes.statusValue === "active") {
    return { allowed: false, reason: "Pending accounts can only be approved by a Super Admin." };
  }
  if (targetIsPrimarySuperAdmin) {
    return { allowed: false, reason: "The Primary Super Admin account is protected." };
  }
  if (targetRole === "superadmin") {
    if (
      !isPrimarySuperAdmin
      || (!changes.role && !changes.status)
      || (changes.role && !["admin", "user"].includes(changes.roleValue))
      || (changes.role && changes.status)
    ) {
      return { allowed: false, reason: "Only the Primary Super Admin may change another Super Admin's role or status." };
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

export function authorizePendingApproval(callerRole, targetStatus) {
  if (callerRole !== "superadmin") {
    return { allowed: false, reason: "Only a Super Admin may approve pending accounts." };
  }
  if (targetStatus !== "pending") {
    return { allowed: false, reason: "Only pending accounts can be approved." };
  }
  return { allowed: true, reason: null };
}

export function authorizeProfileChange(callerRole, targetRole, {
  callerId,
  targetId,
  targetIsPrimarySuperAdmin = false
} = {}) {
  if (callerRole !== "admin" && callerRole !== "superadmin") {
    return { allowed: false, reason: "Active Admin or Super Admin access is required." };
  }
  if (callerId && targetId && callerId === targetId) {
    return { allowed: false, reason: "You cannot change your own account." };
  }
  if (targetIsPrimarySuperAdmin || targetRole === "superadmin") {
    return { allowed: false, reason: "Super Admin account profiles are protected." };
  }
  if (callerRole === "admin" && targetRole !== "user") {
    return { allowed: false, reason: "Admins may edit User profiles only." };
  }
  if (callerRole === "superadmin" && targetRole !== "user" && targetRole !== "admin") {
    return { allowed: false, reason: "Only User and Admin profiles may be edited." };
  }
  return { allowed: true, reason: null };
}
