const PAGE_SIZE = 1000;

function publicError(error, table, rowsReturned) {
  return {
    table,
    code: typeof error?.code === "string" ? error.code : null,
    message: typeof error?.message === "string" ? error.message : `Could not read ${table}.`,
    rowsReturned
  };
}

async function readAll(queryFactory, table) {
  const rows = [];
  let offset = 0;
  while (true) {
    let result;
    try {
      result = await queryFactory().range(offset, offset + PAGE_SIZE - 1);
    } catch (error) {
      return { rows, error: publicError(error, table, rows.length) };
    }
    if (result.error) {
      return { rows, error: publicError(result.error, table, rows.length) };
    }
    if (!Array.isArray(result.data)) {
      return {
        rows,
        error: publicError(new TypeError(`The ${table} response was invalid.`), table, rows.length)
      };
    }
    rows.push(...result.data);
    if (result.data.length < PAGE_SIZE) return { rows, error: null };
    offset += PAGE_SIZE;
  }
}

export async function readPublicCatalog(client, today) {
  if (!client || typeof client.from !== "function" || !/^\d{4}-\d{2}-\d{2}$/.test(today ?? "")) {
    throw new TypeError("A database client and business date are required.");
  }

  const [products, prices] = await Promise.all([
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
      "pricehist"
    )
  ]);

  return {
    today,
    products: products.rows,
    priceHistory: prices.rows,
    productCount: products.rows.length,
    productCountComplete: products.error === null,
    priceHistoryCount: prices.rows.length,
    priceHistoryCountComplete: prices.error === null,
    productError: products.error,
    priceHistoryError: prices.error
  };
}
