import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authorizeAccountChange, authorizePendingApproval, authorizeProfileChange, canViewAccount } from "./authorization.js";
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

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AccountRole = "superadmin" | "admin" | "user";
type AccountStatus = "active" | "pending" | "blocked";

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

  if (body.action === "create-account") {
    const allowedFields = new Set(["action", "fullName", "email", "password", "confirmation"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const confirmation = typeof body.confirmation === "string" ? body.confirmation : "";
    if (!fullName || fullName.length > 100) {
      return response(400, { error: "Enter a full name between 1 and 100 characters." });
    }
    if (email.length > 254 || !emailPattern.test(email)) {
      return response(400, { error: "Enter a valid email address." });
    }
    if (password.length < 12 || password.length > 128) {
      return response(400, { error: "Use a password between 12 and 128 characters." });
    }
    if (password !== confirmation) {
      return response(400, { error: "Passwords do not match." });
    }

    const { data: createdResult, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: "user", status: "pending" },
      user_metadata: { full_name: fullName }
    });
    if (createError || !createdResult.user) {
      const message = createError?.message.toLowerCase() ?? "";
      if (createError?.status === 409 || message.includes("already") || message.includes("exists") || message.includes("registered")) {
        return response(409, { error: "That email address is already in use." });
      }
      console.error("Could not create the Auth account.", createError);
      return response(502, { error: "Supabase Auth could not create the account." });
    }

    const createdUser = createdResult.user;
    const { error: auditError } = await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: "INSERT",
      record_key: createdUser.id,
      old_values: null,
      new_values: { role: "user", status: "pending", email, full_name: fullName },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });
    if (auditError) {
      console.error("The account was created, but its audit event could not be recorded.", auditError);
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(createdUser.id);
      if (deleteError) {
        console.error("The unaudited account could not be removed.", deleteError);
        return response(500, { error: "The account was created but could not be audited or removed. Contact a Super Admin." });
      }
      return response(500, { error: "The account could not be recorded in the audit log and was not retained." });
    }

    return response(201, {
      user: {
        id: createdUser.id,
        name: getProfileName(createdUser.user_metadata),
        email: createdUser.email ?? "",
        created_at: createdUser.created_at,
        role: "user",
        status: "pending",
        isPrimarySuperAdmin: false
      }
    });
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

  if (body.action === "approve-pending") {
    if (Object.keys(body).some((key) => key !== "action" && key !== "userId")) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const authorization = authorizePendingApproval(callerRole, target.app_metadata?.status);
    if (!authorization.allowed) {
      return response(callerRole === "superadmin" ? 409 : 403, { error: authorization.reason });
    }
    if (!isRole(targetRole) || targetRole === "superadmin") {
      return response(409, { error: "Only an assigned User or Admin account can be approved." });
    }

    const { data: result, error: updateError } = await adminClient.rpc("manage_auth_user_account", {
      p_user_id: targetId,
      p_role: null,
      p_status: "active",
      p_expected_status: "pending"
    });
    if (updateError || !result || typeof result !== "object" || Array.isArray(result)) {
      if (updateError?.code === "P0002") return response(404, { error: "The requested account was not found." });
      if (updateError?.message.includes("ACCOUNT_STATUS_CHANGED")) {
        return response(409, { error: "Only pending accounts can be approved; this account has already changed status." });
      }
      console.error("Could not approve the pending account.", updateError);
      return response(502, { error: "Supabase could not approve the account." });
    }
    const resultRow = result as Record<string, unknown>;
    const appMetadata = resultRow.app_metadata;
    if (!appMetadata || typeof appMetadata !== "object" || Array.isArray(appMetadata)) {
      console.error("The account-management RPC returned invalid metadata.");
      return response(502, { error: "The account-management result was invalid." });
    }
    const updatedUser = { ...target, app_metadata: appMetadata as Record<string, unknown> };

    const { error: auditError } = await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: "EDIT",
      record_key: targetId,
      old_values: { role: target.app_metadata?.role ?? null, status: target.app_metadata?.status ?? null },
      new_values: { role: updatedUser.app_metadata?.role ?? null, status: updatedUser.app_metadata?.status ?? null },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });
    if (auditError) {
      console.error("The account was approved, but its audit event could not be recorded.", auditError);
      return response(500, {
        error: "The account was approved, but its audit event could not be recorded. Contact a Super Admin."
      });
    }

    return response(200, {
      user: {
        id: updatedUser.id,
        name: getProfileName(updatedUser.user_metadata),
        email: updatedUser.email ?? "",
        created_at: updatedUser.created_at,
        role: isRole(updatedUser.app_metadata?.role) ? updatedUser.app_metadata.role : null,
        status: isStatus(updatedUser.app_metadata?.status) ? updatedUser.app_metadata.status : null,
        isPrimarySuperAdmin: isPrimarySuperAdmin(updatedUser)
      }
    });
  }

  if (body.action === "update-profile") {
    const allowedFields = new Set(["action", "userId", "fullName", "email"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return response(400, { error: "The request contains unsupported fields." });
    }
    const authorization = authorizeProfileChange(callerRole, targetRole, {
      callerId: caller.id,
      targetId: target.id,
      targetIsPrimarySuperAdmin
    });
    if (!authorization.allowed) {
      return response(403, { error: authorization.reason });
    }
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!fullName || fullName.length > 100) {
      return response(400, { error: "Enter a full name between 1 and 100 characters." });
    }
    if (email.length > 254 || !emailPattern.test(email)) {
      return response(400, { error: "Enter a valid email address." });
    }

    const { data: updatedResult, error: updateError } = await adminClient.auth.admin.updateUserById(
      targetId,
      {
        email,
        email_confirm: true,
        user_metadata: { ...(target.user_metadata ?? {}), full_name: fullName }
      }
    );
    if (updateError || !updatedResult.user) {
      const message = updateError?.message.toLowerCase() ?? "";
      if (updateError?.status === 409 || message.includes("already") || message.includes("exists") || message.includes("registered")) {
        return response(409, { error: "That email address is already in use." });
      }
      console.error("Could not update the Auth profile.", updateError);
      return response(502, { error: "Supabase Auth could not update the profile." });
    }

    const updatedUser = updatedResult.user;
    const { error: auditError } = await adminClient.from("audit_log").insert({
      table_name: "auth.users",
      action: "EDIT",
      record_key: targetId,
      old_values: { email: target.email ?? "", full_name: getProfileName(target.user_metadata) },
      new_values: { email: updatedUser.email ?? "", full_name: getProfileName(updatedUser.user_metadata) },
      action_by: (caller.email ?? caller.id).slice(0, 50)
    });
    if (auditError) {
      console.error("The profile was updated, but its audit event could not be recorded.", auditError);
      return response(500, {
        error: "The profile was updated, but its audit event could not be recorded. Contact a Super Admin."
      });
    }

    return response(200, {
      user: {
        id: updatedUser.id,
        name: getProfileName(updatedUser.user_metadata),
        email: updatedUser.email ?? "",
        created_at: updatedUser.created_at,
        role: isRole(updatedUser.app_metadata?.role) ? updatedUser.app_metadata.role : null,
        status: isStatus(updatedUser.app_metadata?.status) ? updatedUser.app_metadata.status : null,
        isPrimarySuperAdmin: isPrimarySuperAdmin(updatedUser)
      }
    });
  }

  if (body.action !== "update-account") {
    return response(400, { error: "Unsupported account-management action." });
  }
  if (Object.keys(body).some((key) => !["action", "userId", "role", "status"].includes(key))) {
    return response(400, { error: "The request contains unsupported fields." });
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
    roleValue: body.role,
    statusValue: body.status,
    currentStatus: target.app_metadata?.status
  }, {
    callerId: caller.id,
    targetId: target.id,
    isPrimarySuperAdmin: callerIsPrimarySuperAdmin,
    targetIsPrimarySuperAdmin
  });
  if (!authorization.allowed) {
    return response(403, { error: authorization.reason });
  }
  if (changesRole) {
    if (body.role !== "admin" && body.role !== "user") {
      return response(400, { error: "Only Admin and User roles may be assigned through this function." });
    }
    if (body.role === "admin" && target.app_metadata?.status !== "active") {
      return response(409, { error: "Only active, approved accounts may be assigned the Admin role." });
    }
  }
  if (changesStatus) {
    if (body.status !== "active" && body.status !== "blocked") {
      return response(400, { error: "Account updates may only activate or block an account." });
    }
  }

  const { data: result, error: updateError } = await adminClient.rpc("manage_auth_user_account", {
    p_user_id: targetId,
    p_role: changesRole ? body.role : null,
    p_status: changesStatus ? body.status : null,
    p_expected_status: null
  });
  if (updateError || !result || typeof result !== "object" || Array.isArray(result)) {
    if (updateError?.message.includes("LAST_ACTIVE_SUPERADMIN")) {
      return response(409, {
        error: "Action denied: You cannot remove, disable, or demote the last remaining Super Admin account. At least one active Super Admin must remain in the system."
      });
    }
    if (updateError?.code === "P0002") return response(404, { error: "The requested account was not found." });
    console.error("Could not update the Auth account.", updateError);
    return response(502, { error: "Supabase Auth could not update the account." });
  }
  const resultRow = result as Record<string, unknown>;
  const appMetadata = resultRow.app_metadata;
  if (!appMetadata || typeof appMetadata !== "object" || Array.isArray(appMetadata)) {
    console.error("The account-management RPC returned invalid metadata.");
    return response(502, { error: "The account-management result was invalid." });
  }
  const updatedUser = { ...target, app_metadata: appMetadata as Record<string, unknown> };

  const { error: auditError } = await adminClient.from("audit_log").insert({
    table_name: "auth.users",
    action: "EDIT",
    record_key: targetId,
    old_values: {
      role: target.app_metadata?.role ?? null,
      status: target.app_metadata?.status ?? null
    },
    new_values: {
      role: updatedUser.app_metadata?.role ?? null,
      status: updatedUser.app_metadata?.status ?? null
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
      id: updatedUser.id,
      name: getProfileName(updatedUser.user_metadata),
      email: updatedUser.email ?? "",
      role: isRole(updatedUser.app_metadata?.role) ? updatedUser.app_metadata.role : null,
      status: isStatus(updatedUser.app_metadata?.status) ? updatedUser.app_metadata.status : null,
      isPrimarySuperAdmin: isPrimarySuperAdmin(updatedUser)
    }
  });
});
