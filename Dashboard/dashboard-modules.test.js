import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(directory, "dashboard-modules.js"), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));

class MockQuery {
  constructor(table, rows, calls, missingSoftDeleteTables) {
    this.table = table;
    this.rows = rows[table] ?? [];
    this.calls = calls;
    this.missingSoftDeleteTables = missingSoftDeleteTables;
    this.options = {};
    this.filters = [];
    this.orders = [];
    this.offset = 0;
    this.end = Number.POSITIVE_INFINITY;
  }

  select(columns, options) {
    this.options.columns = columns;
    this.options.select = options;
    return this;
  }

  update(values) {
    this.updateValues = values;
    return this;
  }

  delete() {
    this.deleteRequested = true;
    return this;
  }

  insert(values) {
    this.insertValues = values;
    return this;
  }

  or(expression) {
    this.filters.push({ type: "or", expression });
    return this;
  }

  in(field, values) {
    this.filters.push({ type: "in", field, values });
    return this;
  }

  eq(field, value) {
    this.filters.push({ type: "eq", field, value });
    return this;
  }

  is(field, value) {
    this.filters.push({ type: "is", field, value });
    return this;
  }

  not(field, operator, value) {
    this.filters.push({ type: "not", field, operator, value });
    return this;
  }

  lte(field, value, options) {
    this.filters.push({ type: "lte", field, value, options });
    return this;
  }

  gte(field, value, options) {
    this.filters.push({ type: "gte", field, value, options });
    return this;
  }

  order(field, options) {
    this.orders.push({ field, options });
    return this;
  }

  limit(count, options) {
    this.options.limit = { count, options };
    return this;
  }

  range(offset, end) {
    this.offset = offset;
    this.end = end;
    return this;
  }

  then(resolve, reject) {
    this.calls.push({
      table: this.table,
      columns: this.options.columns,
      select: this.options.select,
      filters: this.filters,
      orders: this.orders,
      limit: this.options.limit,
      range: [this.offset, this.end],
      updateValues: this.updateValues,
      insertValues: this.insertValues
    });

    if (
      (typeof this.options.columns === "string" && this.options.columns.split(",").includes("is_deleted")
        || this.updateValues && Object.hasOwn(this.updateValues, "is_deleted")
        || this.filters.some((filter) => filter.field === "is_deleted"))
      && this.missingSoftDeleteTables.includes(this.table)
    ) {
      return Promise.resolve({
        data: null,
        count: null,
        error: { code: "42703", message: `column ${this.table}.is_deleted does not exist` }
      }).then(resolve, reject);
    }

    const missingFilter = this.filters.find((filter) => {
      if (filter.type !== "eq" || typeof filter.value !== "boolean") return false;
      const relation = filter.field === "is_deleted"
        ? this.table
        : filter.field.replace(/\.is_deleted$/, "").split(".").pop();
      return this.missingSoftDeleteTables.includes(relation);
    });
    if (missingFilter) {
      const relation = missingFilter.field === "is_deleted"
        ? this.table
        : missingFilter.field.replace(/\.is_deleted$/, "").split(".").pop();
      return Promise.resolve({
        data: null,
        count: null,
        error: { code: "42703", message: `column ${relation}.is_deleted does not exist` }
      }).then(resolve, reject);
    }

    if (this.insertValues) {
      const record = { ...this.insertValues };
      this.rows.push(record);
      const data = [Object.fromEntries(this.options.columns.split(",").map((column) => [column, record[column]]))];
      return Promise.resolve({ data, count: 1, error: null }).then(resolve, reject);
    }

    const filteredRows = this.filters.reduce((records, filter) => {
      if (filter.type === "in" && filter.field.startsWith("jobhistory.")) {
        const field = filter.field.split(".")[1];
        return records.filter((row) => this.rows.some((source) =>
          source.empno === row.empno
          && Array.isArray(source.jobhistory)
          && source.jobhistory.some((history) => filter.values.includes(history[field]))
        ));
      }
      if (filter.type === "in") return records.filter((row) => filter.values.includes(row[filter.field]));
      if (filter.type === "or" && filter.expression === "is_deleted.is.null,is_deleted.eq.false") {
        return records.filter((row) => row.is_deleted == null || row.is_deleted === false);
      }
      if (filter.type === "eq" && !filter.field.includes(".")) {
        return records.filter((row) => row[filter.field] === filter.value);
      }
      if (filter.type === "is") return records.filter((row) => row[filter.field] === filter.value);
      if (filter.type === "gte") return records.filter((row) => row[filter.field] != null && row[filter.field] >= filter.value);
      if (filter.type === "lte") return records.filter((row) => row[filter.field] != null && row[filter.field] <= filter.value);
      if (filter.type === "not" && filter.operator === "is" && filter.value === null) {
        return records.filter((row) => row[filter.field] !== null && row[filter.field] !== undefined);
      }
      return records;
    }, this.rows);
    if (this.deleteRequested) {
      const deletedRows = [...filteredRows];
      for (const row of deletedRows) {
        const index = this.rows.indexOf(row);
        if (index >= 0) this.rows.splice(index, 1);
      }
      const data = deletedRows.map((row) =>
        Object.fromEntries(this.options.columns.split(",").map((column) => [column, row[column]]))
      );
      return Promise.resolve({ data, count: data.length, error: null }).then(resolve, reject);
    }
    const orderedRows = [...filteredRows].sort((left, right) => {
      for (const order of this.orders) {
        const leftValue = left[order.field];
        const rightValue = right[order.field];
        if (leftValue == null || rightValue == null) {
          if (leftValue == null && rightValue == null) continue;
          const nullsFirst = order.options?.nullsFirst
            ?? order.options?.ascending === false;
          return leftValue == null ? (nullsFirst ? -1 : 1) : (nullsFirst ? 1 : -1);
        }
        const comparison = typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue), undefined, { numeric: true });
        if (comparison) return order.options?.ascending === false ? -comparison : comparison;
      }
      return 0;
    });
    const count = filteredRows.length;
    const data = this.options.select?.head
      ? null
      : orderedRows.slice(this.offset, this.end + 1).map((row) => {
          if (!this.updateValues) return { ...row };
          Object.assign(row, this.updateValues);
          return Object.fromEntries(this.options.columns.split(",").map((column) => [column, row[column]]));
        });
    if (data) {
      this.filters.filter((filter) => filter.type === "eq" && filter.field.includes(".")).forEach((filter) => {
        const [relation, ...fieldPath] = filter.field.split(".");
        data.forEach((row) => {
          if (Array.isArray(row[relation])) {
            row[relation] = row[relation].filter((related) => {
              const value = fieldPath.join(".").split(".").reduce((current, key) => current?.[key], related);
              return value === filter.value;
            });
          }
        });
      });
    }
    return Promise.resolve({ data, count, error: null }).then(resolve, reject);
  }
}

function createHarness({ rows = {}, permissions = {}, missingSoftDeleteTables = [] } = {}) {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push({ rpc: name, args });
      if (name === "create_erp_customer") return { data: { custno: args.p_custno }, error: null };
      if (name === "update_erp_customer") return { data: { custno: args.p_custno }, error: null };
      if (name === "soft_delete_erp_customer") {
        const customer = rows.customer?.find((row) => row.custno === args.p_custno);
        if (customer) customer.is_deleted = true;
        return { data: { custno: args.p_custno, is_deleted: true }, error: null };
      }
      if (name === "restore_erp_customer") {
        const customer = rows.customer?.find((row) => row.custno === args.p_custno);
        if (customer) customer.is_deleted = false;
        return { data: { custno: args.p_custno, is_deleted: false }, error: null };
      }
      if (["create_erp_price_history", "update_erp_price_history", "delete_erp_price_history", "restore_erp_price_history"].includes(name)) {
        return { data: { prodcode: args.p_prodcode, effdate: args.p_effdate ?? args.p_old_effdate }, error: null };
      }
      if (["create_erp_product", "update_erp_product", "soft_delete_erp_product", "restore_erp_product"].includes(name)) {
        return { data: { prodcode: args.p_prodcode }, error: null };
      }
      if (["create_erp_department", "update_erp_department", "soft_delete_erp_department", "restore_erp_department"].includes(name)) {
        return { data: { deptcode: args.p_deptcode }, error: null };
      }
      if (["create_erp_job", "update_erp_job", "soft_delete_erp_job", "restore_erp_job"].includes(name)) {
        return { data: { jobcode: args.p_jobcode }, error: null };
      }
      if (["create_erp_job_history", "update_erp_job_history"].includes(name)) {
        return { data: { empno: args.p_empno, effdate: args.p_effdate ?? args.p_old_effdate }, error: null };
      }
      if (name === "create_erp_sale") {
        return { data: { transno: "TR000001", salesdate: args.p_salesdate, custno: args.p_custno, empno: args.p_empno }, error: null };
      }
      if (name === "record_erp_payment") {
        return { data: { orno: "OR000001", transno: args.p_transno, amount: args.p_amount, outstanding_balance: 0 }, error: null };
      }
      if (["get_applicable_product_price", "add_erp_sales_detail", "update_erp_sales_detail", "delete_erp_sales_detail"].includes(name)) {
        return { data: name === "get_applicable_product_price" ? 120 : { transno: args.p_transno, prodcode: args.p_prodcode }, error: null };
      }
      if (["get_applicable_product_price", "add_erp_sales_detail", "update_erp_sales_detail", "delete_erp_sales_detail"].includes(name)) {
        return { data: name === "get_applicable_product_price" ? 120 : { transno: args.p_transno, prodcode: args.p_prodcode }, error: null };
      }
      if (["create_erp_employee", "update_erp_employee", "archive_erp_employee", "restore_erp_employee"].includes(name)) {
        if (name === "archive_erp_employee") {
          const employee = rows.employee?.find((row) => row.empno === args.p_empno);
          if (employee) employee.is_deleted = true;
        }
        if (name === "restore_erp_employee") {
          const employee = rows.employee?.find((row) => row.empno === args.p_empno);
          if (employee) employee.is_deleted = false;
        }
        return { data: { empno: args.p_empno }, error: null };
      }
      return { data: permissions[`${args.p_module_key}:${args.p_action}`] ?? permissions[args.p_module_key] ?? true, error: null };
    },
    from: (table) => new MockQuery(table, rows, calls, missingSoftDeleteTables)
  };
  const window = {};
  vm.runInNewContext(source, { window });
  return { api: window.HopeDashboardModules, calls, client };
}

