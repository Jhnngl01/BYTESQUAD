const PAGE_SIZE = 1000;
const MAX_PRICE_CENTS = 9_999_999_999;
const MAX_QUANTITY = 99_999_999;

const CATEGORIES = Object.freeze({
  AD: "Storage",
  AK: "Keyboards",
  AM: "Mice",
  AP: "Projectors",
  MD: "Monitors",
  MP: "Phones",
  NB: "Laptops",
  NH: "Networking",
  NT: "Tablets",
  PA: "Office software",
  PC: "Desktops",
  PF: "Operating systems",
  PR: "Printers",
  PS: "Servers"
});

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getStorefrontCustomerName(profile, user) {
  const metadata = user?.user_metadata ?? {};
  const accountName = [metadata.first_name, metadata.last_name]
    .filter((name) => typeof name === "string")
    .map((name) => name.trim())
    .filter(Boolean)
    .join(" ");
  if (accountName) return accountName;

  for (const name of [metadata.full_name, metadata.name]) {
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return typeof profile?.name === "string" ? profile.name.trim() : "";
}

function parseOrderMoneyCents(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = String(value).match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}

function quantityHundredths(value) {
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99_999_999) return null;
  const hundredths = Math.round(quantity * 100);
  if (Math.abs(quantity * 100 - hundredths) >= 0.000001) return null;
  return BigInt(hundredths);
}

export function resolveOrderReviewAmounts(order, catalogItems) {
  const productsByCode = new Map(
    (Array.isArray(catalogItems) ? catalogItems : []).map((item) => [item.code, item])
  );
  let totalFromLines = 0n;
  let usedCatalogEstimate = false;
  let usedMockAmount = false;

  const lines = (Array.isArray(order?.items) ? order.items : []).map((item) => {
    let lineTotalCents = parseOrderMoneyCents(item.lineTotal);
    let source = "saved";
    if (lineTotalCents === null) {
      const quantity = quantityHundredths(item.quantity);
      const savedUnitPrice = parseOrderMoneyCents(item.unitPrice);
      const catalogPrice = productsByCode.get(item.code)?.priceCents;
      if (quantity !== null && savedUnitPrice !== null) {
        lineTotalCents = (savedUnitPrice * quantity + 50n) / 100n;
        source = "saved-unit-price";
      } else if (quantity !== null && Number.isSafeInteger(catalogPrice) && catalogPrice > 0) {
        lineTotalCents = (BigInt(catalogPrice) * quantity + 50n) / 100n;
        source = "catalog-estimate";
        usedCatalogEstimate = true;
      } else {
        lineTotalCents = 0n;
        source = "mock";
        usedMockAmount = true;
      }
    }
    totalFromLines += lineTotalCents;
    return { ...item, lineTotalCents, source };
  });

  const recordedTotal = parseOrderMoneyCents(order?.total);
  return {
    lines,
    totalCents: recordedTotal ?? totalFromLines,
    totalSource: recordedTotal !== null
      ? "recorded"
      : usedMockAmount
        ? "mock"
        : usedCatalogEstimate
          ? "catalog-estimate"
          : "saved-lines"
  };
}

function priceInCents(value) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  const cents = Math.round(amount * 100);
  if (amount < 0.01 || cents > MAX_PRICE_CENTS || Math.abs(amount * 100 - cents) >= 0.000001) return null;
  return cents;
}

