import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  authorizeAccountChange,
  authorizeAccountCreation,
  authorizeAccountProfileUpdate,
  authorizePermissionManagement,
  canViewAccount,
  modulePermissionKeys,
  permissionBundleError
} from "./authorization.js";
import { getProfileName } from "./profile.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

const response = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

type AccountRole = "superadmin" | "admin" | "user";
type AccountStatus = "active" | "pending" | "blocked";
type ModulePermission = {
  module_key: string;
  can_read: boolean;
  can_create: boolean;
  can_update: boolean;
  can_delete: boolean;
};

const permissionFields = ["can_read", "can_create", "can_update", "can_delete"] as const;

function isRole(value: unknown): value is AccountRole {
  return value === "superadmin" || value === "admin" || value === "user";
}

function isStatus(value: unknown): value is AccountStatus {
  return value === "active" || value === "pending" || value === "blocked";
}

function isPrimarySuperAdmin(user: { app_metadata?: Record<string, unknown> }): boolean {
  return user.app_metadata?.role === "superadmin"
    && user.app_metadata?.status === "active"
    && user.app_metadata?.hope_erp_owner === true;
}

async function usernameExists(username: string, excludeUserId = ""): Promise<boolean> {
  if (!username) return false;
  const normalized = username.trim().toLocaleLowerCase();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await adminClient!.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    if (data.users.some((user) =>
      user.id !== excludeUserId
      && typeof user.user_metadata?.username === "string"
      && user.user_metadata.username.trim().toLocaleLowerCase() === normalized
    )) return true;
    if (data.users.length < 100) break;
  }
  return false;
}