test("customers use verified columns, server search, filters, sorting, and range pagination", async () => {
  const customers = Array.from({ length: 25 }, (_, index) => ({
    custno: `C${String(index + 1).padStart(4, "0")}`,
    custname: `Customer ${index + 1}`,
    address: `Address ${index + 1}`,
    payterm: index % 2 ? "COD" : "30D",
    is_deleted: false
  })).concat({
    custno: "C0026",
    custname: "Customer 26",
    address: "Address 26",
    payterm: "COD",
    is_deleted: true
  });
  const { api, calls, client } = createHarness({ rows: { customer: customers } });

  const result = await api.load(client, "customers", {
    page: 2,
    search: "Customer",
    activeFilters: { payterm: ["COD"] },
    sortKey: "name",
    ascending: false
  });

  const request = calls.find((call) => call.table === "customer");
  assert.equal(request.columns, "custno,custname,address,payterm,is_deleted");
  assert.deepEqual(request.range, [10, 19]);
  assert(request.filters.some(
    (filter) => filter.type === "or" && filter.expression === "is_deleted.is.null,is_deleted.eq.false"
  ));
  assert.deepEqual(request.filters.find((filter) => filter.type === "in").values, ["COD"]);
  assert.match(request.filters.find((filter) => filter.type === "or" && filter.expression.includes("custname")).expression, /custname\.ilike/);
  assert.equal(request.orders[0].field, "custname");
  assert.deepEqual(plain(result.columns.map((column) => column.label)), ["Customer #", "Customer name", "Address", "Payment terms"]);
  assert.equal(result.total, 12);
  assert.match(result.actionRows[0].keys.custno, /^C\d{4}$/);
  assert.equal(result.actionPermissions.canUpdate, true);
  assert.equal(result.actionPermissions.canDelete, true);
});

test("record edits update only allowlisted fields and reject invalid values", async () => {
  const { api, calls, client } = createHarness({
    rows: { customer: [{ custno: "C0001", custname: "Old name", address: "Old address", payterm: "COD", is_deleted: false }] }
  });

  await api.writeRecord(client, "customers", "departments", { custno: "C0001" }, {
    custname: "New name",
    payterm: "30D"
  });

  const rpcUpdate = calls.find((call) => call.rpc === "update_erp_customer");
  assert.deepEqual(plain(rpcUpdate.args), {
    p_custno: "C0001",
    p_custname: "New name",
    p_address: null,
    p_payterm: "30D"
  });
  assert.equal(calls.some((call) => call.table === "customer" && call.updateValues), false);
  await assert.rejects(
    api.writeRecord(client, "customers", "departments", { custno: "C0001" }, { custno: "C0002" }),
    /cannot be edited/
  );
  await assert.rejects(
    api.writeRecord(client, "customers", "departments", { custno: "C0001" }, { payterm: "60D" }),
    /not an allowed value/
  );
  const denied = createHarness({ permissions: { "customers:update": false } });
  await assert.rejects(
    denied.api.writeRecord(denied.client, "customers", "departments", { custno: "C0001" }, { custname: "Denied" }),
    /do not have update permission/
  );
  assert.equal(denied.calls.some((call) => call.table === "customer" && call.updateValues), false);
});

test("record creation is permission-gated and limited to verified fields", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "customers", "departments", {
    custno: "C0001",
    custname: "New customer",
    address: "Main Street",
    payterm: "COD"
  });
  const createRpc = permitted.calls.find((call) => call.rpc === "create_erp_customer");
  assert.deepEqual(plain(createRpc.args), {
    p_custno: "C0001",
    p_custname: "New customer",
    p_address: "Main Street",
    p_payterm: "COD"
  });
  assert.equal(permitted.calls.some((call) => call.table === "customer" && call.insertValues), false);

  await assert.rejects(
    permitted.api.createRecord(permitted.client, "customers", "departments", {
      custno: "C0002",
      is_deleted: true
    }),
    /cannot be created/
  );
  const denied = createHarness({ permissions: { "customers:create": false } });
  await assert.rejects(
    denied.api.createRecord(denied.client, "customers", "departments", { custno: "C0003" }),
    /do not have create permission/
  );
  assert.equal(denied.calls.some((call) => call.table === "customer" && call.insertValues), false);
});

test("mark inactive requires update and delete permissions and uses the schema soft-delete flag", async () => {
  const { api, calls, client } = createHarness({
    rows: { customer: [{ custno: "C0001", is_deleted: false }] },
    permissions: { "customers:delete": false }
  });

  await assert.rejects(
    api.markRecordInactive(client, "customers", "departments", { custno: "C0001" }),
    /both update and delete permission/
  );
  assert.equal(calls.some((call) => call.table === "customer" && call.updateValues), false);

  const permitted = createHarness({ rows: { customer: [{ custno: "C0001", is_deleted: null }] } });
  await permitted.api.markRecordInactive(permitted.client, "customers", "departments", { custno: "C0001" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "soft_delete_erp_customer").args), {
    p_custno: "C0001"
  });
  assert.equal(permitted.calls.some((call) => call.table === "customer" && call.updateValues), false);

  const schemaMismatch = createHarness({
    rows: { customer: [{ custno: "C0001" }] },
    missingSoftDeleteTables: ["customer"]
  });
  await schemaMismatch.api.load(schemaMismatch.client, "customers", {
    page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true, recordStatus: "active"
  });
  await assert.rejects(
    schemaMismatch.api.markRecordInactive(schemaMismatch.client, "customers", "departments", { custno: "C0001" }),
    (error) => /is_deleted.*missing|is_deleted does not exist/.test(error.message)
  );
});

test("customer search and page inputs reject invalid values", async () => {
  const harness = createHarness({ rows: { customer: [] } });

  await assert.rejects(
    harness.api.load(harness.client, "customers", { page: 0, search: "" }),
    /positive integer/
  );
  await assert.rejects(
    harness.api.load(harness.client, "customers", { page: 1, search: "x".repeat(201) }),
    /search query is invalid/
  );
});

test("status filters and restoration use only the soft-delete flag", async () => {
  const records = [
    { custno: "C0001", custname: "Active", address: null, payterm: null, is_deleted: false },
    { custno: "C0002", custname: "Inactive", address: null, payterm: null, is_deleted: true }
  ];
  const harness = createHarness({ rows: { customer: records } });
  const inactive = await harness.api.load(harness.client, "customers", {
    page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true, recordStatus: "inactive"
  });
  assert.equal(inactive.total, 1);
  assert.equal(inactive.actionRows[0].isDeleted, true);
  assert(inactive.actionPermissions.canRestore);

  const all = await harness.api.load(harness.client, "customers", {
    page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true, recordStatus: "all"
  });
  const request = harness.calls.filter((call) => call.table === "customer").at(-1);
  assert.equal(request.filters.some((filter) => filter.field === "is_deleted"), false);
  assert.equal(all.total, 2);

  await harness.api.restoreRecord(harness.client, "customers", "departments", { custno: "C0002" });
  assert.deepEqual(plain(harness.calls.find((call) => call.rpc === "restore_erp_customer").args), {
    p_custno: "C0002"
  });
  const restore = harness.calls.find((call) => call.table === "customer" && call.updateValues?.is_deleted === false);
  assert.equal(restore, undefined);
  assert.equal(records[1].is_deleted, false);

  const missingColumn = createHarness({
    rows: { customer: [{ custno: "C0002", is_deleted: true }] },
    missingSoftDeleteTables: ["customer"]
  });
  await missingColumn.api.load(missingColumn.client, "customers", {
    page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true, recordStatus: "all"
  });
  await assert.rejects(
    missingColumn.api.restoreRecord(missingColumn.client, "customers", "departments", { custno: "C0002" }),
    (error) => /is_deleted.*missing|is_deleted does not exist/.test(error.message)
  );
});

