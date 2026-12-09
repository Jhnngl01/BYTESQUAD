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
  constructor(table, rows, calls, missingSoftDeleteTables, missingColumns) {
    this.table = table;
    this.rows = rows[table] ?? [];
    this.calls = calls;
    this.missingSoftDeleteTables = missingSoftDeleteTables;
    this.missingColumns = missingColumns;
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

    const selectedColumns = String(this.options.columns ?? "");
    if (
      this.missingColumns.includes("salesdetail.unitprice")
      && selectedColumns.includes("salesdetail(prodcode,quantity,unitprice,")
    ) {
      return Promise.resolve({
        data: null,
        count: null,
        error: { code: "42703", message: "column salesdetail_1.unitprice does not exist" }
      }).then(resolve, reject);
    }
    if (this.missingColumns.includes("sales.payterm") && selectedColumns.includes(",payterm,")) {
      return Promise.resolve({
        data: null,
        count: null,
        error: { code: "42703", message: "column sales.payterm does not exist" }
      }).then(resolve, reject);
    }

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

function createHarness({ rows = {}, permissions = {}, missingSoftDeleteTables = [], missingColumns = [] } = {}) {
  const calls = [];
  const client = {
    rpc: async (name, args) => {
      calls.push({ rpc: name, args });
      return { data: permissions[`${args.p_module_key}:${args.p_action}`] ?? permissions[args.p_module_key] ?? true, error: null };
    },
    from: (table) => new MockQuery(table, rows, calls, missingSoftDeleteTables, missingColumns)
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

  const update = calls.find((call) => call.table === "customer" && call.updateValues);
  assert.deepEqual(plain(update.updateValues), { custname: "New name", payterm: "30D" });
  assert(update.filters.some((filter) => filter.type === "eq" && filter.field === "custno" && filter.value === "C0001"));
  assert(update.filters.some(
    (filter) => filter.type === "or" && filter.expression === "is_deleted.is.null,is_deleted.eq.false"
  ));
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
  const insert = permitted.calls.find((call) => call.table === "customer" && call.insertValues);
  assert.deepEqual(plain(insert.insertValues), {
    custno: "C0001",
    custname: "New customer",
    address: "Main Street",
    payterm: "COD"
  });
  assert.equal(permitted.calls.some((call) => call.rpc && call.args.p_action === "create"), true);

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
  const update = permitted.calls.find((call) => call.table === "customer" && call.updateValues);
  assert.deepEqual(plain(update.updateValues), { is_deleted: true });

  const schemaMismatch = createHarness({
    rows: { customer: [{ custno: "C0001" }] },
    missingSoftDeleteTables: ["customer"]
  });
  await assert.rejects(
    schemaMismatch.api.markRecordInactive(schemaMismatch.client, "customers", "departments", { custno: "C0001" }),
    (error) => /is_deleted does not exist/.test(error.message)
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
  const restore = harness.calls.find((call) => call.table === "customer" && call.updateValues?.is_deleted === false);
  assert.deepEqual(plain(restore.updateValues), { is_deleted: false });
  assert(restore.filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === true));
  assert.equal(records[1].is_deleted, false);

  const missingColumn = createHarness({
    rows: { customer: [{ custno: "C0002", is_deleted: true }] },
    missingSoftDeleteTables: ["customer"]
  });
  await assert.rejects(
    missingColumn.api.restoreRecord(missingColumn.client, "customers", "departments", { custno: "C0002" }),
    (error) => /is_deleted does not exist/.test(error.message)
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
  assert.match(request.columns, /jobhistory\(effdate,jobcode,deptcode,job\(jobdesc\),department\(deptname\)\)/);
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "jobhistory.is_deleted" && filter.value === false));
  assert.doesNotMatch(request.columns, /salary|birthdate|gender/);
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

test("sales show recorded totals and mockup values when legacy details are incomplete", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      sales: [{
        transno: "HM000001",
        salesdate: "2024-02-01",
        custno: "C0001",
        empno: null,
        payterm: "COD",
        customer: { custname: "Customer One" },
        employee: null,
        is_deleted: false,
        salesdetail: [
          { prodcode: "P00001", quantity: 2, unitprice: "12.50", is_deleted: false, product: { description: "Widget", is_deleted: false } },
          { prodcode: "P00003", quantity: null, unitprice: null, is_deleted: false, product: { description: null, is_deleted: false } },
          { prodcode: "P00002", quantity: 7, is_deleted: true, product: { description: "Gadget", is_deleted: false } }
        ]
      }]
    }
  });

  const result = await api.load(client, "sales", {
    page: 1,
    search: "HM000001",
    activeFilters: {},
    sortKey: "date",
    ascending: false,
    dateFrom: "2024-01-01",
    dateTo: "2024-12-31"
  });

  const request = calls.find((call) => call.table === "sales");
  assert.equal(request.columns, "transno,salesdate,custno,empno,payterm,customer(custname,payterm),employee(firstname,lastname),salesdetail(prodcode,quantity,unitprice,product(description)),is_deleted");
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "salesdetail.is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "eq" && filter.field === "salesdetail.product.is_deleted" && filter.value === false));
  assert(request.filters.some((filter) => filter.type === "gte" && filter.field === "salesdate"));
  assert(request.filters.some((filter) => filter.type === "lte" && filter.field === "salesdate"));
  assert.equal(result.rows[0][0], "HM000001");
  assert.equal(result.rows[0][4], "COD");
  assert.equal(result.rows[0][5], "Storefront order");
  assert.equal(result.rows[0][6], "$25.00");
  assert.deepEqual(plain(result.rows[0][7]), [
    { productCode: "P00001", description: "Widget", quantity: "2", unitPrice: "Recorded 12.50", lineTotal: "Recorded 25.00" },
    { productCode: "P00003", description: null, quantity: "—", unitPrice: "Mockup 25.00", lineTotal: "Mockup 0.00" }
  ]);
  assert.equal(result.columns.some((column) => column.label === "Sales total"), true);
  assert.equal(result.columns.at(-1).renderer, "line-items");
  assert.doesNotMatch(result.notice, /recorded unit prices|payment terms/i);
});

