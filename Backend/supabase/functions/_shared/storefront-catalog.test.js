import assert from "node:assert/strict";
import test from "node:test";
import { readPublicCatalog } from "./storefront-catalog.js";

class MockQuery {
  constructor(table, records, calls, failAtOffset = null) {
    this.table = table;
    this.records = records;
    this.calls = calls;
    this.failAtOffset = failAtOffset;
  }

  select(columns) {
    this.columns = columns;
    return this;
  }

  eq(field, value) {
    this.activeFilter = [field, value];
    return this;
  }

  lte(field, value) {
    this.effectiveDateFilter = [field, value];
    return this;
  }

  order(field, options) {
    (this.orders ??= []).push([field, options]);
    return this;
  }

  range(start, end) {
    this.rangeValues = [start, end];
    return this;
  }

  then(resolve, reject) {
    this.calls.push({
      table: this.table,
      columns: this.columns,
      activeFilter: this.activeFilter,
      effectiveDateFilter: this.effectiveDateFilter,
      orders: this.orders,
      range: this.rangeValues
    });
    const [start, end] = this.rangeValues;
    if (start === this.failAtOffset) {
      return Promise.resolve({
        data: null,
        error: { code: "42501", message: `permission denied for table ${this.table}` }
      }).then(resolve, reject);
    }
    const data = this.records.slice(start, end + 1);
    return Promise.resolve({ data, error: null }).then(resolve, reject);
  }
}

function mockClient(records, calls, failures = {}) {
  return {
    from(table) {
      return new MockQuery(table, records[table], calls, failures[table]);
    }
  };
}

test("catalog pagination loads more than two products and all price-history pages", async () => {
  const products = Array.from({ length: 1001 }, (_, index) => ({
    prodcode: `P${String(index).padStart(5, "0")}`,
    description: `Product ${index}`,
    unit: "ea"
  }));
  const priceHistory = Array.from({ length: 1001 }, (_, index) => ({
    effdate: "2025-01-01",
    prodcode: products[index].prodcode,
    unitprice: 5
  }));
  const calls = [];
  const result = await readPublicCatalog(mockClient({ product: products, pricehist: priceHistory }, calls), "2025-01-02");
  assert.equal(result.productCount, 1001);
  assert.equal(result.priceHistoryCount, 1001);
  assert.equal(result.productCountComplete, true);
  assert.equal(result.priceHistoryCountComplete, true);
  assert.deepEqual(calls.filter((call) => call.table === "product").map((call) => call.range), [[0, 999], [1000, 1999]]);
  assert.deepEqual(calls.filter((call) => call.table === "pricehist").map((call) => call.range), [[0, 999], [1000, 1999]]);
  assert(calls.filter((call) => call.table === "pricehist").every((call) => call.effectiveDateFilter[1] === "2025-01-02"));
});

test("catalog reports accurate partial row counts after a permission failure", async () => {
  const products = Array.from({ length: 1000 }, (_, index) => ({
    prodcode: `P${String(index).padStart(5, "0")}`,
    description: `Product ${index}`,
    unit: "ea"
  }));
  const calls = [];
  const result = await readPublicCatalog(mockClient({
    product: products,
    pricehist: []
  }, calls, { product: 1000 }), "2025-01-02");
  assert.equal(result.productCount, 1000);
  assert.equal(result.productCountComplete, false);
  assert.equal(result.productError.code, "42501");
  assert.equal(result.productError.rowsReturned, 1000);
});