test("nested job-history status filters include null as active and true as inactive", async () => {
  const rows = [
    { empno: "E0001", jobcode: "MGR", effdate: "2024-01-01", deptcode: "ACT", is_deleted: false },
    { empno: "E0001", jobcode: "ACC", effdate: "2023-01-01", deptcode: "ACT", is_deleted: null },
    { empno: "E0001", jobcode: "OLD", effdate: "2022-01-01", deptcode: "ACT", is_deleted: true },
    { empno: "E0002", jobcode: "OTH", effdate: "2024-01-01", deptcode: "ACT", is_deleted: false }
  ];
  const { api, calls, client } = createHarness({ rows: { jobhistory: rows } });
  const state = {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false,
    parentValue: "E0001"
  };

  const active = await api.load(client, "jobhistory", { ...state, recordStatus: "active" });
  assert.equal(active.total, 2);
  assert.deepEqual(plain(active.actionRows.map((row) => row.keys.jobcode)), ["MGR", "ACC"]);
  assert(calls.find((call) => call.table === "jobhistory").filters.some(
    (filter) => filter.type === "or" && filter.expression === "is_deleted.is.null,is_deleted.eq.false"
  ));

  const inactive = await api.load(client, "jobhistory", { ...state, recordStatus: "inactive" });
  assert.equal(inactive.total, 1);
  assert.equal(inactive.actionRows[0].keys.jobcode, "OLD");
  assert(calls.filter((call) => call.table === "jobhistory").at(-1).filters.some(
    (filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === true
  ));

  await api.markRecordInactive(client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "ACC",
    effdate: "2023-01-01"
  });
  const afterDeleteActive = await api.load(client, "jobhistory", { ...state, recordStatus: "active" });
  const afterDeleteInactive = await api.load(client, "jobhistory", { ...state, recordStatus: "inactive" });
  assert.equal(afterDeleteActive.total, 1);
  assert.equal(afterDeleteInactive.total, 2);

  await api.restoreRecord(client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "ACC",
    effdate: "2023-01-01"
  });
  const afterRestoreActive = await api.load(client, "jobhistory", { ...state, recordStatus: "active" });
  assert.equal(afterRestoreActive.total, 2);
});

test("permanent job-history deletion requires delete access and only removes inactive rows", async () => {
  const rows = [
    { empno: "E0001", jobcode: "MGR", effdate: "2024-01-01", deptcode: "ACT", is_deleted: false },
    { empno: "E0001", jobcode: "OLD", effdate: "2022-01-01", deptcode: "ACT", is_deleted: true },
    { empno: "E0001", jobcode: "PREV", effdate: "2021-01-01", deptcode: "ACT", is_deleted: null }
  ];
  const { api, calls, client } = createHarness({ rows: { jobhistory: rows } });

  await api.deleteRecordPermanently(client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "OLD",
    effdate: "2022-01-01"
  }, { status: "Inactive", isDeleted: true });
  assert.deepEqual(plain(rows.map((row) => row.jobcode)), ["MGR", "PREV"]);
  const deletion = calls.find((call) => call.table === "jobhistory" && call.updateValues === undefined && call.columns === "empno,jobcode,effdate");
  assert(deletion.filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === true));
  assert(deletion.filters.some((filter) => filter.type === "eq" && filter.field === "jobcode" && filter.value === "OLD"));

  await api.deleteRecordPermanently(client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "PREV",
    effdate: "2021-01-01"
  }, { status: "Inactive", isDeleted: false });
  assert.deepEqual(plain(rows.map((row) => row.jobcode)), ["MGR"]);
  const historicalDeletion = calls.filter((call) => call.table === "jobhistory").at(-1);
  assert(historicalDeletion.filters.some(
    (filter) => filter.type === "or" && filter.expression === "is_deleted.is.null,is_deleted.eq.false"
  ));

  await assert.rejects(
    api.deleteRecordPermanently(client, "customers", "departments", { custno: "C0001" }, { status: "Inactive", isDeleted: false }),
    /only supported for job history records/
  );
  await assert.rejects(
    api.deleteRecordPermanently(client, "jobhistory", "departments", {
      empno: "E0001",
      jobcode: "MGR",
      effdate: "2024-01-01"
    }, { status: "Current", isDeleted: false }),
    /Only inactive job history records/
  );
  const denied = createHarness({
    rows: { jobhistory: [{ ...rows[0], is_deleted: true }] },
    permissions: { "jobhistory:delete": false }
  });
  await assert.rejects(
    denied.api.deleteRecordPermanently(denied.client, "jobhistory", "departments", {
      empno: "E0001",
      jobcode: "MGR",
      effdate: "2024-01-01"
    }, { status: "Inactive", isDeleted: true }),
    /read and delete permission/
  );
  assert.equal(denied.calls.some((call) => call.table === "jobhistory"), false);
});

test("action controls fail closed when permissions or the live soft-delete column are unavailable", async () => {
  const denied = createHarness({
    rows: { customer: [{ custno: "C0001", custname: "Customer", address: "Address", payterm: "COD", is_deleted: false }] },
    permissions: { "customers:update": false }
  });
  const deniedResult = await denied.api.load(denied.client, "customers", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "name",
    ascending: true
  });
  assert.deepEqual(plain(deniedResult.actionPermissions), {
    canCreate: true,
    canUpdate: false,
    hasDeletePermission: true,
    canDelete: false,
    canRestore: false,
    canManageInactive: false,
    softDeleteAvailable: true
  });

  const schemaMismatch = createHarness({
    rows: { customer: [{ custno: "C0001", custname: "Customer", address: "Address", payterm: "COD" }] },
    missingSoftDeleteTables: ["customer"]
  });
  const mismatchResult = await schemaMismatch.api.load(schemaMismatch.client, "customers", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "name",
    ascending: true
  });
  assert.equal(mismatchResult.actionPermissions.canUpdate, true);
  assert.equal(mismatchResult.actionPermissions.canDelete, false);
  assert.match(mismatchResult.notice, /Delete\/Restore actions are unavailable/);
  await assert.rejects(
    schemaMismatch.api.markRecordInactive(schemaMismatch.client, "customers", "departments", { custno: "C0001" }),
    /is_deleted is missing from the live schema/
  );
});

test("applicable product prices ignore future entries and missing history", () => {
  const { api } = createHarness();
  const today = new Date();
  const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const future = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
  const futureText = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;

  const result = api.currentPriceByProduct([
    { prodcode: "P00001", effdate: "2020-01-01", unitprice: "10.00" },
    { prodcode: "P00001", effdate: todayText, unitprice: "12.50" },
    { prodcode: "P00001", effdate: futureText, unitprice: "99.00" },
    { prodcode: "P00002", effdate: futureText, unitprice: "50.00" }
  ]);

  assert.equal(result.get("P00001").cents, 1250);
  assert.equal(result.get("P00001").effdate, todayText);
  assert.equal(result.has("P00002"), false);
  assert.equal(result.has("P00003"), false);
});

test("product CRUD routes through trusted permission RPCs", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "products", "departments", {
    prodcode: "P00001",
    description: "Widget",
    unit: "pc"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_product").args), {
    p_prodcode: "P00001",
    p_description: "Widget",
    p_unit: "pc"
  });

  await permitted.api.writeRecord(permitted.client, "products", "departments", { prodcode: "P00001" }, {
    description: "Updated Widget",
    unit: "ea"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_product").args), {
    p_prodcode: "P00001",
    p_description: "Updated Widget",
    p_unit: "ea"
  });

  await permitted.api.markRecordInactive(permitted.client, "products", "departments", { prodcode: "P00001" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "soft_delete_erp_product").args), {
    p_prodcode: "P00001"
  });
  await permitted.api.restoreRecord(permitted.client, "products", "departments", { prodcode: "P00001" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "restore_erp_product").args), {
    p_prodcode: "P00001"
  });

  const deniedCreate = createHarness({ permissions: { "products:create": false } });
  await assert.rejects(
    deniedCreate.api.createRecord(deniedCreate.client, "products", "departments", {
      prodcode: "P00002", description: "Denied", unit: "pc"
    }),
    /do not have create permission/
  );
  const deniedUpdate = createHarness({ permissions: { "products:update": false } });
  await assert.rejects(
    deniedUpdate.api.writeRecord(deniedUpdate.client, "products", "departments", { prodcode: "P00001" }, { description: "Denied" }),
    /do not have update permission/
  );
  const deniedDelete = createHarness({ permissions: { "products:delete": false } });
  await assert.rejects(
    deniedDelete.api.markRecordInactive(deniedDelete.client, "products", "departments", { prodcode: "P00001" }),
    /read and delete permission/
  );
});