test("sales remain visible when storefront-only snapshot columns are absent", async () => {
  const { api, calls, client } = createHarness({
    rows: {
      sales: [{
        transno: "TR000001",
        salesdate: "2026-12-01",
        custno: "C0001",
        empno: "E0001",
        is_deleted: false,
        customer: { custname: "Customer One", payterm: "30D" },
        employee: { firstname: "Ada", lastname: "Lovelace" },
        salesdetail: [{
          prodcode: "P00001",
          quantity: 2,
          is_deleted: false,
          product: { description: "Widget", is_deleted: false }
        }]
      }]
    },
    missingColumns: ["salesdetail.unitprice", "sales.payterm"]
  });

  const result = await api.load(client, "sales", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false
  });

  const salesRequests = calls.filter((call) => call.table === "sales");
  assert.equal(salesRequests.length, 3);
  assert(salesRequests[0].columns.includes("payterm"));
  assert(salesRequests[0].columns.includes("unitprice"));
  assert(salesRequests[1].columns.includes(",payterm,"));
  assert.equal(salesRequests[1].columns.includes("unitprice"), false);
  assert.equal(salesRequests[2].columns.includes(",payterm,"), false);
  assert.equal(salesRequests[2].columns.includes("unitprice"), false);
  assert.equal(result.rows[0][0], "TR000001");
  assert.equal(result.rows[0][4], "30D");
  assert.equal(result.rows[0][5], "Storefront order");
  assert.equal(result.rows[0][6], "$50.00");
  assert.deepEqual(plain(result.rows[0][7]), [{
    productCode: "P00001",
    description: "Widget",
    quantity: "2",
    unitPrice: "Mockup 25.00",
    lineTotal: "Mockup 50.00"
  }]);
  assert.doesNotMatch(result.notice, /recorded line-item prices|recorded payment terms/i);
});

test("sales use current catalog estimates only when Pricing read access is granted", async () => {
  const sale = {
    transno: "TR000002",
    salesdate: "2026-12-01",
    custno: "C0001",
    empno: "E0001",
    payterm: "30D",
    is_deleted: false,
    customer: { custname: "Customer One" },
    employee: { firstname: "Ada", lastname: "Lovelace" },
    salesdetail: [{
      prodcode: "P00001",
      quantity: 2,
      unitprice: null,
      is_deleted: false,
      product: { description: "Widget", is_deleted: false }
    }]
  };
  const price = {
    effdate: "2024-01-01",
    prodcode: "P00001",
    unitprice: "12.50",
    is_deleted: false
  };
  const allowed = createHarness({ rows: { sales: [sale], pricehist: [price] } });
  const allowedResult = await allowed.api.load(allowed.client, "sales", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false
  });
  assert.equal(allowedResult.rows[0][6], "$25.00");
  assert.deepEqual(plain(allowedResult.rows[0][7]), [{
    productCode: "P00001",
    description: "Widget",
    quantity: "2",
    unitPrice: "Est. 12.50",
    lineTotal: "Est. 25.00"
  }]);
  assert(allowed.calls.some((call) => call.table === "pricehist"));
  assert.doesNotMatch(allowedResult.notice, /recorded unit prices|payment terms/i);

  const denied = createHarness({
    rows: { sales: [sale], pricehist: [price] },
    permissions: { pricing: false }
  });
  const deniedResult = await denied.api.load(denied.client, "sales", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false
  });
  assert.equal(deniedResult.rows[0][6], "$50.00");
  assert.equal(denied.calls.some((call) => call.table === "pricehist"), false);
  assert.doesNotMatch(deniedResult.notice, /Pricing access|recorded unit prices/i);
});

