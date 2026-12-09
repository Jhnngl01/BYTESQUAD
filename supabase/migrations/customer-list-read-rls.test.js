import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL("./20261219000000_customer_list_read_rls.sql", import.meta.url);

test("customer list direct reads require the customers read permission", async () => {
  const sql = await readFile(migrationUrl, "utf8");

  assert.match(sql, /ALTER TABLE public\.customer ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /POLICY customer_module_select/i);
  assert.match(sql, /AS RESTRICTIVE/i);
  assert.match(sql, /hope_has_module_permission\('customers', 'read'\)/i);
  assert.match(sql, /TO authenticated/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.customer FROM anon/i);
  assert.doesNotMatch(sql, /GRANT SELECT[^;]*FROM public\.customer[^;]*TO anon/i);
});