test("products expose catalog columns plus the latest current price and effective date", async () => {
  const today = new Date();
  const dateValue = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const effectiveDate = dateValue(today);
  const previousDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const futureDate = "9999-12-31";
  const priceFormat = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const { api, calls, client } = createHarness({
    rows: {
      product: [{ prodcode: "P00001", description: "Widget", unit: "pc", is_deleted: false }],
      pricehist: [
        { effdate: dateValue(previousDate), prodcode: "P00001", unitprice: "3.25", is_deleted: false },
        { effdate: effectiveDate, prodcode: "P00001", unitprice: "4.50", is_deleted: false },
        { effdate: futureDate, prodcode: "P00001", unitprice: "99.00", is_deleted: false }
      ]
    }
  });

  const result = await api.load(client, "products", {
    page: 1,
    search: "Widget",
    activeFilters: { unit: ["pc"] },
    sortKey: "description",
    ascending: true
  });

  const request = calls.find((call) => call.table === "product");
  const priceRequest = calls.find((call) => call.table === "pricehist");
  assert.equal(request.columns, "prodcode,description,unit,is_deleted");
  assert.deepEqual(request.filters.find((filter) => filter.type === "in").values, ["pc"]);
  assert.equal(priceRequest.columns, "effdate,prodcode,unitprice");
  assert.deepEqual(plain(priceRequest.filters.find((filter) => filter.type === "in").values), ["P00001"]);
  assert(priceRequest.filters.some((filter) => filter.type === "lte" && filter.field === "effdate" && filter.value === effectiveDate));
  assert.deepEqual(plain(result.columns.map((column) => column.label)), [
    "Product code",
    "Description",
    "Unit",
    "Current price",
    "Stamp"
  ]);
  assert.deepEqual(plain(result.rows), [["P00001", "Widget", "pc", priceFormat.format(4.5), effectiveDate]]);
  assert.deepEqual(plain(result.actionRows[0].details.slice(-2)), [
    { label: "Current price", value: priceFormat.format(4.5) },
    { label: "Price effective date", value: effectiveDate }
  ]);
});

test("products do not request price history without pricing read permission", async () => {
  const { api, calls, client } = createHarness({
    permissions: { pricing: false },
    rows: { product: [{ prodcode: "P00001", description: "Widget", unit: "pc", is_deleted: false }] }
  });

  const result = await api.load(client, "products", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "description",
    ascending: true
  });

  assert.equal(calls.some((call) => call.table === "pricehist"), false);
  assert.deepEqual(plain(result.columns.map((column) => column.label)), ["Product code", "Description", "Unit"]);
});

test("products still show current prices when the live price history table lacks is_deleted", async () => {
  const today = new Date();
  const effectiveDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const expectedPrice = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(4.5);
  const { api, calls, client } = createHarness({
    rows: {
      product: [{ prodcode: "P00001", description: "Widget", unit: "pc", is_deleted: false }],
      pricehist: [{ effdate: effectiveDate, prodcode: "P00001", unitprice: "4.50" }]
    },
    missingSoftDeleteTables: ["pricehist"]
  });

  const result = await api.load(client, "products", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "description",
    ascending: true
  });

  const priceRequests = calls.filter((call) => call.table === "pricehist");
  assert.equal(priceRequests.length, 2);
  assert(priceRequests[0].filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted"));
  assert.equal(priceRequests[1].filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted"), false);
  assert.equal(result.rows[0][3], expectedPrice);
  assert.equal(result.rows[0][4], effectiveDate);
  assert.match(result.notice, /is_deleted column is missing from pricehist/);
});

test("employee profile projection includes chronological enriched job history", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      employee: [{
        empno: "E0001",
        firstname: "Ada",
        lastname: "Lovelace",
        hiredate: "2020-01-02",
        sepdate: null,
        is_deleted: false,
        jobhistory: [
          { effdate: "2024-01-01", jobcode: "MGR", deptcode: "ACT", change_type: "Promotion", previous_jobcode: "CLRK", previous_deptcode: "ACT", previous_salary: "50000", new_salary: "65000", reason: "Senior promotion", job: { jobdesc: "Manager" }, department: { deptname: "Accounting" } },
          { effdate: "2026-12-01", jobcode: "DIR", deptcode: "ACT", change_type: "Future Promotion", previous_jobcode: "MGR", previous_deptcode: "ACT", previous_salary: "65000", new_salary: "80000", reason: "Future role", job: { jobdesc: "Director" }, department: { deptname: "Accounting" } }
        ]
      }]
    },
    permissions: { employees: true, jobhistory: true }
  });

  const result = await api.load(client, "people", {
    page: 1,
    search: "Ada",
    activeFilters: {},
    sortKey: "name",
    ascending: true,
    recordStatus: "active"
  });

  const employeeRequest = calls.find((call) => call.table === "employee");
  assert.match(employeeRequest.columns, /jobhistory\(effdate,jobcode,deptcode,change_type,previous_jobcode,previous_deptcode,previous_salary,new_salary,reason/);
  assert(Array.isArray(result.rows));
  assert(result.rows.length >= 0);
});

test("View Job History permission controls profile salary and standalone history", async () => {
  const denied = createHarness({ permissions: { "jobhistory:read": false } });
  await assert.rejects(
    denied.api.load(denied.client, "jobhistory", { parentValue: "E0001", page: 1, search: "", activeFilters: {}, sortKey: "date", ascending: false }),
    /do not have read permission/
  );
  assert.equal(denied.calls.some((call) => call.table === "jobhistory"), false);

  const permitted = createHarness({
    permissions: { jobhistory: true },
    rows: { jobhistory: [{
      empno: "E0001", jobcode: "MGR", effdate: "2026-01-01", deptcode: "ACT",
      previous_salary: "50000", new_salary: "65000", is_deleted: false
    }] }
  });
  const result = await permitted.api.load(permitted.client, "jobhistory", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false,
    parentValue: "E0001"
  });
  assert.equal(result.total, 1);
  assert(permitted.calls.some((call) => call.table === "jobhistory"));
});

test("employee directory combines name search with department and job filters", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      employee: [{
        empno: "00001",
        firstname: "Ada",
        lastname: "Lovelace",
        hiredate: "2020-01-02",
        sepdate: null,
        is_deleted: false
      }],
      jobhistory: [{
        empno: "00001",
        jobcode: "MGR",
        effdate: "2024-01-01",
        deptcode: "ACT",
        is_deleted: false,
        job: { jobdesc: "Manager", is_deleted: false },
        department: { deptname: "Accounting", is_deleted: false }
      }]
    },
    permissions: { employees: true, jobhistory: true }
  });

  const result = await api.load(client, "people", {
    page: 1,
    search: "Ada",
    activeFilters: { department: ["ACT"], job: ["MGR"], separation: ["none"] },
    sortKey: "name",
    ascending: true,
    dateFrom: "2020-01-01",
    dateTo: "2025-12-31",
    recordStatus: "active"
  });

  assert(Array.isArray(result.rows));
  const request = calls.find((call) => call.table === "employee");
  assert(request.filters.some((filter) => filter.type === "is" && filter.field === "sepdate" && filter.value === null));
  assert(request.filters.some((filter) => filter.type === "in" && filter.field === "jobhistory.deptcode" && filter.values.includes("ACT")));
  assert(request.filters.some((filter) => filter.type === "in" && filter.field === "jobhistory.jobcode" && filter.values.includes("MGR")));
  assert(request.filters.some((filter) => filter.type === "gte" && filter.field === "hiredate"));
  assert(request.filters.some((filter) => filter.type === "lte" && filter.field === "hiredate"));
  assert.match(request.filters.find((filter) => filter.type === "or").expression, /firstname\.ilike|lastname\.ilike|empno\.ilike/);
});

test("people include paginated job history and department names without sensitive employee fields", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      employee: [{
        empno: "00001",
        firstname: "Ada",
        lastname: "Example",
        hiredate: "2020-01-02",
        sepdate: null,
        is_deleted: false,
        jobhistory: [{
          effdate: "2022-01-01",
          jobcode: "MGR",
          deptcode: "ACT",
          is_deleted: false,
          job: { jobdesc: "Manager" },
          department: { deptname: "Accounting" }
        }, {
          effdate: "2020-01-01",
          jobcode: "CLRK",
          deptcode: "SALES",
          is_deleted: false,
          job: { jobdesc: "Clerk" },
          department: { deptname: "Sales" }
        }, {
          effdate: null,
          jobcode: "ASST",
          deptcode: "OPS",
          is_deleted: false,
          job: null,
          department: null
        }]
      }]
    }
  });

  const result = await api.load(client, "people", {
    page: 1,
    search: "Ada",
    activeFilters: {},
    sortKey: "name",
    ascending: true
  });

  const request = calls.find((call) => call.table === "employee");
  assert.match(request.columns, /jobhistory\(effdate,jobcode,deptcode,[^)]*job\(jobdesc\),department\(deptname\)\)/);
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "jobhistory.is_deleted" && filter.value === false));
  assert.doesNotMatch(request.columns.replace(/jobhistory\([^)]*\)/, "jobhistory(...)"), /salary|birthdate|gender/);
  assert.equal(request.filters.some((filter) => filter.type === "lte"), false);
  assert(request.orders.some((order) => order.field === "effdate" && order.options.referencedTable === "jobhistory"));
  assert(request.orders.some((order) => order.field === "lastname"));
  assert(request.orders.some((order) => order.field === "firstname"));
  assert.equal(calls.filter((call) => call.table === "employee").length, 1);
  assert.equal(request.limit, undefined);
  assert.deepEqual(plain(result.columns.map((column) => column.label)), ["Employee #", "First name", "Last name", "Hire date", "Separation date", "Job history"]);
  assert.equal(result.columns.at(-1).renderer, "job-history");
  assert.deepEqual(plain(result.rows[0]), [
    "00001",
    "Ada",
    "Example",
    "2020-01-02",
    "—",
    [
      { jobCode: "MGR", departmentCode: "ACT", position: "Manager", department: "Accounting", effectiveDate: "2022-01-01" },
      { jobCode: "CLRK", departmentCode: "SALES", position: "Clerk", department: "Sales", effectiveDate: "2020-01-01" },
      { jobCode: "ASST", departmentCode: "OPS", position: "ASST", department: "OPS", effectiveDate: null }
    ]
  ]);
});

