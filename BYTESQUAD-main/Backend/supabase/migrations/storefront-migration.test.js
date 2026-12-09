import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("./20261208000000_storefront_orders.sql", import.meta.url);
const guestOrderMigrationUrl = new URL("./20261209000000_storefront_guest_order_codes.sql", import.meta.url);
const itemValidationFixMigrationUrl = new URL("./20261212000000_fix_storefront_checkout_item_validation.sql", import.meta.url);
const customerLinkMigrationUrl = new URL("./20261213000000_storefront_customer_linking.sql", import.meta.url);
const accountOrderHistoryMigrationUrl = new URL("./20261214000000_storefront_account_order_history.sql", import.meta.url);
const savedCustomerDetailsMigrationUrl = new URL("./20261215000000_fix_storefront_saved_customer_details.sql", import.meta.url);
const editableCustomerProfileMigrationUrl = new URL("./20261216000000_storefront_editable_customer_profile.sql", import.meta.url);

test("review-only storefront migration preserves sales employee null and server price snapshots", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /AND empno IS NULL/);
  assert.match(sql, /customer_no,\s*\r?\n\s*NULL,\s*\r?\n\s*false,/);
  assert.match(sql, /INSERT INTO public\.salesdetail[\s\S]*unitprice/);
  assert.match(sql, /ORDER BY history\.effdate DESC[\s\S]*LIMIT 1/);
  assert.match(sql, /NOT history\.is_deleted[\s\S]*history\.effdate <=/);
  assert.match(sql, /PRIMARY KEY \(auth_user_id, idempotency_key\)/);
  assert.doesNotMatch(sql, /INSERT INTO public\.payment/i);
  assert.match(sql, /AND empno IS NULL/);
  assert.match(sql, /customer_payterm IS DISTINCT FROM p_payterm/);
  assert.doesNotMatch(sql, /CREATE\s+(OR\s+REPLACE\s+)?FUNCTION public\.dashboard_summary/i);
  assert.doesNotMatch(sql, /ALTER\s+FUNCTION public\.dashboard_summary/i);
  assert.match(sql, /existing_(customer|transaction)_last_value/);
  assert.match(sql, /MAX\(last_value\)/);
});

test("review-only storefront migration limits identity and order access to verified ownership", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /CREATE POLICY storefront_executor_sales_select[\s\S]*identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /FROM public\.sales AS sale\s+JOIN public\.storefront_customer_identity AS identity\s+ON identity\.custno = sale\.custno\s+AND identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /users\.email_confirmed_at IS NOT NULL/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.storefront_order_history/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_order_history[\s\S]*TO authenticated/);
});

test("storefront migration uses a scoped schema-owner grant and a private auth identity helper", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /SET ROLE pg_database_owner;\s+GRANT CREATE ON SCHEMA public TO hope_storefront_executor;\s+RESET ROLE;/);
  assert.match(sql, /REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor/);
  assert.match(sql, /has_schema_privilege\('hope_storefront_executor', 'public', 'CREATE'\)/);
  assert.doesNotMatch(sql, /GRANT USAGE ON SCHEMA public|GRANT USAGE ON SCHEMA auth/);
  assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION auth\.uid\(\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.storefront_current_user_id\(\)[\s\S]*SELECT auth\.uid\(\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.storefront_current_user_id\(\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_current_user_id\(\) TO hope_storefront_executor/);

  for (const signature of [
    "public.storefront_order_data(character varying)",
    "public.storefront_customer_profile()",
    "public.storefront_order_history(integer, integer)",
    "public.storefront_checkout(text, text, text, jsonb, uuid, boolean)",
  ]) {
    const grantIndex = sql.indexOf(`GRANT EXECUTE ON FUNCTION ${signature}`);
    const ownerIndex = sql.indexOf(`ALTER FUNCTION ${signature} OWNER TO hope_storefront_executor`);
    assert.ok(grantIndex >= 0 && ownerIndex > grantIndex, `${signature} ACLs must be set before ownership transfer`);
  }
});

test("base migration rejects an unsafe pre-existing executor role", async () => {
  const sql = await readFile(migrationUrl, "utf8");
  assert.match(sql, /rolsuper OR rolbypassrls OR rolcanlogin OR rolinherit/);
  assert.match(sql, /rolcreatedb OR rolcreaterole OR rolreplication/);
  assert.match(sql, /member\.rolname = current_user/);
  assert.match(sql, /GRANT hope_storefront_executor TO CURRENT_USER WITH INHERIT FALSE/);
  assert.match(sql, /membership\.admin_option OR membership\.set_option/);
  assert.match(sql, /AND membership\.set_option/);
  assert.match(sql, /member\.rolcreaterole AND member\.rolbypassrls/);
  assert.match(sql, /executor\.oid = membership\.member/);
  assert.match(sql, /hope_storefront_executor has unsafe role memberships/);
});

