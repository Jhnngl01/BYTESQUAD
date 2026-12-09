import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("./20261211000000_default_sales_read_for_approved_accounts.sql", import.meta.url);

test("global Sales read is limited to active accounts and does not grant writes or detail access", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  const activeRoleCheck = sql.indexOf("v_role := public.hope_current_account_role()");
  const inactiveAccountGuard = sql.indexOf("IF v_role IS NULL THEN");
  const salesReadGrant = sql.indexOf("IF p_module_key = 'sales' AND p_action = 'read' THEN");
  const storedPermissionLookup = sql.indexOf("FROM public.erp_module_permissions AS permission");

  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path TO 'pg_catalog', 'public', 'auth'/);
  assert.ok(activeRoleCheck >= 0);
  assert.ok(inactiveAccountGuard > activeRoleCheck);
  assert.ok(salesReadGrant > inactiveAccountGuard);
  assert.ok(storedPermissionLookup > salesReadGrant);
  assert.match(sql, /p_module_key = 'sales' AND p_action = 'read' THEN\s+RETURN true/);
  assert.match(sql, /p_module_key NOT IN \([\s\S]*'salesdetail'/);
  assert.doesNotMatch(sql, /\bINSERT\s+INTO\b/i);
  assert.doesNotMatch(sql, /\bUPDATE\s+public\.erp_module_permissions\b/i);
  assert.doesNotMatch(sql, /\bDELETE\s+FROM\b/i);
});