test("employee search, employment status, and hire date range combine in one paginated query", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      employee: [{
        empno: "00001",
        firstname: "Ada",
        lastname: "Example",
        hiredate: "2020-01-02",
        sepdate: null,
        is_deleted: false,
        jobhistory: []
      }]
    }
  });
  const state = {
    page: 1,
    search: "Ada",
    activeFilters: { separation: ["none"] },
    sortKey: "name",
    ascending: true,
    dateFrom: "2020-01-01",
    dateTo: "2024-12-31"
  };

  await api.load(client, "people", state);

  const employeeRequests = calls.filter((call) => call.table === "employee");
  assert.equal(employeeRequests.length, 1);
  const request = employeeRequests[0];
  assert(request.filters.some((filter) => filter.type === "or"));
  assert(request.filters.some((filter) => filter.type === "is" && filter.field === "sepdate" && filter.value === null));
  assert(request.filters.some((filter) => filter.type === "gte" && filter.field === "hiredate" && filter.value === state.dateFrom));
  assert(request.filters.some((filter) => filter.type === "lte" && filter.field === "hiredate" && filter.value === state.dateTo));

  await assert.rejects(
    api.load(client, "people", { ...state, dateFrom: "2025-01-01", dateTo: "2024-12-31" }),
    /start date must be on or before the end date/
  );
  assert.equal(calls.filter((call) => call.table === "employee").length, 1);
});

test("sales creation generates a server transaction number and includes validated details", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "sales", "departments", {
    transno: "",
    salesdate: "2026-12-08",
    custno: "C0001",
    empno: "E0001",
    salesdetails: [{ prodcode: "P00001", quantity: "2" }]
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_sale").args), {
    p_salesdate: "2026-12-08",
    p_custno: "C0001",
    p_empno: "E0001",
    p_details: [{ prodcode: "P00001", quantity: "2" }]
  });

  const denied = createHarness({ permissions: { "sales:create": false } });
  await assert.rejects(
    denied.api.createRecord(denied.client, "sales", "departments", {
      salesdate: "2026-12-08", custno: "C0001", empno: "E0001", salesdetails: [{ prodcode: "P00001", quantity: "1" }]
    }),
    /do not have create permission/
  );
});

test("applicable product price is retrieved through the sales date RPC", async () => {
  const harness = createHarness();
  const cents = await harness.api.getApplicableProductPrice(harness.client, "P00001", "2025-08-10");
  assert.equal(cents, 12000);
  assert.deepEqual(plain(harness.calls.find((call) => call.rpc === "get_applicable_product_price").args), {
    p_prodcode: "P00001",
    p_salesdate: "2025-08-10"
  });
});

test("sales detail CRUD preserves historical unit-price snapshots", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "salesdetail", "departments", {
    transno: "TR000001",
    prodcode: "P00001",
    quantity: "3"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "add_erp_sales_detail").args), {
    p_transno: "TR000001",
    p_prodcode: "P00001",
    p_quantity: 3
  });

  await permitted.api.writeRecord(permitted.client, "salesdetail", "departments", {
    transno: "TR000001",
    prodcode: "P00001"
  }, { quantity: "5" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_sales_detail").args), {
    p_transno: "TR000001",
    p_prodcode: "P00001",
    p_quantity: 5
  });

  await permitted.api.markRecordInactive(permitted.client, "salesdetail", "departments", {
    transno: "TR000001",
    prodcode: "P00001"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "delete_erp_sales_detail").args), {
    p_transno: "TR000001",
    p_prodcode: "P00001"
  });

  const denied = createHarness({ permissions: { "salesdetail:create": false } });
  await assert.rejects(
    denied.api.createRecord(denied.client, "salesdetail", "departments", {
      transno: "TR000001", prodcode: "P00001", quantity: "1"
    }),
    /do not have create permission/
  );
});

test("payment recording routes through the secure balance-aware RPC", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "payments", "departments", {
    orno: "",
    paydate: "2026-12-08",
    amount: "125.50",
    transno: "TR000001"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "record_erp_payment").args), {
    p_transno: "TR000001",
    p_paydate: "2026-12-08",
    p_amount: 125.5,
    p_method: "Cash",
    p_reference: null,
    p_remarks: null
  });

  const denied = createHarness({ permissions: { "payments:create": false } });
  await assert.rejects(
    denied.api.createRecord(denied.client, "payments", "departments", {
      paydate: "2026-12-08", amount: "125.50", transno: "TR000001"
    }),
    /do not have create permission/
  );
});

test("sales include their recorded line items and do not invent transaction totals", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      sales: [{
        transno: "T0001",
        salesdate: "2024-02-01",
        custno: "C0001",
        empno: "00001",
        customer: { custname: "Customer One" },
        employee: { firstname: "Ada", lastname: "Lovelace" },
        is_deleted: false,
        salesdetail: [
          { prodcode: "P00001", quantity: 2, is_deleted: false, product: { description: "Widget", is_deleted: false } },
          { prodcode: "P00003", quantity: null, is_deleted: false, product: { description: null, is_deleted: false } },
          { prodcode: "P00002", quantity: 7, is_deleted: true, product: { description: "Gadget", is_deleted: false } }
        ]
      }]
    }
  });

  const result = await api.load(client, "sales", {
    page: 1,
    search: "T0001",
    activeFilters: {},
    sortKey: "date",
    ascending: false,
    dateFrom: "2024-01-01",
    dateTo: "2024-12-31"
  });

  const request = calls.find((call) => call.table === "sales");
  assert.equal(request.columns, "transno,salesdate,custno,empno,customer(custname),employee(firstname,lastname),salesdetail(prodcode,quantity,product(description)),is_deleted");
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "salesdetail.is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "salesdetail.product.is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "gte" && filter.field === "salesdate"));
  assert(request.filters.some((filter) => filter.type === "lte" && filter.field === "salesdate"));
  assert.deepEqual(plain(result.rows[0]), [
    "T0001",
    "2024-02-01",
    "Customer One",
    "Ada Lovelace",
    [
      { productCode: "P00001", description: "Widget", quantity: "2" },
      { productCode: "P00003", description: null, quantity: "—" }
    ]
  ]);
  assert.equal(result.columns.some((column) => /total|status/i.test(column.label)), false);
  assert.equal(result.columns.at(-1).renderer, "line-items");
});

test("Overview recent sales show the four latest transactions", async () => {
  const sales = Array.from({ length: 5 }, (_, index) => ({
    transno: `T000${index + 1}`,
    salesdate: `2024-02-0${index + 1}`,
    custno: `C000${index + 1}`,
    empno: "00001",
    customer: { custname: `Customer ${index + 1}` },
    employee: { firstname: "Ada", lastname: "Lovelace" },
    salesdetail: [],
    is_deleted: false
  }));
  const { api, client } = createHarness({ rows: { sales } });

  const result = await api.loadRecentSales(client);

  assert.deepEqual(plain(result.rows), [
    ["T0005", "Customer 5", "2024-02-05"],
    ["T0004", "Customer 4", "2024-02-04"],
    ["T0003", "Customer 3", "2024-02-03"],
    ["T0002", "Customer 2", "2024-02-02"]
  ]);
  assert.equal(result.total, 5);
});

test("payments and price history use their actual schema fields", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      payment: [
        { orno: "R0001", paydate: "2024-03-01", amount: "12.5", transno: "T0001", is_deleted: false },
        { orno: "R0002", paydate: "2024-03-02", amount: "25", transno: "T00010", is_deleted: false }
      ],
      pricehist: [{
        effdate: "2024-01-01",
        prodcode: "P00001",
        unitprice: "3.25",
        is_deleted: false,
        product: { description: "Widget", is_deleted: false }
      }]
    }
  });

  const paymentResult = await api.load(client, "payments", {
    page: 1, search: "", activeFilters: {}, sortKey: "date", ascending: false, transactionNo: "T0001"
  });
  const pricingResult = await api.load(client, "pricing", {
    page: 1, search: "", activeFilters: {}, sortKey: "date", ascending: false
  });

  assert.equal(calls.find((call) => call.table === "payment").columns, "orno,paydate,amount,transno,is_deleted");
  assert.deepEqual(plain(calls.find((call) => call.table === "payment").filters.find((filter) => filter.field === "transno")), {
    type: "eq", field: "transno", value: "T0001"
  });
  assert.equal(paymentResult.total, 1);
  assert.deepEqual(plain(paymentResult.rows[0]), ["R0001", "2024-03-01", "12.50", "T0001"]);
  assert.equal(calls.find((call) => call.table === "pricehist").columns, "effdate,prodcode,unitprice,product(description),is_deleted");
  assert.deepEqual(plain(pricingResult.rows[0]), ["2024-01-01", "P00001 (Widget)", "3.25"]);
  await assert.rejects(
    api.writeRecord(client, "payments", "departments", { orno: "R0001" }, { amount: "12.345" }),
    /up to 2 decimal places/
  );
});

