(() => {
  const roles = new Set(["superadmin", "admin", "user"]);
  const statuses = new Set(["active", "pending", "blocked"]);
  const requestTimeoutMs = 8000;
  let currentAccessRequest = null;

  function withTimeout(promise, operation) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = window.setTimeout(() => {
          const error = new Error(`${operation} timed out.`);
          error.name = "TimeoutError";
          reject(error);
        }, requestTimeoutMs);
      })
    ]).finally(() => window.clearTimeout(timer));
  }

  function signedOut(reason = "signed-out") {
    return { allowed: false, reason, user: null, role: null, status: null, isPrimarySuperAdmin: false };
  }

  function getAuthRedirectError(locationUrl) {
    const url = new URL(locationUrl);
    const hashParams = new URLSearchParams(url.hash.slice(1));
    const code = url.searchParams.get("error_code")
      ?? hashParams.get("error_code")
      ?? url.searchParams.get("error")
      ?? hashParams.get("error");
    return code ? { code } : null;
  }

  function isInvalidSessionError(error) {
    return error?.name === "AuthSessionMissingError"
      || error?.status === 401
      || ["session_not_found", "refresh_token_not_found", "invalid_jwt"].includes(error?.code);
  }

  function getAuthorization(user) {
    const metadata = user?.app_metadata;
    const role = metadata?.role;
    const status = metadata?.status;

    if (status === "pending" || status === "blocked") {
      return { allowed: false, reason: status, role: null, status, isPrimarySuperAdmin: false };
    }

    if (status !== "active" || !statuses.has(status) || !roles.has(role)) {
      return {
        allowed: false,
        reason: "unconfigured",
        role: null,
        status: status ?? null,
        isPrimarySuperAdmin: false
      };
    }

    return {
      allowed: true,
      reason: null,
      role,
      status,
      isPrimarySuperAdmin: role === "superadmin" && metadata.hope_erp_owner === true
    };
  }

  function getDisplayName(user) {
    const metadata = user?.user_metadata ?? {};
    const nonEmptyString = (value) => typeof value === "string" ? value.trim() : "";
    const fullName = nonEmptyString(metadata.full_name);
    if (fullName) return fullName;

    const firstAndLastName = [
      nonEmptyString(metadata.first_name),
      nonEmptyString(metadata.last_name)
    ].filter(Boolean).join(" ");
    if (firstAndLastName) return firstAndLastName;

    const name = nonEmptyString(metadata.name);
    if (name) return name;

    return nonEmptyString(user?.email) || "Account";
  }

  function getDisplayNameInitials(user) {
    const metadata = user?.user_metadata ?? {};
    const firstName = typeof metadata.first_name === "string" ? metadata.first_name.trim() : "";
    const lastName = typeof metadata.last_name === "string" ? metadata.last_name.trim() : "";
    const firstNameParts = firstName.split(/\s+/).filter(Boolean);
    const lastNameFirst = lastName.split(/\s+/).filter(Boolean)[0] ?? "";
    let initials = "";

    if (firstNameParts.length > 1) {
      initials = `${firstNameParts[0].charAt(0)}${firstNameParts[1].charAt(0)}`;
    } else if (firstNameParts.length === 1 && lastNameFirst) {
      initials = `${firstNameParts[0].charAt(0)}${lastNameFirst.charAt(0)}`;
    } else {
      const words = getDisplayName(user).split(/\s+/).filter(Boolean);
      if (words.length) {
        initials = `${words[0].charAt(0)}${words.length > 1 ? words[words.length - 1].charAt(0) : ""}`;
      }
    }

    return initials.toUpperCase() || "U";
  }

  async function resolveCurrentAccess() {
    const auth = window.hopeSupabase?.auth;
    if (!auth) throw new Error("Supabase authentication is unavailable.");

    let sessionResult;
    try {
      sessionResult = await withTimeout(auth.getSession(), "Session loading");
    } catch (error) {
      if (isInvalidSessionError(error)) return signedOut("expired");
      throw error;
    }
    if (sessionResult.error) {
      if (isInvalidSessionError(sessionResult.error)) return signedOut("expired");
      throw sessionResult.error;
    }

    const session = sessionResult.data?.session;
    if (!session?.access_token) return signedOut();

    let userResult;
    try {
      userResult = await withTimeout(auth.getUser(session.access_token), "Session verification");
    } catch (error) {
      if (isInvalidSessionError(error)) return signedOut("expired");
      throw error;
    }
    if (userResult.error) {
      if (isInvalidSessionError(userResult.error)) return signedOut("expired");
      throw userResult.error;
    }

    if (!userResult.data?.user) return signedOut("expired");

    const user = userResult.data.user;
    return { ...getAuthorization(user), user };
  }

  function getCurrentAccess() {
    if (!currentAccessRequest) {
      currentAccessRequest = resolveCurrentAccess().finally(() => {
        currentAccessRequest = null;
      });
    }
    return currentAccessRequest;
  }

  async function signOutLocal() {
    const auth = window.hopeSupabase?.auth;
    if (!auth) return;
    const { error } = await withTimeout(auth.signOut({ scope: "local" }), "Sign-out");
    if (error) throw error;
  }

  function roleLabel(role) {
    return { superadmin: "Super Admin", admin: "Admin", user: "User" }[role] ?? "Unassigned";
  }

  window.HopeAuth = Object.freeze({
    getAuthorization,
    getAuthRedirectError,
    getCurrentAccess,
    getDisplayName,
    getDisplayNameInitials,
    roleLabel,
    signOutLocal,
    withTimeout
  });
})();