const adminClient = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })
  : null;

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return response(405, { error: "Method not allowed." });
  }
  if (!adminClient) {
    console.error("User management function is missing required Supabase secrets.");
    return response(503, { error: "User management is not configured on the server." });
  }

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return response(401, { error: "Authentication is required." });
  }

  const { data: callerResult, error: callerError } = await adminClient.auth.getUser(token);
  if (callerError || !callerResult.user) {
    return response(401, { error: "The authenticated session could not be verified." });
  }

  const caller = callerResult.user;
  const callerRole = caller.app_metadata?.role;
  if (
    caller.app_metadata?.status !== "active"
    || !isRole(callerRole)
    || (callerRole !== "admin" && callerRole !== "superadmin")
  ) {
    return response(403, { error: "Active Admin or Super Admin access is required." });
  }
  const callerIsPrimarySuperAdmin = isPrimarySuperAdmin(caller);

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return response(400, { error: "A valid JSON request body is required." });
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return response(400, { error: "A valid JSON object is required." });
  }
  const body = parsedBody as Record<string, unknown>;

  if (body.action === "get-permissions" || body.action === "save-permissions") {
    const isSave = body.action === "save-permissions";
    const allowedFields = isSave
      ? new Set(["action", "userId", "permissions"])
      : new Set(["action", "userId"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const targetId = typeof body.userId === "string" ? body.userId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
      return response(400, { error: "A valid account ID is required." });
    }
    const { data: targetResult, error: targetError } = await adminClient.auth.admin.getUserById(targetId);
    if (targetError || !targetResult.user) {
      return response(404, { error: "The requested account was not found." });
    }
    const target = targetResult.user;
    const authorization = authorizePermissionManagement(callerRole, target.app_metadata?.role, {
      callerId: caller.id,
      targetId: target.id
    });
    if (!authorization.allowed) {
      return response(403, { error: authorization.reason });
    }

    if (!isSave) {
      const { data: rows, error: readError } = await adminClient
        .from("erp_module_permissions")
        .select("module_key,can_read,can_create,can_update,can_delete")
        .eq("user_id", targetId);
      if (readError) {
        console.error("Could not load module permissions.", readError);
        return response(502, { error: "Could not load this user's module rights." });
      }
      const permissions = Object.fromEntries(modulePermissionKeys.map((key) => [key, {
        can_read: false,
        can_create: false,
        can_update: false,
        can_delete: false
      }])) as Record<string, Omit<ModulePermission, "module_key">>;
      for (const row of rows ?? []) {
        if (!modulePermissionKeys.includes(row.module_key)
          || permissionFields.some((field) => typeof row[field] !== "boolean")) {
          console.error("The module-permission table returned unsupported values.");
          return response(502, { error: "The stored module rights are invalid." });
        }
        permissions[row.module_key] = {
          can_read: row.can_read,
          can_create: row.can_create,
          can_update: row.can_update,
          can_delete: row.can_delete
        };
      }
      return response(200, { permissions });
    }

    const validationError = permissionBundleError(body.permissions);
    if (validationError) return response(400, { error: validationError });
    const { data: result, error: saveError } = await adminClient.rpc("manage_erp_module_permissions_with_audit", {
      p_target_user_id: targetId,
      p_actor_user_id: caller.id,
      p_permissions: body.permissions as ModulePermission[]
    });
    if (saveError) {
      if (saveError.code === "42501") return response(403, { error: saveError.message });
      if (saveError.code === "22023" || saveError.code === "23514") return response(400, { error: saveError.message });
      console.error("Could not save module permissions and audit events.", saveError);
      return response(502, { error: "Module rights could not be saved." });
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      console.error("The permission-management RPC returned an invalid response.");
      return response(502, { error: "The module-rights result was invalid." });
    }
    return response(200, result as Record<string, unknown>);
  }

  if (body.action === "list") {
    const page = Number.isInteger(body.page) && Number(body.page) > 0 ? Number(body.page) : 1;
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 100 });
    if (error) {
      console.error("Could not list Auth users.", error);
      return response(502, { error: "Could not load accounts from Supabase Auth." });
    }

    const users = data.users
      .filter((user) => {
        const role = user.app_metadata?.role;
        return canViewAccount(callerRole, role, {
          callerId: caller.id,
          targetId: user.id,
          isPrimarySuperAdmin: callerIsPrimarySuperAdmin
        });
      })
      .map((user) => ({
        id: user.id,
        name: getProfileName(user.user_metadata),
        username: typeof user.user_metadata?.username === "string" ? user.user_metadata.username : null,
        email: user.email ?? "",
        created_at: user.created_at,
        role: isRole(user.app_metadata?.role) ? user.app_metadata.role : null,
        status: isStatus(user.app_metadata?.status) ? user.app_metadata.status : null,
        isPrimarySuperAdmin: isPrimarySuperAdmin(user)
      }));
    if (callerRole === "superadmin" && !users.some((user) => user.id === caller.id)) {
      users.unshift({
        id: caller.id,
        name: getProfileName(caller.user_metadata),
        username: typeof caller.user_metadata?.username === "string" ? caller.user_metadata.username : null,
        email: caller.email ?? "",
        created_at: caller.created_at,
        role: "superadmin",
        status: "active",
        isPrimarySuperAdmin: callerIsPrimarySuperAdmin
      });
    }

    return response(200, {
      users,
      page,
      hasMore: data.users.length === 100
    });
  }

  if (body.action === "create-user") {
    const allowedFields = new Set(["action", "email", "fullName", "username", "role"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const requestedRole = typeof body.role === "string" ? body.role : "user";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response(400, { error: "A valid email address is required." });
    }
    if (!fullName || fullName.length > 100) {
      return response(400, { error: "Full name is required and must be 100 characters or fewer." });
    }
    if (username.length > 50) {
      return response(400, { error: "Username must be 50 characters or fewer." });
    }
    if (username) {
      try {
        if (await usernameExists(username)) return response(409, { error: "This username is already in use." });
      } catch (error) {
        console.error("Could not verify username uniqueness.", error);
        return response(502, { error: "Account details could not be verified." });
      }
    }
    if (requestedRole === "superadmin") {
      return response(403, { error: "Admins and Super Admins cannot create Super Admin accounts from this operation." });
    }
    const authorization = authorizeAccountCreation(callerRole, requestedRole);
    if (!authorization.allowed) return response(403, { error: authorization.reason });

    const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName, username: username || null }
    });
    if (inviteError || !invited.user) {
      if (inviteError?.status === 422 || /already|exists|duplicate/i.test(inviteError?.message ?? "")) {
        return response(409, { error: "An account with this email already exists." });
      }
      console.error("Could not invite the new account.", inviteError);
      return response(502, { error: "Supabase Auth could not create the account." });
    }

    const nextMetadata = {
      ...invited.user.app_metadata,
      role: requestedRole,
      status: "pending"
    };
    const { data: updated, error: updateError } = await adminClient.auth.admin.updateUserById(invited.user.id, {
      app_metadata: nextMetadata,
      user_metadata: {
        ...invited.user.user_metadata,
        full_name: fullName,
        username: username || null
      }
    });
    if (updateError || !updated.user) {
      console.error("The invited account could not be initialized.", updateError);
      return response(502, { error: "The account was invited but its role could not be initialized." });
    }

    await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: "CREATE",
      record_key: updated.user.id,
      old_values: {},
      new_values: { role: requestedRole, status: "pending", email },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });

    return response(201, { user: {
      id: updated.user.id,
      name: getProfileName(updated.user.user_metadata),
      email: updated.user.email ?? email,
      created_at: updated.user.created_at,
      role: requestedRole,
      status: "pending",
      isPrimarySuperAdmin: false
    } });
  }

  const targetId = typeof body.userId === "string" ? body.userId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
    return response(400, { error: "A valid account ID is required." });
  }

  const { data: targetResult, error: targetError } = await adminClient.auth.admin.getUserById(targetId);
  if (targetError || !targetResult.user) {
    return response(404, { error: "The requested account was not found." });
  }
  const target = targetResult.user;
  const targetRole = target.app_metadata?.role;
  const targetIsPrimarySuperAdmin = isPrimarySuperAdmin(target);

  if (body.action === "update-user-profile") {
    const allowedFields = new Set(["action", "userId", "fullName", "email", "username"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const authorization = authorizeAccountProfileUpdate(callerRole, targetRole, {
      callerId: caller.id,
      targetId: target.id
    });
    if (!authorization.allowed) return response(403, { error: authorization.reason });

    const hasFullName = body.fullName !== undefined;
    const hasEmail = body.email !== undefined;
    const hasUsername = body.username !== undefined;
    if (!hasFullName && !hasEmail && !hasUsername) {
      return response(400, { error: "At least one editable profile field is required." });
    }

    const fullName = hasFullName
      ? (typeof body.fullName === "string" ? body.fullName.trim() : "")
      : getProfileName(target.user_metadata);
    const email = hasEmail
      ? (typeof body.email === "string" ? body.email.trim().toLowerCase() : "")
      : target.email ?? "";
    const username = hasUsername
      ? (typeof body.username === "string" ? body.username.trim() : "")
      : (typeof target.user_metadata?.username === "string" ? target.user_metadata.username : "");

    if (!fullName || fullName.length > 100) {
      return response(400, { error: "Full name is required and must be 100 characters or fewer." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response(400, { error: "A valid email address is required." });
    }
    if (username.length > 50) {
      return response(400, { error: "Username must be 50 characters or fewer." });
    }
    if (username) {
      try {
        if (await usernameExists(username, targetId)) return response(409, { error: "This username is already in use." });
      } catch (error) {
        console.error("Could not verify username uniqueness.", error);
        return response(502, { error: "Account details could not be verified." });
      }
    }

    const { data: updated, error: updateError } = await adminClient.auth.admin.updateUserById(targetId, {
      email,
      user_metadata: {
        ...target.user_metadata,
        full_name: fullName,
        username: username || null
      }
    });
    if (updateError || !updated.user) {
      if (/already|exists|duplicate/i.test(updateError?.message ?? "")) {
        return response(409, { error: "An account with this email already exists." });
      }
      console.error("Could not update the account profile.", updateError);
      return response(502, { error: "Supabase Auth could not update the account profile." });
    }

    await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: "EDIT",
      record_key: targetId,
      old_values: {
        full_name: getProfileName(target.user_metadata),
        email: target.email ?? null,
        username: typeof target.user_metadata?.username === "string" ? target.user_metadata.username : null
      },
      new_values: { full_name: fullName, email, username: username || null },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });

    return response(200, {
      user: {
        id: updated.user.id,
        name: getProfileName(updated.user.user_metadata),
        email: updated.user.email ?? email,
        created_at: updated.user.created_at,
        role: updated.user.app_metadata?.role ?? targetRole,
        status: updated.user.app_metadata?.status ?? null,
        isPrimarySuperAdmin: isPrimarySuperAdmin(updated.user)
      }
    });
  }

  if (body.action === "block-user" || body.action === "unblock-user") {
    const allowedFields = new Set(["action", "userId"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const desiredStatus = body.action === "block-user" ? "blocked" : "active";
    const authorization = authorizeAccountChange(callerRole, targetRole, {
      role: false,
      status: true,
      roleValue: null
    }, {
      callerId: caller.id,
      targetId: target.id,
      isPrimarySuperAdmin: callerIsPrimarySuperAdmin,
      targetIsPrimarySuperAdmin
    });
    if (!authorization.allowed) return response(403, { error: authorization.reason });

    const nextMetadata = { ...target.app_metadata, status: desiredStatus };
    if (desiredStatus === "active" && nextMetadata.role == null) nextMetadata.role = "user";
    const { data: updated, error: updateError } = await adminClient.auth.admin.updateUserById(targetId, {
      app_metadata: nextMetadata,
      ban_duration: desiredStatus === "blocked" ? "876000h" : "none"
    });
    if (updateError || !updated.user) {
      console.error("Could not change account access status.", updateError);
      return response(502, { error: "Supabase Auth could not update account access." });
    }

    await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: desiredStatus === "blocked" ? "BLOCK" : "UNBLOCK",
      record_key: targetId,
      old_values: { status: target.app_metadata?.status ?? null },
      new_values: { status: desiredStatus },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });

    return response(200, {
      user: {
        id: updated.user.id,
        name: getProfileName(updated.user.user_metadata),
        email: updated.user.email ?? "",
        created_at: updated.user.created_at,
        role: updated.user.app_metadata?.role ?? targetRole,
        status: desiredStatus,
        isPrimarySuperAdmin: isPrimarySuperAdmin(updated.user)
      }
    });
  }

  if (body.action !== "update-account") {
    return response(400, { error: "Unsupported account-management action." });
  }
  if (
    targetRole === "superadmin"
    && !callerIsPrimarySuperAdmin
    && target.id !== caller.id
  ) {
    return response(404, { error: "The requested account was not found." });
  }

  const changesRole = body.role !== undefined;
  const changesStatus = body.status !== undefined;
  const authorization = authorizeAccountChange(callerRole, targetRole, {
    role: changesRole,
    status: changesStatus,
    roleValue: body.role
  }, {
    callerId: caller.id,
    targetId: target.id,
    isPrimarySuperAdmin: callerIsPrimarySuperAdmin,
    targetIsPrimarySuperAdmin
  });
  if (!authorization.allowed) {
    return response(403, { error: authorization.reason });
  }
  const nextMetadata = { ...target.app_metadata };
  if (changesRole) {
    if (body.role !== "admin" && body.role !== "user") {
      return response(400, { error: "Only Admin and User roles may be assigned through this function." });
    }
    nextMetadata.role = body.role;
  }
  if (changesStatus) {
    if (!isStatus(body.status)) {
      return response(400, { error: "Status must be active, pending, or blocked." });
    }
    nextMetadata.status = body.status;
  }

  const authUpdate = { app_metadata: nextMetadata } as Record<string, unknown>;
  if (changesStatus) {
    authUpdate.ban_duration = changesStatus && body.status === "blocked" ? "876000h" : "none";
  }
  const { data: updatedResult, error: updateError } = await adminClient.auth.admin.updateUserById(
    targetId,
    authUpdate
  );
  if (updateError || !updatedResult.user) {
    console.error("Could not update the Auth account.", updateError);
    return response(502, { error: "Supabase Auth could not update the account." });
  }

  const { error: auditError } = await adminClient.from("audit_log").insert({
    table_name: "auth.users",
    action: "EDIT",
    record_key: targetId,
    old_values: {
      role: target.app_metadata?.role ?? null,
      status: target.app_metadata?.status ?? null
    },
    new_values: {
      role: updatedResult.user.app_metadata?.role ?? null,
      status: updatedResult.user.app_metadata?.status ?? null
    },
    action_by: (caller.email ?? caller.id).slice(0, 50)
  });
  if (auditError) {
    console.error("The account was updated, but its audit event could not be recorded.", auditError);
    return response(500, {
      error: "The account was updated, but its audit event could not be recorded. Contact a Super Admin."
    });
  }

  return response(200, {
    user: {
      id: updatedResult.user.id,
      name: getProfileName(updatedResult.user.user_metadata),
      email: updatedResult.user.email ?? "",
      role: updatedResult.user.app_metadata?.role ?? null,
      status: updatedResult.user.app_metadata?.status ?? null,
      isPrimarySuperAdmin: isPrimarySuperAdmin(updatedResult.user)
    }
  });
});