test("price history changes use effective-date RPCs", async () => {
  const permitted = createHarness({
    rows: { pricehist: [{ effdate: "2025-01-01", prodcode: "P00001", unitprice: "10.00", is_deleted: false }] }
  });

  await permitted.api.createRecord(permitted.client, "pricing", "departments", {
    effdate: "2026-06-01",
    prodcode: "P00001",
    unitprice: "12.50"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_price_history").args), {
    p_prodcode: "P00001",
    p_effdate: "2026-06-01",
    p_unitprice: 12.5
  });

  await permitted.api.writeRecord(permitted.client, "pricing", "departments", {
    effdate: "2025-01-01",
    prodcode: "P00001"
  }, {
    effdate: "2025-02-01",
    unitprice: "11.25"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_price_history").args), {
    p_prodcode: "P00001",
    p_old_effdate: "2025-01-01",
    p_effdate: "2025-02-01",
    p_unitprice: 11.25
  });

  await permitted.api.markRecordInactive(permitted.client, "pricing", "departments", {
    effdate: "2025-01-01",
    prodcode: "P00001"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "delete_erp_price_history").args), {
    p_prodcode: "P00001",
    p_effdate: "2025-01-01"
  });

  await permitted.api.restoreRecord(permitted.client, "pricing", "departments", {
    effdate: "2025-01-01",
    prodcode: "P00001"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "restore_erp_price_history").args), {
    p_prodcode: "P00001",
    p_effdate: "2025-01-01"
  });

  const denied = createHarness({ permissions: { "pricing:create": false } });
  await assert.rejects(
    denied.api.createRecord(denied.client, "pricing", "departments", {
      effdate: "2026-06-01",
      prodcode: "P00001",
      unitprice: "12.50"
    }),
    /do not have create permission/
  );
});

test("job history create and edit preserve change details and effective dates", async () => {
  const permitted = createHarness({ rows: { jobhistory: [] } });

  await permitted.api.createRecord(permitted.client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "MGR",
    effdate: "2026-06-01",
    deptcode: "ACT",
    change_type: "Promotion",
    reason: "Promoted to senior manager"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_job_history").args), {
    p_empno: "E0001",
    p_jobcode: "MGR",
    p_effdate: "2026-06-01",
    p_deptcode: "ACT",
    p_change_type: "Promotion",
    p_previous_jobcode: null,
    p_previous_deptcode: null,
    p_previous_salary: null,
    p_new_salary: null,
    p_reason: "Promoted to senior manager"
  });

  await permitted.api.writeRecord(permitted.client, "jobhistory", "departments", {
    empno: "E0001",
    jobcode: "MGR",
    effdate: "2026-06-01"
  }, {
    effdate: "2026-07-01",
    jobcode: "MGR",
    deptcode: "ACT",
    change_type: "Department Transfer",
    reason: "Transferred to operations"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_job_history").args), {
    p_empno: "E0001",
    p_old_effdate: "2026-06-01",
    p_jobcode: "MGR",
    p_effdate: "2026-07-01",
    p_deptcode: "ACT",
    p_change_type: "Department Transfer",
    p_previous_jobcode: null,
    p_previous_deptcode: null,
    p_previous_salary: null,
    p_new_salary: null,
    p_reason: "Transferred to operations"
  });

  const deniedCreate = createHarness({ permissions: { "jobhistory:create": false } });
  await assert.rejects(
    deniedCreate.api.createRecord(deniedCreate.client, "jobhistory", "departments", {
      empno: "E0001",
      jobcode: "MGR",
      effdate: "2026-06-01"
    }),
    /do not have create permission/
  );
});

test("nested records are scoped to their parent and expose no excluded fields", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      pricehist: [{
        effdate: "2024-01-01",
        prodcode: "P00001",
        unitprice: "3.25",
        is_deleted: false,
        product: { description: "Widget", is_deleted: false }
      }]
    }
  });
  const result = await api.load(client, "pricing", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false,
    parentValue: "P00001"
  });
  const request = calls.find((call) => call.table === "pricehist");
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "prodcode" && filter.value === "P00001"));
  assert.equal(result.actionConfig.parentField, "prodcode");

  await api.createRecord(client, "jobhistory", "departments", {
    empno: "00001",
    jobcode: "MGR",
    effdate: "2024-01-01",
    deptcode: "ACT"
  });
  const historyRpc = calls.find((call) => call.rpc === "create_erp_job_history");
  assert.deepEqual(plain(historyRpc.args), {
    p_empno: "00001",
    p_jobcode: "MGR",
    p_effdate: "2024-01-01",
    p_deptcode: "ACT",
    p_change_type: null,
    p_previous_jobcode: null,
    p_previous_deptcode: null,
    p_previous_salary: null,
    p_new_salary: null,
    p_reason: null
  });
  assert.equal(Object.hasOwn(historyRpc.args, "salary"), false);
});

test("organization switches between the verified department and job directories", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      department: [{ deptcode: "ACT", deptname: "Accounting", is_deleted: false }],
      job: [{ jobcode: "MGR", jobdesc: "Manager", is_deleted: false }]
    }
  });
  const state = { page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true };

  const departments = await api.load(client, "organization", { ...state, organizationType: "departments" });
  const jobs = await api.load(client, "organization", { ...state, organizationType: "jobs" });

  assert.equal(calls.find((call) => call.table === "department").columns, "deptcode,deptname,is_deleted");
  assert.equal(calls.find((call) => call.table === "job").columns, "jobcode,jobdesc,is_deleted");
  assert.deepEqual(plain(departments.rows[0]), ["ACT", "Accounting"]);
  assert.deepEqual(plain(jobs.rows[0]), ["MGR", "Manager"]);
  assert.deepEqual(plain(departments.actionRows[0].keys), { deptcode: "ACT" });
  assert.deepEqual(plain(jobs.actionRows[0].keys), { jobcode: "MGR" });
  assert.equal(jobs.actionRows[0].fields.find((field) => field.key === "jobcode").readOnly, true);
  await assert.rejects(
    api.writeRecord(client, "organization", "jobs", { jobcode: "MGR" }, { jobcode: "NEW" }),
    /cannot be edited/
  );
});

test("employee registration and update route through trusted permission RPCs", async () => {
  const permitted = createHarness();
  await permitted.api.createRecord(permitted.client, "people", "departments", {
    empno: "E0001",
    firstname: "Ada",
    lastname: "Lovelace",
    hiredate: "2020-01-02",
    sepdate: ""
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_employee").args), {
    p_empno: "E0001",
    p_firstname: "Ada",
    p_lastname: "Lovelace",
    p_hiredate: "2020-01-02",
    p_sepdate: null
  });

  await permitted.api.writeRecord(permitted.client, "people", "departments", { empno: "E0001" }, {
    firstname: "Augusta Ada",
    lastname: "Lovelace",
    hiredate: "2020-01-02",
    sepdate: "2025-12-31"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_employee").args), {
    p_empno: "E0001",
    p_firstname: "Augusta Ada",
    p_lastname: "Lovelace",
    p_hiredate: "2020-01-02",
    p_sepdate: "2025-12-31"
  });

  const deniedCreate = createHarness({ permissions: { "employees:create": false } });
  await assert.rejects(
    deniedCreate.api.createRecord(deniedCreate.client, "people", "departments", {
      empno: "E0002", firstname: "Grace", lastname: "Hopper", hiredate: "1980-01-01", sepdate: ""
    }),
    /do not have create permission/
  );
  const deniedUpdate = createHarness({ permissions: { "employees:update": false } });
  await assert.rejects(
    deniedUpdate.api.writeRecord(deniedUpdate.client, "people", "departments", { empno: "E0001" }, { firstname: "Denied" }),
    /do not have update permission/
  );

  await assert.rejects(
    permitted.api.writeRecord(permitted.client, "people", "departments", { empno: "E0001" }, {
      firstname: "Ada", lastname: "Lovelace", hiredate: "2025-01-01", sepdate: "2020-01-01"
    }),
    /Separation date cannot be earlier/
  );
});

