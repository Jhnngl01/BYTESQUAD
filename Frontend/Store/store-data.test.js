import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCatalog,
  classifyStoreError,
  filterCatalog,
  formatQuantity,
  formatMoney,
  getFeaturedProducts,
  getStorefrontCustomerName,
  loadStoreCatalog,
  localDateString,
  parseStoredCart,
  resolveOrderReviewAmounts,
  summarizeCart,
  validateQuantity
} from "./store-data.js";

test("checkout customer name prefers account names then the saved customer name", () => {
  const user = {
    user_metadata: {
      first_name: "Kirst",
      last_name: "Raven",
      full_name: "Different Name"
    }
  };

  assert.equal(getStorefrontCustomerName(null, user), "Kirst Raven");
  assert.equal(getStorefrontCustomerName({ name: "test" }, user), "Kirst Raven");
  assert.equal(getStorefrontCustomerName({ name: "ERP Customer" }, null), "ERP Customer");
  assert.equal(getStorefrontCustomerName(null, { user_metadata: { full_name: "Account Name" } }), "Account Name");
  assert.equal(getStorefrontCustomerName(null, { user_metadata: {} }), "");
});

test("order review estimates missing historical prices from the current catalog", () => {
  const review = resolveOrderReviewAmounts({
    total: null,
    items: [{ code: "NB0001", name: "Laptop", quantity: "2", unitPrice: null, lineTotal: null }]
  }, [{ code: "NB0001", priceCents: 12500 }]);

  assert.equal(review.lines[0].lineTotalCents, 25000n);
  assert.equal(review.lines[0].source, "catalog-estimate");
  assert.equal(review.totalCents, 25000n);
  assert.equal(review.totalSource, "catalog-estimate");
});

test("order review labels a missing historical and current price as a mockup", () => {
  const review = resolveOrderReviewAmounts({
    total: null,
    items: [{ code: "OLD001", name: "Legacy product", quantity: "1", unitPrice: null, lineTotal: null }]
  }, []);

  assert.equal(review.lines[0].lineTotalCents, 0n);
  assert.equal(review.lines[0].source, "mock");
  assert.equal(review.totalCents, 0n);
  assert.equal(review.totalSource, "mock");
});

function mockClient(rowsByTable, errorsByTable = {}) {
  const queries = [];
  return {
    queries,
    client: {
      from(table) {
        const query = { table, filters: [], orders: [] };
        const builder = {
          select(columns) {
            query.columns = columns;
            return builder;
          },
          eq(field, value) {
            query.filters.push(["eq", field, value]);
            return builder;
          },
          lte(field, value) {
            query.filters.push(["lte", field, value]);
            return builder;
          },
          order(field, options) {
            query.orders.push([field, options]);
            return builder;
          },
          async range(from, to) {
            queries.push({ ...query, from, to });
            const rows = (rowsByTable[table] ?? []).filter((row) => query.filters.every(([operator, field, value]) => {
              if (operator === "eq") return row[field] === value;
              if (operator === "lte") return row[field] <= value;
              return true;
            }));
            return {
              data: rows.slice(from, to + 1),
              error: errorsByTable[table] ?? null
            };
          }
        };
        return builder;
      }
    }
  };
}

test("catalog uses each product's latest active price effective on or before today", async () => {
  const { client, queries } = mockClient({
    product: [
      { prodcode: "NB0001", description: " Laptop ", unit: "ea", is_deleted: false },
      { prodcode: "AD0001", description: "Deleted drive", unit: "ea", is_deleted: true }
    ],
    pricehist: [
      { prodcode: "NB0001", effdate: "2025-01-16", unitprice: "99.00", is_deleted: false },
      { prodcode: "NB0001", effdate: "2025-01-15", unitprice: "1234.50", is_deleted: false },
      { prodcode: "NB0001", effdate: "2025-01-15", unitprice: "9999.00", is_deleted: true },
      { prodcode: "NB0001", effdate: "2025-01-12", unitprice: "100.00", is_deleted: false }
    ]
  });

  const result = await loadStoreCatalog(client, "2025-01-15");
  const catalog = result.items;

  assert.deepEqual(catalog, [{
    code: "NB0001",
    name: "Laptop",
    description: "Laptop",
    unit: "ea",
    category: "Laptops",
    priceCents: 123450,
    priceDate: "2025-01-15"
  }]);
  assert.equal(result.productCount, 1);
  assert.equal(result.productCountComplete, true);
  assert.equal(result.priceHistoryCount, 2);
  assert.equal(result.priceHistoryCountComplete, true);
  assert.equal(queries.find((query) => query.table === "product").filters.some(
    ([operator, field, value]) => operator === "eq" && field === "is_deleted" && value === false
  ), true);
  const priceQuery = queries.find((query) => query.table === "pricehist");
  assert.equal(priceQuery.filters.some(
    ([operator, field, value]) => operator === "eq" && field === "is_deleted" && value === false
  ), true);
  assert.equal(priceQuery.filters.some(
    ([operator, field, value]) => operator === "lte" && field === "effdate" && value === "2025-01-15"
  ), true);
});