export function buildCatalog(products, priceHistory, today = localDateString()) {
  if (!Array.isArray(products) || !Array.isArray(priceHistory)) {
    throw new TypeError("HopeDB returned an invalid catalog response.");
  }

  const latestPrices = new Map();
  for (const row of priceHistory) {
    if (typeof row?.prodcode !== "string" || !row.prodcode.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(row.effdate ?? "")) {
      throw new TypeError("HopeDB returned a price-history row with missing product or effective-date data.");
    }
    if (row.effdate > today) continue;

    const cents = priceInCents(row.unitprice);
    if (cents === null) continue;
    const code = row.prodcode.trim();
    const previous = latestPrices.get(code);
    if (!previous || row.effdate > previous.effdate) {
      latestPrices.set(code, {
        effdate: row.effdate,
        cents
      });
    }
  }

  const productsByCode = new Map();
  for (const row of products) {
    const code = typeof row?.prodcode === "string" ? row.prodcode.trim() : "";
    if (!code) {
      throw new TypeError("HopeDB returned a product with a missing product code.");
    }
    if (!productsByCode.has(code)) productsByCode.set(code, row);
  }

  return [...productsByCode.entries()].map(([code, row]) => {
    const description = typeof row.description === "string" ? row.description.trim() : "";
    const unit = typeof row.unit === "string" ? row.unit.trim() : "";
    const price = latestPrices.get(code);
    return {
      code,
      name: description || code,
      description,
      unit,
      category: CATEGORIES[code.slice(0, 2)] ?? "Other",
      priceCents: price?.cents ?? null,
      priceDate: price?.effdate ?? null
    };
  });
}

export function filterCatalog(items, { query = "", category = "all", sort = "name" } = {}) {
  if (!Array.isArray(items)) throw new TypeError("A product catalog is required to filter products.");
  const search = String(query).trim().toLocaleLowerCase();
  const visible = items.filter((item) => {
    const categoryMatches = category === "all" || item.category === category;
    const searchMatches = !search || `${item.name} ${item.code}`.toLocaleLowerCase().includes(search);
    return categoryMatches && searchMatches;
  });

  visible.sort((left, right) => {
    if (sort === "name") return left.name.localeCompare(right.name);
    if (left.priceCents == null) return right.priceCents == null ? left.name.localeCompare(right.name) : 1;
    if (right.priceCents == null) return -1;
    return (left.priceCents - right.priceCents) * (sort === "price-desc" ? -1 : 1);
  });
  return visible;
}

export function getFeaturedProducts(items, limit = 4) {
  if (!Array.isArray(items) || !Number.isInteger(limit) || limit < 0) {
    throw new TypeError("A catalog and a non-negative featured-product limit are required.");
  }
  return items
    .filter((item) => Number.isInteger(item.priceCents) && item.priceCents > 0 && item.priceDate)
    .sort((left, right) => right.priceDate.localeCompare(left.priceDate) || left.code.localeCompare(right.code))
    .slice(0, limit);
}

export function validateQuantity(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const quantity = Number(value);
  return Number.isInteger(quantity) && quantity > 0 && quantity <= MAX_QUANTITY ? quantity : null;
}

export function formatQuantity(quantity) {
  if (typeof quantity !== "number" || !Number.isFinite(quantity)) {
    throw new TypeError("A finite quantity is required.");
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(quantity);
}

export function parseStoredCart(raw) {
  if (raw === null) return { cart: new Map(), discarded: 0 };
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("The saved cart must contain product codes and quantities.");
  }

  const cart = new Map();
  let discarded = 0;
  for (const [rawCode, value] of Object.entries(parsed)) {
    const code = rawCode.trim().toUpperCase();
    const quantity = validateQuantity(value);
    if (!/^[A-Z0-9]{1,6}$/.test(code) || quantity === null) {
      discarded += 1;
      continue;
    }
    cart.set(code, quantity);
  }
  return { cart, discarded };
}

export function summarizeCart(items, cart) {
  if (!Array.isArray(items) || !(cart instanceof Map)) {
    throw new TypeError("Current catalog items and a product-code cart are required.");
  }
  const byCode = new Map(items.map((item) => [item.code, item]));
  const lines = [];
  const unresolved = [];
  let itemCount = 0;
  let totalCents = 0n;

  for (const [code, quantity] of cart) {
    if (validateQuantity(quantity) === null) {
      unresolved.push({ code, quantity });
      continue;
    }
    const item = byCode.get(code);
    if (!item || !Number.isInteger(item.priceCents) || item.priceCents < 1) {
      unresolved.push({ code, quantity });
      continue;
    }
    const quantityHundredths = BigInt(Math.round(quantity * 100));
    const lineTotalCents = (BigInt(item.priceCents) * quantityHundredths + 50n) / 100n;
    lines.push({ ...item, quantity, lineTotalCents });
    itemCount += quantity;
    totalCents += lineTotalCents;
  }
  return { lines, unresolved, itemCount, totalCents };
}