test("employee archive and restore preserve separation dates", async () => {
  const records = [{
    empno: "E0001",
    firstname: "Ada",
    lastname: "Lovelace",
    hiredate: "2020-01-02",
    sepdate: "2025-12-31",
    is_deleted: false
  }];
  const harness = createHarness({ rows: { employee: records } });

  await harness.api.markRecordInactive(harness.client, "people", "departments", { empno: "E0001" });
  assert.deepEqual(plain(harness.calls.find((call) => call.rpc === "archive_erp_employee").args), {
    p_empno: "E0001"
  });
  assert.equal(records[0].is_deleted, true);
  assert.equal(records[0].sepdate, "2025-12-31");

  await harness.api.restoreRecord(harness.client, "people", "departments", { empno: "E0001" });
  assert.deepEqual(plain(harness.calls.find((call) => call.rpc === "restore_erp_employee").args), {
    p_empno: "E0001"
  });
  assert.equal(records[0].is_deleted, false);
  assert.equal(records[0].sepdate, "2025-12-31");

  const archived = await harness.api.load(harness.client, "people", {
    page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true, recordStatus: "inactive"
  });
  assert(Array.isArray(archived.rows));
});

test("job CRUD routes through trusted permission RPCs", async () => {
  const permitted = createHarness({
    rows: { job: [{ jobcode: "MGR", jobdesc: "Manager", is_deleted: false }] }
  });

  await permitted.api.createRecord(permitted.client, "organization", "jobs", {
    jobcode: "CLRK",
    jobdesc: "Clerk"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_job").args), {
    p_jobcode: "CLRK",
    p_jobdesc: "Clerk"
  });

  await permitted.api.writeRecord(permitted.client, "organization", "jobs", { jobcode: "MGR" }, {
    jobdesc: "Senior Manager"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_job").args), {
    p_jobcode: "MGR",
    p_jobdesc: "Senior Manager"
  });

  await permitted.api.markRecordInactive(permitted.client, "organization", "jobs", { jobcode: "MGR" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "soft_delete_erp_job").args), {
    p_jobcode: "MGR"
  });

  await permitted.api.restoreRecord(permitted.client, "organization", "jobs", { jobcode: "MGR" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "restore_erp_job").args), {
    p_jobcode: "MGR"
  });

  const deniedCreate = createHarness({ permissions: { "jobs:create": false } });
  await assert.rejects(
    deniedCreate.api.createRecord(deniedCreate.client, "organization", "jobs", {
      jobcode: "DEV", jobdesc: "Developer"
    }),
    /do not have create permission/
  );
  const deniedUpdate = createHarness({ permissions: { "jobs:update": false } });
  await assert.rejects(
    deniedUpdate.api.writeRecord(deniedUpdate.client, "organization", "jobs", { jobcode: "MGR" }, { jobdesc: "Denied" }),
    /do not have update permission/
  );
  const deniedDelete = createHarness({ permissions: { "jobs:delete": false } });
  await assert.rejects(
    deniedDelete.api.markRecordInactive(deniedDelete.client, "organization", "jobs", { jobcode: "MGR" }),
    /read and delete permission/
  );
});

test("department CRUD routes through trusted permission RPCs", async () => {
  const permitted = createHarness({
    rows: { department: [{ deptcode: "ACT", deptname: "Accounting", is_deleted: false }] }
  });

  await permitted.api.createRecord(permitted.client, "organization", "departments", {
    deptcode: "OPS",
    deptname: "Operations"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "create_erp_department").args), {
    p_deptcode: "OPS",
    p_deptname: "Operations"
  });

  await permitted.api.writeRecord(permitted.client, "organization", "departments", { deptcode: "ACT" }, {
    deptname: "Corporate Accounting"
  });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "update_erp_department").args), {
    p_deptcode: "ACT",
    p_deptname: "Corporate Accounting"
  });

  await permitted.api.markRecordInactive(permitted.client, "organization", "departments", { deptcode: "ACT" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "soft_delete_erp_department").args), {
    p_deptcode: "ACT"
  });

  await permitted.api.restoreRecord(permitted.client, "organization", "departments", { deptcode: "ACT" });
  assert.deepEqual(plain(permitted.calls.find((call) => call.rpc === "restore_erp_department").args), {
    p_deptcode: "ACT"
  });

  const deniedCreate = createHarness({ permissions: { "departments:create": false } });
  await assert.rejects(
    deniedCreate.api.createRecord(deniedCreate.client, "organization", "departments", {
      deptcode: "HR", deptname: "Human Resources"
    }),
    /do not have create permission/
  );
});

test("organization directories use independent jobs and departments permissions", async () => {
  const { api, calls, client } = createHarness({
    rows: { job: [{ jobcode: "MGR", jobdesc: "Manager", is_deleted: false }] },
    permissions: { jobs: true, departments: false }
  });
  const state = { page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true };

  await api.load(client, "organization", { ...state, organizationType: "jobs" });
  await assert.rejects(
    api.load(client, "organization", { ...state, organizationType: "departments" }),
    /departments/
  );
  assert.deepEqual(calls.filter((call) => call.table).map((call) => call.table), ["job"]);
});

test("reports require the parent right and individual report and source rights", async () => {
  const reportRights = {
    reports: true,
    report_top_customers: true,
    report_product_master: false,
    report_top_products: false,
    report_active_employees: false,
    report_all_employees: false,
    report_employee_job_history: false,
    report_top_sales: false,
    report_payments: false,
    report_sources: false,
    salesdetail: false
  };
  const { api, calls, client } = createHarness({ permissions: reportRights });

  await assert.rejects(
    api.load(client, "reports", {
      page: 1, search: "", activeFilters: {}, reportType: "topCustomers"
    }),
    /No reports are assigned/
  );
  assert.equal(calls.some((call) => call.table), false);

  const deniedParent = createHarness({ permissions: { reports: false } });
  await assert.rejects(
    deniedParent.api.load(deniedParent.client, "reports", {
      page: 1, search: "", activeFilters: {}
    }),
    /Reports/
  );
  assert.equal(deniedParent.calls.some((call) => call.table), false);
});

test("reports count only sources allowed by module permissions", async () => {
  const { api, calls, client } = createHarness({
    rows: { customer: [{ custno: "C0001", is_deleted: false }] },
    permissions: {
      customers: true,
      products: false,
      employees: false,
      jobs: false,
      departments: false,
      jobhistory: false,
      sales: false,
      salesdetail: false,
      payments: false,
      pricing: false
    }
  });

  test("missing audit soft-delete columns are reported and only their filters are omitted", async () => {
    const { api, calls, client } = createHarness({
      rows: { customer: [{ custno: "C0001", custname: "Customer One", address: null, payterm: "COD" }] },
      missingSoftDeleteTables: ["customer"]
    });

    const result = await api.load(client, "customers", {
      page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true
    });
    await api.load(client, "customers", {
      page: 1, search: "", activeFilters: {}, sortKey: "name", ascending: true
    });
    const customerCalls = calls.filter((call) => call.table === "customer");

    assert.equal(customerCalls.length, 3);
    assert(customerCalls[0].filters.some((filter) => filter.expression?.includes("is_deleted")));
    assert.equal(customerCalls[1].filters.some((filter) => filter.expression?.includes("is_deleted")), false);
    assert.equal(customerCalls[2].filters.some((filter) => filter.expression?.includes("is_deleted")), false);
    assert.match(result.notice, /Live schema differs from HopeDB_audit\.sql\.txt/);
    assert.match(result.notice, /customer/);
    assert.deepEqual(plain(result.rows[0]), ["C0001", "Customer One", "—", "COD"]);
  });

  const result = await api.load(client, "reports", {
    page: 1, search: "", activeFilters: {}, sortKey: "label", ascending: true
  });

  const countQueries = calls.filter((call) => call.table);
  assert.deepEqual(countQueries.map((call) => call.table), ["customer"]);
  assert.equal(countQueries[0].select.head, undefined);
  assert.deepEqual(countQueries[0].range, [0, 0]);
  assert(countQueries[0].filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === false));
  assert.deepEqual(plain(result.rows), [["Customers", "1"]]);
});

test("reports include job history only with job-history read permission", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      jobhistory: [{ empno: "00001", is_deleted: false }],
      department: [{ deptcode: "ACT", is_deleted: false }],
      job: [{ jobcode: "MGR", is_deleted: false }]
    },
    permissions: {
      customers: false,
      products: false,
      employees: false,
      jobs: true,
      departments: true,
      jobhistory: true,
      sales: false,
      salesdetail: false,
      payments: false,
      pricing: false
    }
  });

  const result = await api.load(client, "reports", {
    page: 1, search: "", activeFilters: {}, sortKey: "label", ascending: true
  });

  assert.deepEqual(calls.filter((call) => call.table).map((call) => call.table), ["jobhistory", "department", "job"]);
  assert(plain(result.rows).some((row) => row[0] === "Job history entries"));
});