test("catalog keeps products with optional descriptions or units without inventing values", () => {
  const catalog = buildCatalog(
    [{ prodcode: "PR0001", description: null, unit: null }],
    [],
    "2025-01-15"
  );
  assert.equal(catalog[0].name, "PR0001");
  assert.equal(catalog[0].description, "");
  assert.equal(catalog[0].unit, "");
  assert.equal(catalog[0].priceCents, null);
});

test("catalog selects the latest valid price and keeps products without one", () => {
  const catalog = buildCatalog(
    [
      { prodcode: "PR0001", description: "Printer", unit: "pc" },
      { prodcode: "AD0001", description: "Drive", unit: "ea" }
    ],
    [
      { prodcode: "PR0001", effdate: "2025-01-12", unitprice: 20 },
      { prodcode: "PR0001", effdate: "2025-01-15", unitprice: "not-a-price" },
      { prodcode: "AD0001", effdate: "2025-01-16", unitprice: 5 }
    ],
    "2025-01-15"
  );
  assert.equal(catalog.length, 2);
  assert.equal(catalog[0].priceCents, 2000);
  assert.equal(catalog[0].priceDate, "2025-01-12");
  assert.equal(catalog[1].priceCents, null);
  assert.equal(catalog[1].priceDate, null);
});

test("catalog pagination reads beyond the first Supabase page", async () => {
  const products = Array.from({ length: 1001 }, (_, index) => ({
    prodcode: `P${String(index).padStart(5, "0")}`,
    description: `Product ${index}`,
    unit: "ea",
    is_deleted: false
  }));
  const { client, queries } = mockClient({ product: products, pricehist: [] });

  const result = await loadStoreCatalog(client, "2025-01-15");

  assert.equal(result.items.length, 1001);
  assert.equal(result.productCount, 1001);
  assert.deepEqual(
    queries.filter((query) => query.table === "product").map(({ from, to }) => [from, to]),
    [[0, 999], [1000, 1999]]
  );
});

test("catalog surfaces missing active-row filtering instead of retrying without it", async () => {
  const error = { code: "42703", message: "column product.is_deleted does not exist" };
  const { client } = mockClient({ product: [], pricehist: [] }, { product: error });

  const result = await loadStoreCatalog(client, "2025-01-15");
  assert.equal(result.productError.code, "42703");
  assert.equal(result.productError.table, "product");
  assert.equal(result.productCount, 0);
  assert.equal(result.productCountComplete, false);
  assert.equal(classifyStoreError(result.productError), "schema-error");
});

test("products remain visible and unpriced when price history cannot be read", async () => {
  const { client } = mockClient({
    product: [
      { prodcode: "NB0001", description: "Laptop", unit: "ea", is_deleted: false },
      { prodcode: "PR0001", description: "Printer", unit: "pc", is_deleted: false },
      { prodcode: "AD0001", description: "Deleted drive", unit: "ea", is_deleted: true }
    ],
    pricehist: []
  }, {
    pricehist: { code: "42501", message: "permission denied for table pricehist" }
  });

  const result = await loadStoreCatalog(client, "2025-01-15");

  assert.equal(result.items.length, 2);
  assert.equal(result.productCount, 2);
  assert.equal(result.priceHistoryError.code, "42501");
  assert.equal(result.items.every((item) => item.priceCents === null), true);
});

test("catalog reports denied product access without claiming a complete count", async () => {
  const { client } = mockClient({ product: [], pricehist: [] }, {
    product: { code: "42501", message: "permission denied for table product" },
    pricehist: { code: "42501", message: "permission denied for table pricehist" }
  });

  const result = await loadStoreCatalog(client, "2025-01-15");

  assert.equal(result.items.length, 0);
  assert.equal(result.productCount, 0);
  assert.equal(result.productCountComplete, false);
  assert.equal(classifyStoreError(result.productError), "permission-denied");
  assert.equal(classifyStoreError(result.priceHistoryError), "permission-denied");
});