function queryError(error, tableName, rowsReturned) {
  const message = typeof error?.message === "string" && error.message
    ? error.message
    : `HopeDB could not return ${tableName} records.`;
  const wrapped = new Error(message);
  wrapped.name = "StoreQueryError";
  wrapped.code = error?.code;
  wrapped.table = tableName;
  wrapped.rowsReturned = rowsReturned;
  wrapped.cause = error;
  return wrapped;
}

async function readAll(queryFactory, tableName) {
  const rows = [];
  let offset = 0;
  while (true) {
    let result;
    try {
      result = await queryFactory().range(offset, offset + PAGE_SIZE - 1);
    } catch (error) {
      throw queryError(error, tableName, rows.length);
    }
    if (result.error) throw queryError(result.error, tableName, rows.length);
    if (!Array.isArray(result.data)) {
      throw queryError(new TypeError(`HopeDB did not return ${tableName} records.`), tableName, rows.length);
    }
    rows.push(...result.data);
    if (result.data.length < PAGE_SIZE) return rows;
    offset += PAGE_SIZE;
  }
}

export async function loadStoreCatalog(client, today = localDateString()) {
  if (!client || typeof client.from !== "function") {
    throw new TypeError("The HopeDB browser client is not available.");
  }

  const [productResult, priceHistoryResult] = await Promise.allSettled([
    readAll(
      () => client.from("product")
        .select("prodcode,description,unit")
        .eq("is_deleted", false)
        .order("prodcode", { ascending: true }),
      "product"
    ),
    readAll(
      () => client.from("pricehist")
        .select("effdate,prodcode,unitprice")
        .eq("is_deleted", false)
        .lte("effdate", today)
        .order("effdate", { ascending: false })
        .order("prodcode", { ascending: true }),
      "price-history"
    )
  ]);

  const productError = productResult.status === "rejected" ? productResult.reason : null;
  const priceHistoryError = priceHistoryResult.status === "rejected" ? priceHistoryResult.reason : null;
  const products = productResult.status === "fulfilled" ? productResult.value : [];
  const priceHistory = priceHistoryResult.status === "fulfilled" ? priceHistoryResult.value : [];

  return {
    items: buildCatalog(products, priceHistory, today),
    productCount: productError ? productError.rowsReturned ?? 0 : products.length,
    productCountComplete: !productError,
    priceHistoryCount: priceHistoryError ? priceHistoryError.rowsReturned ?? 0 : priceHistory.length,
    priceHistoryCountComplete: !priceHistoryError,
    productError,
    priceHistoryError
  };
}

export function classifyStoreError(error) {
  const code = String(error?.code ?? "").toLowerCase();
  const message = String(error?.message ?? error ?? "").toLowerCase();
  if (/jwt expired|invalid jwt|refresh token|session expired/.test(`${code} ${message}`)) {
    return "auth-error";
  }
  if (/42501|row-level security|permission denied|unauthorized|not allowed/.test(`${code} ${message}`)) {
    return "permission-denied";
  }
  if (/is_deleted.*does not exist|column .* does not exist|schema cache|pgrst204/.test(`${code} ${message}`)) {
    return "schema-error";
  }
  if (/failed to (send|fetch)|network|fetch|timeout|load failed|connection|edge function/.test(`${code} ${message}`)) {
    return "connection-error";
  }
  return "catalog-error";
}

export function formatMoney(cents) {
  if (typeof cents !== "bigint" && !Number.isSafeInteger(cents)) return "Price unavailable";
  const exactCents = typeof cents === "bigint" ? cents : BigInt(cents);
  const negative = exactCents < 0n;
  const absoluteCents = negative ? -exactCents : exactCents;
  const dollars = absoluteCents / 100n;
  const remainder = String(absoluteCents % 100n).padStart(2, "0");
  const formattedDollars = new Intl.NumberFormat("en-US").format(dollars);
  return `${negative ? "-" : ""}$${formattedDollars}.${remainder}`;
}