test("guest order-code migration keeps table access private and scopes lookup by a code hash", async () => {
  const sql = await readFile(guestOrderMigrationUrl, "utf8");
  assert.match(sql, /to_regclass\('public\.storefront_customer_identity'\)/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.storefront_guest_checkout_requests FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.storefront_guest_checkout_requests TO hope_storefront_executor/);
  assert.match(sql, /access_code_hash character\(64\)/);
  assert.match(sql, /extensions\.digest\(pg_catalog\.convert_to\(access_code, 'UTF8'\), 'sha256'\)/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /current_setting\('hope\.storefront_guest_lookup_transno', true\)/);
  assert.match(sql, /ALTER FUNCTION public\.storefront_order_lookup\(text, text\) OWNER TO hope_storefront_executor/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.storefront_order_lookup\(text, text\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_order_lookup\(text, text\) TO service_role/);
  assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_order_lookup\(text, text\)[\s\S]{0,80}TO (?:anon|authenticated)/);
  assert.match(sql, /AND NOT rolcreatedb[\s\S]*AND NOT rolcreaterole[\s\S]*AND NOT rolreplication/);
  assert.match(sql, /member\.rolname = current_user/);
  assert.match(sql, /membership\.admin_option OR membership\.set_option/);
  assert.match(sql, /AND membership\.set_option/);
  assert.match(sql, /member\.rolcreaterole AND member\.rolbypassrls/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.storefront_consume_guest_order_lookup_attempt/);
  assert.match(sql, /limits\.attempt_count < 20/);
  assert.match(sql, /limits\.attempt_count < 5/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_consume_guest_order_lookup_attempt\(text, text\)[\s\S]*TO service_role/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.storefront_guest_order_lookup_limits FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /Apply and verify 20261208000000_storefront_orders\.sql before this migration/);
  assert.doesNotMatch(sql, /email_confirmed_at/);
  assert.match(sql, /contact_email_value !~ '.*@/);
  assert.match(sql, /public\.storefront_current_user_id\(\)/);
  assert.doesNotMatch(sql, /auth\.uid\(\)/);
  assert.match(sql, /SET ROLE pg_database_owner;\s+GRANT CREATE ON SCHEMA public TO hope_storefront_executor;\s+RESET ROLE;/);
  assert.match(sql, /REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor/);
  assert.match(sql, /AND empno IS NULL/);
  assert.match(sql, /ORDER BY history\.effdate DESC[\s\S]*LIMIT 1/);
  assert.doesNotMatch(sql, /INSERT INTO public\.payment/i);
  assert.doesNotMatch(sql, /GRANT[^;\r\n]*ON TABLE public\.storefront_guest_(?:customer_identity|checkout_requests)[^;\r\n]*TO anon/i);
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE/i);
  assert.match(sql, /DELETE FROM public\.storefront_guest_order_lookup_limits/);
  assert.doesNotMatch(sql, /DELETE FROM public\.(?:customer|sales|salesdetail|payment)\b/i);
});

test("checkout item validation uses supported JSONB functions and repairs already-applied RPCs", async () => {
  const [baseSql, guestSql, fixSql] = await Promise.all([
    readFile(migrationUrl, "utf8"),
    readFile(guestOrderMigrationUrl, "utf8"),
    readFile(itemValidationFixMigrationUrl, "utf8")
  ]);
  const exactObjectShapeCheck =
    /NOT \(entry\.value \? 'code'\)[\s\S]*NOT \(entry\.value \? 'quantity'\)[\s\S]*jsonb_object_keys\(entry\.value\)/;

  for (const sql of [baseSql, guestSql]) {
    assert.doesNotMatch(sql, /jsonb_object_length/i);
    assert.match(sql, exactObjectShapeCheck);
  }

  assert.match(fixSql, /pg_catalog\.pg_get_functiondef\(function_signature\)/);
  assert.match(fixSql, /pg_catalog\.replace\(function_definition, old_expression, replacement_expression\)/);
  assert.match(fixSql, /public\.storefront_checkout\(text, text, text, jsonb, uuid, boolean\)/);
  assert.match(fixSql, /public\.storefront_guest_checkout\(text, text, text, text, jsonb, uuid, boolean, text\)/);
  assert.match(fixSql, /pg_catalog\.jsonb_object_keys\(entry\.value\)/);
  assert.match(fixSql, /BEGIN;\s+SET ROLE pg_database_owner;\s+GRANT CREATE ON SCHEMA public TO hope_storefront_executor;\s+RESET ROLE;\s+SET ROLE hope_storefront_executor;/);
  assert.match(fixSql, /RESET ROLE;\s+SET ROLE pg_database_owner;\s+REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;\s+RESET ROLE;\s+COMMIT;/);
  assert.doesNotMatch(fixSql, /INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM/i);
});