test("sales detail shows permitted unit prices and calculates line totals", async () => {
  const rows = {
    salesdetail: [
      {
        transno: "TR000004",
        prodcode: "P00001",
        quantity: 3,
        unitprice: null,
        is_deleted: false,
        product: { description: "Estimated widget", is_deleted: false }
      },
      {
        transno: "TR000004",
        prodcode: "P00002",
        quantity: 2,
        unitprice: "7.25",
        is_deleted: false,
        product: { description: "Recorded widget", is_deleted: false }
      }
    ],
    pricehist: [{
      effdate: "2024-01-01",
      prodcode: "P00001",
      unitprice: "12.50",
      is_deleted: false
    }]
  };
  const allowed = createHarness({ rows });
  const state = {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "product",
    ascending: true,
    parentValue: "TR000004"
  };
  const result = await allowed.api.load(allowed.client, "salesdetail", state);

  assert.deepEqual(plain(result.rows), [
    ["Estimated widget", "P00001", "3", "$12.50", "$37.50"],
    ["Recorded widget", "P00002", "2", "$7.25", "$14.50"]
  ]);
  assert(allowed.calls.some((call) => call.table === "pricehist"));
  assert(allowed.calls.find((call) => call.table === "salesdetail")
    .filters.some((filter) => filter.type === "eq" && filter.field === "transno" && filter.value === "TR000004"));

  const denied = createHarness({ rows, permissions: { pricing: false } });
  const deniedResult = await denied.api.load(denied.client, "salesdetail", state);
  assert.deepEqual(plain(deniedResult.rows[0].slice(3)), ["—", "—"]);
  assert.equal(denied.calls.some((call) => call.table === "pricehist"), false);
});

test("sales label fully recorded totals as recorded", async () => {
  const { api, client } = createHarness({
    rows: {
      sales: [{
        transno: "TR000003",
        salesdate: "2026-12-01",
        custno: "C0001",
        empno: "E0001",
        payterm: "COD",
        is_deleted: false,
        customer: { custname: "Customer One" },
        employee: { firstname: "Ada", lastname: "Lovelace" },
        salesdetail: [{
          prodcode: "P00001",
          quantity: 2,
          unitprice: "12.50",
          is_deleted: false,
          product: { description: "Widget", is_deleted: false }
        }]
      }]
    }
  });
  const result = await api.load(client, "sales", {
    page: 1,
    search: "",
    activeFilters: {},
    sortKey: "date",
    ascending: false
  });
  assert.equal(result.rows[0][6], "$25.00");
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
  const historyInsert = calls.find((call) => call.table === "jobhistory" && call.insertValues);
  assert.deepEqual(plain(historyInsert.insertValues), {
    empno: "00001",
    jobcode: "MGR",
    effdate: "2024-01-01",
    deptcode: "ACT"
  });
  assert.equal(Object.hasOwn(historyInsert.insertValues, "salary"), false);
  assert.equal(historyInsert.insertValues.deptcode.length <= 4, true);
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
        { transno: "TR000002", salesdate: "2025-01-10", custno: "C0002", is_deleted: false },
        { transno: "HM000003", salesdate: "2026-06-10", custno: "C0003", is_deleted: false }
      ],
      salesdetail: [
        { transno: "TR000001", prodcode: "P00001", quantity: 3, is_deleted: false },
        { transno: "TR000002", prodcode: "P00001", quantity: 4, is_deleted: false },
        { transno: "HM000003", prodcode: "P00001", quantity: 100, is_deleted: false }
      ],
      customer: [
        { custno: "C0001", custname: "Customer One", is_deleted: false },
        { custno: "C0002", custname: "Customer Two", is_deleted: false },
        { custno: "C0003", custname: "Storefront Test Customer", is_deleted: false }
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
        { orno: "OR000002", paydate: "2026-04-01", amount: null, transno: "TR000002", is_deleted: false },
        { orno: "OR000003", paydate: "2026-04-03", amount: "999.00", transno: "HM000003", is_deleted: false }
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

test("module permissions are rechecked after a completed denial", async () => {
  const { api, calls, client } = createHarness();
  let canReadCustomers = false;
  client.rpc = async (name, args) => {
    calls.push({ rpc: name, args });
    return { data: canReadCustomers, error: null };
  };
  const query = { page: 1, search: "", activeFilters: {} };

  await assert.rejects(api.load(client, "customers", query), /read permission/);

  canReadCustomers = true;
  const result = await api.load(client, "customers", query);

  assert.equal(result.total, 0);
  assert.equal(calls.filter((call) =>
    call.rpc === "hope_has_module_permission" && call.args.p_action === "read"
  ).length, 2);
  assert.equal(calls.some((call) => call.table === "customer"), true);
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
