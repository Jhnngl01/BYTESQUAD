import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  authorizeAccountChange,
  authorizePermissionManagement,
  canViewAccount,
  modulePermissionKeys,
  permissionBundleError
} from "./authorization.js";
import { getProfileName } from "./profile.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL");

  if (body.action === "get-permissions" || body.action === "save-permissions") {
    const isSave = body.action === "save-permissions";
    const allowedFields = isSave
      ? new Set(["action", "userId", "permissions"])
      : new Set(["action", "userId"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const rightsTargetId = typeof body.userId === "string" ? body.userId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rightsTargetId)) {
      return response(400, { error: "A valid account ID is required." });
    }
    const { data: targetResult, error: targetError } = await adminClient.auth.admin.getUserById(rightsTargetId);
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
        .eq("user_id", rightsTargetId);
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
      const seenModules = new Set<string>();
      for (const row of rows ?? []) {
        if (!modulePermissionKeys.includes(row.module_key)
          || seenModules.has(row.module_key)
          || permissionFields.some((field) => typeof row[field] !== "boolean")) {
          console.error("The module-permission table returned unsupported values.");
          return response(502, { error: "The stored module rights are invalid." });
        }
        seenModules.add(row.module_key);
        permissions[row.module_key] = {
          can_read: row.can_read,
          can_create: row.can_create,
          can_update: row.can_update,
          can_delete: row.can_delete
        };
      }
      const storedPermissions = modulePermissionKeys.map((module_key) => ({
        module_key,
        ...permissions[module_key]
      }));
      const validationError = permissionBundleError(storedPermissions);
      if (validationError) {
        console.error("Stored module permissions violate the supported permission rules.", validationError);
        return response(502, { error: "The stored module rights are invalid." });
      }
      return response(200, { permissions });
    }

    const validationError = permissionBundleError(body.permissions);
    if (validationError) return response(400, { error: validationError });
    const { data: result, error: saveError } = await adminClient.rpc("manage_erp_module_permissions_with_audit", {
      p_target_user_id: rightsTargetId,
      p_actor_user_id: caller.id,
      p_permissions: body.permissions as ModulePermission[]
    });
    if (saveError) {
      if (saveError.code === "42501") return response(403, { error: saveError.message });
      if (saveError.code === "22023" || saveError.code === "23514") return response(400, { error: saveError.message });
      if (saveError.code === "P0002") return response(404, { error: "The requested account was not found." });
      console.error("Could not save module permissions and audit events.", saveError);
      return response(502, { error: "Module rights could not be saved." });
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      console.error("The permission-management RPC returned an invalid response.");
      return response(502, { error: "The module-rights result was invalid." });
    }
    return response(200, result as Record<string, unknown>);
  }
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

  const { data: updatedResult, error: updateError } = await adminClient.auth.admin.updateUserById(
    targetId,
    { app_metadata: nextMetadata }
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