test("catalog deduplicates product codes and category filters span the full catalog", () => {
  const products = Array.from({ length: 57 }, (_, index) => ({
    prodcode: `NB${String(index + 1).padStart(4, "0")}`,
    description: `Laptop ${index + 1}`,
    unit: "ea"
  }));
  products.push({ ...products[0], description: "Duplicate laptop row" });

  const catalog = buildCatalog(products, [], "2025-01-15");
  const laptops = filterCatalog(catalog, { category: "Laptops" });
  const matches = filterCatalog(catalog, { query: "laptop 57" });

  assert.equal(catalog.length, 57);
  assert.equal(new Set(catalog.map((item) => item.code)).size, 57);
  assert.equal(laptops.length, 57);
  assert.deepEqual(matches.map((item) => item.code), ["NB0057"]);
});

test("permission and connection failures are classified separately", () => {
  assert.equal(classifyStoreError({ code: "42501", message: "row-level security policy" }), "permission-denied");
  assert.equal(classifyStoreError({ message: "JWT expired" }), "auth-error");
  assert.equal(classifyStoreError(new TypeError("Failed to fetch")), "connection-error");
  assert.equal(classifyStoreError({ message: "Failed to send a request to the Edge Function" }), "connection-error");
  assert.equal(classifyStoreError({ message: "unexpected response shape" }), "catalog-error");
});

test("date and currency helpers use local dates and integer cents", () => {
  assert.equal(localDateString(new Date(2024, 11, 3)), "2024-12-03");
  assert.equal(formatMoney(123450), "$1,234.50");
  assert.equal(formatMoney(999999999800000000n), "$9,999,999,998,000,000.00");
});

test("catalog filtering searches name and code and sorts prices with unavailable items last", () => {
  const items = [
    { code: "NB0001", name: "Laptop", category: "Laptops", priceCents: 50000 },
    { code: "PR0001", name: "Laser printer", category: "Printers", priceCents: 25000 },
    { code: "NB0002", name: "Travel computer", category: "Laptops", priceCents: null }
  ];

  assert.deepEqual(filterCatalog(items, { query: "nb0002" }).map((item) => item.code), ["NB0002"]);
  assert.deepEqual(filterCatalog(items, { category: "Laptops", sort: "price-asc" }).map((item) => item.code), ["NB0001", "NB0002"]);
  assert.deepEqual(filterCatalog(items, { sort: "price-desc" }).map((item) => item.code), ["NB0001", "PR0001", "NB0002"]);
});

test("featured products are selected from recent valid catalog prices", () => {
  const items = [
    { code: "NB0001", name: "Older price", priceCents: 50000, priceDate: "2025-01-01" },
    { code: "PR0001", name: "Recent price", priceCents: 25000, priceDate: "2025-02-01" },
    { code: "AD0001", name: "No valid price", priceCents: null, priceDate: null }
  ];

  assert.deepEqual(getFeaturedProducts(items, 1).map((item) => item.code), ["PR0001"]);
});

test("cart quantities are whole units within the DECIMAL(10,2) range", () => {
  assert.equal(validateQuantity("1"), 1);
  assert.equal(validateQuantity("99999999"), 99999999);
  assert.equal(validateQuantity("0"), null);
  assert.equal(validateQuantity("1.01"), null);
  assert.equal(validateQuantity("1.5"), null);
  assert.equal(validateQuantity("1.234"), null);
  assert.equal(validateQuantity("100000000"), null);
  assert.equal(validateQuantity(""), null);
  assert.equal(formatQuantity(2), "2");
});

test("persisted cart retains only product codes and quantities", () => {
  const parsed = parseStoredCart(JSON.stringify({
    nb0001: 2,
    PR0001: 100000000,
    AD0001: 1.25,
    AK0001: { quantity: 1, priceCents: 10 }
  }));
  assert.deepEqual([...parsed.cart], [["NB0001", 2]]);
  assert.equal(parsed.discarded, 3);
  assert.throws(() => parseStoredCart("[]"), /product codes and quantities/);
});

test("cart totals use refreshed catalog prices and keep unresolved codes unpriced", () => {
  const result = summarizeCart(
    [
      { code: "NB0001", name: "Laptop", priceCents: 12345 },
      { code: "PR0001", name: "Printer", priceCents: null }
    ],
    new Map([["NB0001", 2], ["PR0001", 1], ["AD0001", 1]])
  );
  assert.equal(result.itemCount, 2);
  assert.equal(result.totalCents, 24690n);
  assert.deepEqual(result.lines.map((line) => [line.code, line.lineTotalCents]), [["NB0001", 24690n]]);
  assert.deepEqual(result.unresolved.map((line) => line.code), ["PR0001", "AD0001"]);
});