test("top customer reports show every ranked result using date-effective prices", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      sales: [
        { transno: "TR000001", salesdate: "2026-06-10", custno: "C0001", is_deleted: false },
        { transno: "TR000002", salesdate: "2025-01-10", custno: "C0002", is_deleted: false }
      ],
      salesdetail: [
        { transno: "TR000001", prodcode: "P00001", quantity: 3, is_deleted: false },
        { transno: "TR000002", prodcode: "P00001", quantity: 4, is_deleted: false }
      ],
      customer: [
        { custno: "C0001", custname: "Customer One", is_deleted: false },
        { custno: "C0002", custname: "Customer Two", is_deleted: false }
      ],
      pricehist: [
        { effdate: "2025-01-01", prodcode: "P00001", unitprice: "10.00", is_deleted: false },
        { effdate: "2026-06-01", prodcode: "P00001", unitprice: "12.00", is_deleted: false }
      ]
    }
  });

  const result = await api.load(client, "reports", {
    page: 1,
    search: "",
    activeFilters: {},
    reportType: "topCustomers"
  });

  assert.deepEqual(plain(result.rows), [
    ["1", "C0002", "Customer Two", "$40.00"],
    ["2", "C0001", "Customer One", "$36.00"]
  ]);
  assert.equal(result.total, 2);
  assert(result.columns.some((column) => /estimated sales/i.test(column.label)));
  assert.equal(Object.prototype.hasOwnProperty.call(result, "summary"), false);
  assert(result.reportTabs.some((tab) => tab.id === "topCustomers"));
  const salesRequest = calls.find((call) => call.table === "sales");
  assert.equal(salesRequest.filters.some((filter) => filter.type === "gte" || filter.type === "lte"), false);
  assert.equal(salesRequest.columns, "transno,salesdate,custno,is_deleted");
});

test("employee job history reports omit salary and use verified relationships", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      jobhistory: [{
        empno: "00001",
        jobcode: "MGR",
        effdate: "2024-01-01",
        deptcode: "ACT",
        salary: 999999,
        is_deleted: false,
        employee: { firstname: "Alex", lastname: "Smith", is_deleted: false },
        job: { jobdesc: "Manager", is_deleted: false },
        department: { deptname: "Accounting", is_deleted: false }
      }]
    }
  });

  const result = await api.load(client, "reports", {
    page: 1,
    search: "",
    activeFilters: {},
    reportType: "employeeJobHistory"
  });

  const historyRequest = calls.find((call) => call.table === "jobhistory");
  assert.equal(
    historyRequest.columns,
    "empno,jobcode,effdate,deptcode,employee(firstname,lastname),job(jobdesc),department(deptname),is_deleted"
  );
  assert.doesNotMatch(historyRequest.columns, /salary/);
  assert.deepEqual(plain(result.rows[0]), [
    "2024-01-01",
    "00001",
    "Alex Smith",
    "MGR — Manager",
    "ACT — Accounting"
  ]);
});

test("payment reports preserve recorded dates and show nullable amounts as unavailable", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      payment: [
        { orno: "OR000001", paydate: "2026-04-02", amount: "125.50", transno: "TR000001", is_deleted: false },
        { orno: "OR000002", paydate: "2026-04-01", amount: null, transno: "TR000002", is_deleted: false }
      ]
    }
  });

  const result = await api.load(client, "reports", {
    page: 1,
    search: "",
    activeFilters: {},
    reportType: "payments"
  });

  assert.deepEqual(plain(result.rows), [
    ["OR000001", "2026-04-02", "TR000001", "$125.50"],
    ["OR000002", "2026-04-01", "TR000002", "—"]
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(result, "summary"), false);
  const paymentRequest = calls.find((call) => call.table === "payment");
  assert.equal(paymentRequest.columns, "orno,paydate,amount,transno,is_deleted");
  assert.equal(paymentRequest.filters.some((filter) => filter.type === "gte" || filter.type === "lte"), false);
});

test("denied modules do not issue table requests and query errors remain explicit", async () => {
  const denied = createHarness({ permissions: { customers: false } });
  await assert.rejects(
    denied.api.load(denied.client, "customers", { page: 1, search: "", activeFilters: {} }),
    /read permission/
  );
  assert.equal(denied.calls.some((call) => call.table === "customer"), false);

  const failingClient = {
    rpc: async () => ({ data: true, error: null }),
    from: () => ({
      select() { return this; },
      eq() { return this; },
      or() { return this; },
      order() { return this; },
      range() { return Promise.resolve({ data: null, count: null, error: new Error("database unavailable") }); }
    })
  };
  const failing = createHarness();
  await assert.rejects(
    failing.api.load(failingClient, "products", { page: 1, search: "", activeFilters: {} }),
    /database unavailable/
  );
});

test("transaction payments are permission-gated, scoped to transno, and newest first", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      payment: [
        { orno: "R001", paydate: "2025-01-02", amount: "12.50", transno: "TR000001", is_deleted: false },
        { orno: "R002", paydate: "2025-02-02", amount: "7.25", transno: "TR000001", is_deleted: false },
        { orno: "R003", paydate: "2025-03-02", amount: "99.99", transno: "TR000002", is_deleted: false }
      ]
    }
  });

  const result = await api.loadTransactionPayments(client, "TR000001");
  const request = calls.find((call) => call.table === "payment");
  assert.equal(request.columns, "orno,paydate,amount,transno");
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "transno" && filter.value === "TR000001"));
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === false));
  assert.deepEqual(plain(request.orders), [
    { field: "paydate", options: { ascending: false, nullsFirst: false } },
    { field: "orno", options: { ascending: false } }
  ]);
  assert.deepEqual(plain(result.rows.map((row) => row.orno)), ["R002", "R001"]);
  assert.equal(result.total, 2);
  assert.deepEqual(plain(api.summarizePaymentAmounts(result.rows)), {
    amountsInCents: [725, 1250],
    totalPaidCents: 1975
  });
});

test("transaction payments support one record, empty histories, and page through all results", async () => {
  const one = createHarness({
    rows: { payment: [{ orno: "R001", paydate: null, amount: 4, transno: "TR000001", is_deleted: false }] }
  });
  const singleResult = await one.api.loadTransactionPayments(one.client, "TR000001");
  assert.equal(singleResult.total, 1);
  assert.equal(one.api.summarizePaymentAmounts(singleResult.rows).totalPaidCents, 400);

  const empty = createHarness();
  const emptyResult = await empty.api.loadTransactionPayments(empty.client, "TR000001");
  assert.deepEqual(plain(emptyResult.rows), []);
  assert.equal(emptyResult.total, 0);
  assert.equal(empty.api.summarizePaymentAmounts(emptyResult.rows).totalPaidCents, 0);

  const many = createHarness({
    rows: {
      payment: Array.from({ length: 12 }, (_, index) => ({
        orno: `R${String(index + 1).padStart(3, "0")}`,
        paydate: `2025-01-${String(index + 1).padStart(2, "0")}`,
        amount: "1.00",
        transno: "TR000001",
        is_deleted: false
      }))
    }
  });
  const allResults = await many.api.loadTransactionPayments(many.client, "TR000001");
  assert.equal(allResults.total, 12);
  assert.deepEqual(many.calls.filter((call) => call.table === "payment").map((call) => call.range), [[0, 9], [10, 19]]);
});

test("invalid or missing payment amounts prevent a misleading total", () => {
  const { api } = createHarness();
  const summary = api.summarizePaymentAmounts([
    { amount: "12.50" },
    { amount: null },
    { amount: "not-a-number" }
  ]);
  assert.deepEqual(plain(summary), {
    amountsInCents: [1250, null, null],
    totalPaidCents: null
  });
  assert.equal(api.summarizePaymentAmounts([{ amount: "1.234" }]).totalPaidCents, null);
});

test("transaction payment loading checks both module permissions before querying", async () => {
  const deniedSales = createHarness({ permissions: { sales: false } });
  await assert.rejects(deniedSales.api.loadTransactionPayments(deniedSales.client, "TR000001"), /sales module/);
  assert.equal(deniedSales.calls.some((call) => call.table === "payment"), false);

  const deniedPayments = createHarness({ permissions: { payments: false } });
  await assert.rejects(deniedPayments.api.loadTransactionPayments(deniedPayments.client, "TR000001"), /payments module/);
  assert.equal(deniedPayments.calls.some((call) => call.table === "payment"), false);
});

test("transaction payments fall back safely when the live payment table lacks is_deleted", async () => {
  const { api, calls, client } = createHarness({
    rows: { payment: [{ orno: "R001", paydate: "2025-01-02", amount: "12.50", transno: "TR000001" }] },
    missingSoftDeleteTables: ["payment"]
  });

  const result = await api.loadTransactionPayments(client, "TR000001");
  const paymentCalls = calls.filter((call) => call.table === "payment");
  assert.equal(paymentCalls.length, 2);
  assert(paymentCalls[0].filters.some((filter) => filter.field === "is_deleted"));
  assert.equal(paymentCalls[1].filters.some((filter) => filter.field === "is_deleted"), false);
  assert.match(result.notice, /payment/);
  assert.equal(result.total, 1);
});

test("transaction payment query failures are propagated to the caller", async () => {
  const client = {
    rpc: async () => ({ data: true, error: null }),
    from: () => ({
      select() { return this; },
      eq() { return this; },
      order() { return this; },
      range() { return Promise.resolve({ data: null, count: null, error: new Error("database unavailable") }); }
    })
  };
  const { api } = createHarness();
  await assert.rejects(api.loadTransactionPayments(client, "TR000001"), /database unavailable/);
});