test("admin customer linking is one-to-one, audited, and callable only by the server role", async () => {
  const sql = await readFile(customerLinkMigrationUrl, "utf8");
  assert.match(sql, /users\.raw_app_meta_data ->> 'role' = 'user'/);
  assert.match(sql, /users\.raw_app_meta_data ->> 'status' = 'active'/);
  assert.match(sql, /users\.email_confirmed_at IS NOT NULL/);
  assert.match(sql, /customer\.custno = p_customer_no[\s\S]*AND NOT customer\.is_deleted/);
  assert.match(sql, /identity\.auth_user_id = p_user_id/);
  assert.match(sql, /identity\.custno = p_customer_no/);
  assert.match(sql, /identity\.email = target_email/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /INSERT INTO public\.audit_log/);
  assert.match(sql, /ALTER FUNCTION public\.link_storefront_customer_account\(uuid, text, text\) OWNER TO postgres/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.link_storefront_customer_account\(uuid, text, text\)[\s\S]*FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.link_storefront_customer_account\(uuid, text, text\)[\s\S]*TO service_role/);
  assert.doesNotMatch(sql, /GRANT CREATE ON SCHEMA public|REVOKE CREATE ON SCHEMA public/);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+public\.(?:customer|sales|salesdetail|payment)\b/i);
});

test("verified accounts can view only their own guest-checkout and ERP-linked orders", async () => {
  const sql = await readFile(accountOrderHistoryMigrationUrl, "utf8");
  assert.match(sql, /verified_email := public\.storefront_current_verified_email\(\)/);
  assert.match(sql, /FROM public\.storefront_customer_identity AS identity[\s\S]*identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /FROM public\.storefront_guest_customer_identity AS identity[\s\S]*identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /request\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /THEN public\.storefront_guest_order_data\(page\.transno\)/);
  assert.match(sql, /ELSE public\.storefront_order_data\(page\.transno\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.storefront_order_history\(integer, integer\)[\s\S]*FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_order_history\(integer, integer\)[\s\S]*TO authenticated/);
  assert.match(sql, /SET ROLE pg_database_owner;\s+GRANT CREATE ON SCHEMA public TO hope_storefront_executor;\s+RESET ROLE;\s+SET ROLE hope_storefront_executor;/);
  assert.match(sql, /RESET ROLE;\s+SET ROLE pg_database_owner;\s+REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;\s+RESET ROLE;\s+COMMIT;/);
  assert.doesNotMatch(sql, /JOIN\s+public\.storefront_guest_checkout_requests[\s\S]*contact_email/i);
  assert.doesNotMatch(sql, /INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM/i);
});

test("saved checkout details use one deterministic identity for profile and checkout", async () => {
  const sql = await readFile(savedCustomerDetailsMigrationUrl, "utf8");
  assert.match(sql, /FROM public\.storefront_customer_identity AS identity[\s\S]*0 AS priority/);
  assert.match(sql, /FROM public\.storefront_guest_customer_identity AS identity[\s\S]*1 AS priority/);
  assert.match(sql, /ORDER BY identity\.priority\s+LIMIT 1/);
  assert.match(sql, /pg_get_functiondef\(function_signature\)/);
  assert.match(sql, /Expected saved-customer lookup was not found/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.storefront_customer_profile\(\)[\s\S]*FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.storefront_customer_profile\(\)[\s\S]*TO authenticated/);
  assert.match(sql, /SET ROLE pg_database_owner;\s+GRANT CREATE ON SCHEMA public TO hope_storefront_executor;\s+RESET ROLE;\s+SET ROLE hope_storefront_executor;/);
  assert.match(sql, /RESET ROLE;\s+SET ROLE pg_database_owner;\s+REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;\s+RESET ROLE;\s+COMMIT;/);
  assert.doesNotMatch(sql, /INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM/i);
});

test("signed-in checkout saves editable names and addresses only to the caller's customer record", async () => {
  const sql = await readFile(editableCustomerProfileMigrationUrl, "utf8");
  assert.match(sql, /GRANT UPDATE \(custname, address\) ON TABLE public\.customer TO hope_storefront_executor/);
  assert.match(sql, /CREATE POLICY storefront_executor_customer_update_own[\s\S]*FOR UPDATE TO hope_storefront_executor/);
  assert.match(sql, /identity\.auth_user_id = public\.storefront_current_user_id\(\)/);
  assert.match(sql, /saved_customer_address text/);
  assert.match(sql, /INTO customer_no, item_name, saved_customer_address, customer_payterm/);
  assert.match(sql, /SET custname = customer_name,[\s\S]*address = customer_address/);
  assert.match(sql, /Expected saved-customer checkout logic was not found/);
  assert.doesNotMatch(sql, /GRANT UPDATE ON TABLE public\.customer TO (?:anon|authenticated|PUBLIC)/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+public\.(?:customer|sales|salesdetail|payment)\b/i);
});
