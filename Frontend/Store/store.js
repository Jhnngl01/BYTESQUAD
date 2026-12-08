import {
  buildCatalog,
  classifyStoreError,
  filterCatalog,
  formatQuantity,
  formatMoney,
  getFeaturedProducts,
  getStorefrontCustomerName,
  parseStoredCart,
  resolveOrderReviewAmounts,
  summarizeCart,
  validateQuantity
} from "./store-data.js";
import {
  ensureStorefrontSession,
  getVerifiedStorefrontUser,
  loadStorefrontCatalog,
  loadStorefrontOrders,
  loadStorefrontProfile,
  signInStorefrontWithPassword,
  submitStorefrontCheckout
} from "./storefront-api.js";

const CART_KEY = "hope-cart";
const $ = (selector) => document.querySelector(selector);
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[character]));

const statusCopy = {
  connecting: {
    label: "Connecting…",
    notice: "<strong>Loading the HopeDB catalog.</strong> No sample products or prices are substituted."
  },
  live: {
    label: "Live catalog",
    notice: "<strong>Catalog connected.</strong> Products and current prices were read from HopeDB. Checkout saves a transaction in Hope ERP; no payment is collected."
  },
  "connection-error": {
    label: "Connection failed",
    notice: "<strong>The catalog service could not be reached.</strong> Product and price data remain unverified. Check Supabase and Edge Function connectivity, then retry."
  },
  "permission-denied": {
    label: "Access denied",
    notice: "<strong>Supabase denied the catalog read.</strong> No product data is assumed or substituted. Catalog access must be granted by an authorized administrator."
  },
  "auth-error": {
    label: "Session expired",
    notice: "<strong>Your Supabase session expired or could not be refreshed.</strong> Sign in with an authorized Hope ERP account, then retry."
  },
  "schema-error": {
    label: "Schema mismatch",
    notice: "<strong>The catalog schema does not support safe active-row filtering.</strong> Resolve the schema mismatch before using checkout."
  },
  "catalog-error": {
    label: "Catalog unavailable",
    notice: "<strong>The catalog service did not return a usable response.</strong> This does not confirm that the database is empty or access was denied. Check the service configuration and database response, then retry."
  },
  "partial-catalog": {
    label: "Prices unavailable",
    notice: "<strong>Products loaded, but price history could not be read.</strong> Products remain visible without prices and cannot be checked out."
  }
};

const productShapes = {
  "Desktops": '<rect x="31" y="12" width="58" height="48" rx="4"/><path d="M60 60v12m-16 5h32m-24-5h16"/>',
  "Keyboards": '<rect x="15" y="27" width="90" height="42" rx="5"/><path d="M25 39h5m8 0h5m8 0h5m8 0h5m8 0h5m8 0h5M25 50h5m8 0h5m8 0h5m8 0h5m8 0h5m8 0h5M39 59h42"/>',
  "Laptops": '<rect x="25" y="13" width="70" height="48" rx="4"/><path d="M15 69h90l-7 8H22z"/>',
  "Monitors": '<rect x="20" y="12" width="80" height="51" rx="4"/><path d="M52 63v10h16V63M40 77h40"/>',
  "Mice": '<rect x="40" y="10" width="40" height="69" rx="20"/><path d="M60 10v27m-20 0h40"/>',
  "Phones": '<rect x="43" y="8" width="34" height="76" rx="7"/><path d="M55 75h10"/>',
  "Printers": '<path d="M31 33V14h58v19m-58 22v25h58V55"/><rect x="18" y="33" width="84" height="30" rx="5"/><path d="M39 68h42"/>',
  "Projectors": '<rect x="14" y="28" width="92" height="42" rx="6"/><circle cx="40" cy="49" r="12"/><path d="M69 43h24m-24 12h18"/>',
  "Servers": '<rect x="22" y="10" width="76" height="22" rx="3"/><rect x="22" y="38" width="76" height="22" rx="3"/><rect x="22" y="66" width="76" height="18" rx="3"/><path d="M32 21h5m-5 28h5m-5 26h5"/>',
  "Storage": '<rect x="23" y="13" width="74" height="70" rx="7"/><circle cx="60" cy="47" r="19"/><circle cx="60" cy="47" r="4"/>',
  "Tablets": '<rect x="28" y="10" width="64" height="73" rx="7"/><circle cx="60" cy="74" r="2"/>',
  "Networking": '<rect x="12" y="31" width="96" height="38" rx="5"/><path d="M25 43h8v13h-8zm18 0h8v13h-8zm18 0h8v13h-8zm18 0h8v13h-8"/>'
};

const state = {
  items: [],
  cart: new Map(),
  category: "all",
  search: "",
  sort: "name",
  mode: "connecting",
  storageAvailable: true,
  selectedProductCode: null,
  checkoutPending: false,
  checkoutReviewSignature: null,
  checkoutIdempotencyKey: null,
  checkoutIdempotencySignature: null,
  checkoutAccessCode: null,
  checkoutAccessCodeKey: null,
  user: null,
  profile: null,
  orders: [],
  orderOffset: 0,
  hasMoreOrders: false,
  ordersLoading: false,
  orderError: null,
  orderHistoryMigrationMissing: false
};

let toastTimer;

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2800);
}

function loadSavedCart() {
  let raw;
  try {
    raw = window.localStorage.getItem(CART_KEY);
  } catch (error) {
    state.storageAvailable = false;
    console.error("Hope Market could not read the saved cart.", error);
    showToast("Cart storage is unavailable; the cart will not persist.");
    return;
  }

  try {
    const saved = parseStoredCart(raw);
    state.cart = saved.cart;
    if (saved.discarded) {
      persistCart();
      showToast("Invalid saved cart entries were discarded.");
    }
  } catch (error) {
    console.error("Hope Market discarded an invalid saved cart.", error);
    state.cart.clear();
    try {
      window.localStorage.removeItem(CART_KEY);
    } catch (storageError) {
      state.storageAvailable = false;
      console.error("Hope Market could not clear the invalid saved cart.", storageError);
    }
    showToast("The saved cart was invalid and has been cleared.");
  }
}

function persistCart() {
  if (!state.storageAvailable) return;
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(Object.fromEntries(state.cart)));
  } catch (error) {
    state.storageAvailable = false;
    console.error("Hope Market could not persist the cart.", error);
    showToast("Cart changes will not persist in this browser.");
  }
}

function setStatus(mode, detail = "") {
  state.mode = mode;
  const content = statusCopy[mode] ?? statusCopy["catalog-error"];
  $("#store-status").dataset.state = mode;
  $("#store-status").textContent = content.label;
  $("#store-notice").dataset.state = mode;
  $("#store-notice").innerHTML = content.notice;
  if (detail) $("#store-notice").append(document.createTextNode(` ${detail}`));
  $("#refresh-catalog").disabled = mode === "connecting";
}

function logCatalogError(error) {
  console.error("Hope Market catalog query failed.", {
    table: error?.table ?? "catalog",
    code: error?.code ?? null,
    message: error?.message ?? "Unknown catalog error.",
    rowsReturned: error?.rowsReturned ?? null
  });
}

function setMobileMenu(open) {
  $("#store-nav").classList.toggle("is-open", open);
  $("#mobile-menu").setAttribute("aria-expanded", String(open));
  $("#mobile-menu").textContent = open ? "Close" : "Menu";
}

function unitLabel(unit) {
  if (!unit) return "unit not specified";
  if (unit === "pc") return "piece";
  if (unit === "ea") return "each";
  return unit;
}

function productIcon(category) {
  const shape = productShapes[category] ?? '<path d="M60 10 96 30v40L60 90 24 70V30z"/><path d="M24 30l36 21 36-21M60 51v39"/>';
  return `<svg viewBox="0 0 120 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${shape}</g></svg>`;
}

function renderFilters() {
  const categories = [...new Set(state.items.map((item) => item.category))].sort((a, b) => a.localeCompare(b));
  if (!categories.includes(state.category)) state.category = "all";
  $("#category").innerHTML = `<option value="all">All categories</option>${categories.map((category) =>
    `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`
  ).join("")}`;
  $("#category").value = state.category;
}

function productCard(item) {
  const unavailable = item.priceCents == null;
  return `<article class="product">
    <button class="product-visual" type="button" data-details="${escapeHTML(item.code)}" aria-label="View details for ${escapeHTML(item.name)}">
      ${productIcon(item.category)}
    </button>
    <span class="product-code">${escapeHTML(item.code)}</span>
    <button class="product-name" type="button" data-details="${escapeHTML(item.code)}">${escapeHTML(item.name)}</button>
    <span class="product-meta">${escapeHTML(item.category)} · sold per ${escapeHTML(unitLabel(item.unit))}</span>
    <div class="product-bottom">
      <span><span class="price-label">Unit price</span><strong class="price">${formatMoney(item.priceCents)}</strong></span>
      <div class="product-actions">
        <button class="button secondary detail-button" type="button" data-details="${escapeHTML(item.code)}">Details</button>
        <button class="button" type="button" data-add="${escapeHTML(item.code)}" ${unavailable ? "disabled title=\"No valid active price is available\"" : ""}>${unavailable ? "Unavailable" : "Add"}</button>
      </div>
    </div>
  </article>`;
}

function renderFeatured() {
  const section = $("#featured");
  const featured = state.mode === "live" ? getFeaturedProducts(state.items, 3) : [];
  section.hidden = featured.length === 0;
  $("#featured-grid").innerHTML = featured.map(productCard).join("");
}

function renderProducts() {
  const grid = $("#product-grid");
  grid.setAttribute("aria-busy", String(state.mode === "connecting"));
  if (state.mode === "connecting") {
    $("#result-count").textContent = "Loading the live catalog…";
    grid.innerHTML = Array.from({ length: 8 }, () => '<div class="skeleton" aria-hidden="true"><span></span><i></i><i></i></div>').join("");
    renderFeatured();
    renderCartCount();
    return;
  }

  const visible = filterCatalog(state.items, {
    query: state.search,
    category: state.category,
    sort: state.sort
  });
  $("#result-count").textContent = state.mode === "live"
    ? `${visible.length} of ${state.items.length} products`
    : state.mode === "partial-catalog"
      ? `${visible.length} of ${state.items.length} products · prices unavailable`
    : "HopeDB products are not available.";

  if (!visible.length) {
    const hasCatalog = state.mode === "live" || state.mode === "partial-catalog";
    const message = hasCatalog
      ? (state.items.length ? "No products match your search. Try another category or search term." : "No active products were returned by HopeDB.")
    : "Products appear here only after HopeDB returns the authorized catalog.";
    grid.innerHTML = `<div class="empty">${escapeHTML(message)}</div>`;
  } else {
    grid.innerHTML = visible.map(productCard).join("");
  }
  renderFeatured();
  renderCartCount();
}

function renderCartCount() {
  const count = [...state.cart.values()].reduce((sum, quantity) => sum + quantity, 0);
  const formattedCount = formatQuantity(count);
  $("#cart-count").textContent = formattedCount;
  $("#open-cart").setAttribute("aria-label", `Open cart, ${formattedCount} total quantity`);
}

function cartSummary() {
  return summarizeCart(state.items, state.cart);
}

function unresolvedCartRows(entries) {
  return entries.map(([code, quantity]) => `<div class="cart-line">
    <div><div class="cart-line-name">Product ${escapeHTML(code)}</div><div class="cart-line-meta">No verified active price; this item cannot be checked out</div></div>
    <span class="cart-line-subtotal">Unpriced</span>
    <div class="quantity" aria-label="Quantity for product ${escapeHTML(code)}">
      <button type="button" data-dec="${escapeHTML(code)}" aria-label="Decrease quantity">−</button>
      <span>${formatQuantity(quantity)}</span>
      <button type="button" data-inc="${escapeHTML(code)}" aria-label="Increase quantity">+</button>
    </div>
    <button class="remove" type="button" data-remove="${escapeHTML(code)}">Remove</button>
  </div>`).join("");
}

function pricedCartRows(lines) {
  return lines.map((item) => `<div class="cart-line">
    <div><div class="cart-line-name">${escapeHTML(item.name)}</div><div class="cart-line-meta">${escapeHTML(item.code)} · ${formatMoney(item.priceCents)} per ${escapeHTML(unitLabel(item.unit))}</div></div>
    <strong class="cart-line-subtotal">${formatMoney(item.lineTotalCents)}</strong>
    <div class="quantity" aria-label="Quantity for ${escapeHTML(item.name)}">
      <button type="button" data-dec="${escapeHTML(item.code)}" aria-label="Decrease quantity">−</button>
      <span>${formatQuantity(item.quantity)}</span>
      <button type="button" data-inc="${escapeHTML(item.code)}" aria-label="Increase quantity">+</button>
    </div>
    <button class="remove" type="button" data-remove="${escapeHTML(item.code)}">Remove</button>
  </div>`).join("");
}

function renderCart() {
  const dialog = $("#cart-dialog");
  const entries = [...state.cart.entries()];
  const isLive = state.mode === "live";
  const summary = isLive ? cartSummary() : null;
  const hasItems = entries.length > 0;
  const canCheckout = isLive
    && summary.lines.length > 0
    && summary.unresolved.length === 0
    && !state.checkoutPending;
  const linesHTML = !hasItems
    ? '<div class="empty">Your cart is empty. Add products from the catalog to see a subtotal.</div>'
    : !isLive
      ? `<div class="cart-lines">${unresolvedCartRows(entries)}</div><p class="cart-note">Prices must be refreshed from HopeDB before checkout. No saved price is trusted.</p>`
      : `<div class="cart-lines">${pricedCartRows(summary.lines)}${unresolvedCartRows(summary.unresolved.map(({ code, quantity }) => [code, quantity]))}</div>
         ${summary.unresolved.length ? '<p class="cart-note">Remove items without a verified price before checkout.</p>' : `<div class="cart-totals"><div class="cart-total"><span>Subtotal · ${formatQuantity(summary.itemCount)} items</span><strong>${formatMoney(summary.totalCents)}</strong></div><div class="cart-total"><span>Total · no extra charges</span><strong>${formatMoney(summary.totalCents)}</strong></div></div>`}`;

  dialog.innerHTML = `<div class="dialog-inner">
    <div class="dialog-head"><h2 id="cart-title">Your cart</h2><button class="icon-button" type="button" data-close aria-label="Close cart">×</button></div>
    <div class="dialog-body">
      ${linesHTML}
      <p class="cart-note">Checkout records a test transaction in Hope ERP. No payment is collected and no delivery is arranged.</p>
    </div>
    <div class="dialog-foot">
      <button class="button secondary" type="button" data-clear ${hasItems ? "" : "disabled"}>Clear cart</button>
      <button class="button secondary" type="button" data-close>Continue shopping</button>
      <button class="button" type="button" data-checkout ${canCheckout ? "" : "disabled"}>${state.checkoutPending ? "Saving order…" : "Continue to checkout"}</button>
    </div>
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function showProductDetails(code) {
  const item = state.items.find((product) => product.code === code);
  if (!item) return;
  state.selectedProductCode = code;
  const dialog = $("#info-dialog");
  const price = item.priceCents == null ? "Price unavailable" : formatMoney(item.priceCents);
  dialog.innerHTML = `<div class="dialog-inner">
    <div class="dialog-head"><h2 id="info-title">${escapeHTML(item.name)}</h2><button class="icon-button" type="button" data-close aria-label="Close product details">×</button></div>
    <div class="dialog-body">
      <div class="detail-visual">${productIcon(item.category)}</div>
      <dl class="product-details">
        <dt>Product code</dt><dd>${escapeHTML(item.code)}</dd>
        <dt>Category</dt><dd>${escapeHTML(item.category)}</dd>
        <dt>Unit</dt><dd>Sold per ${escapeHTML(unitLabel(item.unit))}</dd>
        <dt>Current price</dt><dd>${price}</dd>
        <dt>Description</dt><dd>${escapeHTML(item.description || "No description is recorded in HopeDB.")}</dd>
        <dt>Price effective</dt><dd>${escapeHTML(item.priceDate ?? "No valid price")}</dd>
      </dl>
      <form class="detail-form" id="product-detail-form">
        <label for="detail-quantity">Quantity</label>
        <input class="field" id="detail-quantity" name="quantity" type="number" min="1" max="99999999" step="1" value="1" required ${item.priceCents == null ? "disabled" : ""}>
        <p id="detail-error" class="field-error" role="alert" hidden></p>
      </form>
    </div>
    <div class="dialog-foot">
      <button class="button secondary" type="button" data-close>Close</button>
      <button class="button" type="submit" form="product-detail-form" ${item.priceCents == null ? "disabled" : ""}>Add to cart</button>
    </div>
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function formatDatabaseMoney(value) {
  if (typeof value !== "string" && typeof value !== "number") return "Unavailable";
  const match = String(value).match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return "Unavailable";
  const cents = BigInt(match[2]) * 100n + BigInt((match[3] ?? "").padEnd(2, "0"));
  return formatMoney(match[1] ? -cents : cents);
}

function orderItemSummary(order) {
  return (Array.isArray(order.items) ? order.items : []).map((item) =>
    `${formatQuantity(Number(item.quantity))} × ${item.name || item.code}`
  ).join(", ");
}

function renderOrderHistory() {
  const list = $("#order-history-list");
  if (!state.user) {
    list.innerHTML = '<div class="empty"><button class="button secondary" type="button" data-customer-signin>Sign in</button></div>';
    return;
  }
  if (state.ordersLoading && !state.orders.length) {
    list.innerHTML = '<div class="empty">Loading your Hope ERP orders…</div>';
    return;
  }
  if (state.orderError && !state.orders.length) {
    const role = state.orderHistoryMigrationMissing ? "status" : "alert";
    list.innerHTML = `<div class="empty" role="${role}">${escapeHTML(state.orderError)}${state.orderHistoryMigrationMissing ? "" : ' <button class="button secondary" type="button" data-refresh-orders>Retry</button>'}</div>`;
    return;
  }
  if (!state.orders.length) {
    list.innerHTML = '<div class="empty">No orders have been placed while signed in to this account yet.</div>';
    return;
  }
  const orders = state.orders.map((order) => `<article class="order-card">
    <div>
      <h3>${escapeHTML(order.transactionNo)}</h3>
      <p>${escapeHTML(order.customer?.name || "Customer")} · ${escapeHTML(order.salesDate || "Date unavailable")} · ${escapeHTML(order.paymentTerm || "Terms unavailable")}</p>
      <p>${escapeHTML(orderItemSummary(order))}</p>
      <p class="order-state">${escapeHTML(order.paymentStatus || "Payment status unavailable")} · ${escapeHTML(formatDatabaseMoney(order.total))}</p>
    </div>
    <button class="button secondary" type="button" data-order-reference="${escapeHTML(order.transactionNo)}">View order</button>
  </article>`).join("");
  list.innerHTML = `${orders}${state.orderError ? `<div class="empty">${escapeHTML(state.orderError)}</div>` : ""}
    ${state.hasMoreOrders ? `<button class="button secondary" type="button" data-load-more-orders ${state.ordersLoading ? "disabled" : ""}>${state.ordersLoading ? "Loading…" : "Load more orders"}</button>` : ""}`;
}

function showStoreOrder(order, confirmation = false, accessCode = null) {
  const dialog = $("#info-dialog");
  const review = resolveOrderReviewAmounts(order, state.items);
  const rows = review.lines.map((line) => `<div class="checkout-review-line">
    <span>${escapeHTML(formatQuantity(Number(line.quantity)))} × ${escapeHTML(line.name || line.code)}</span>
    <strong>${line.source === "catalog-estimate" ? "Estimate · " : line.source === "mock" ? "Mockup · " : ""}${formatMoney(line.lineTotalCents)}</strong>
  </div>`).join("");
  const totalLabel = {
    recorded: "Recorded total",
    "saved-lines": "Calculated from saved line prices",
    "catalog-estimate": "Estimated total · current catalog",
    mock: "Mock total · price missing"
  }[review.totalSource];
  const formattedAccessCode = accessCode ? accessCode.match(/.{1,4}/g).join("-") : null;
  dialog.innerHTML = `<div class="dialog-inner">
    <div class="dialog-head"><h2 id="info-title">${confirmation ? "Order recorded" : "Order details"}</h2><button class="icon-button" type="button" data-close aria-label="Close order details">×</button></div>
    <div class="dialog-body">
      ${confirmation ? `<div class="order-confirmation"><strong>Hope ERP transaction saved.</strong> No money was collected and no delivery was arranged. This is a test transaction, not a completed purchase.</div>` : ""}
      ${confirmation && formattedAccessCode ? `<div class="order-access-code"><strong>Save this order access code</strong><code>${escapeHTML(formattedAccessCode)}</code><button class="button secondary" type="button" data-copy-order-code="${escapeHTML(accessCode)}">Copy access code</button><span>Anyone with this code and transaction number can view this order. It is not sent by email and cannot be recovered if lost.</span></div>` : ""}
      <p class="message"><strong>Transaction:</strong> ${escapeHTML(order.transactionNo)}<br><strong>Customer:</strong> ${escapeHTML(order.customer?.name || "Customer")}<br><strong>Date:</strong> ${escapeHTML(order.salesDate || "Date unavailable")}<br><strong>Payment terms:</strong> ${escapeHTML(order.paymentTerm || "Unavailable")}<br><strong>Payment status:</strong> ${escapeHTML(order.paymentStatus || "Unavailable")}</p>
      <div class="checkout-review"><h3>Order items</h3><div class="checkout-review-list">${rows}</div>
        <div class="cart-totals"><div class="cart-total"><span>${totalLabel}</span><strong>${formatMoney(review.totalCents)}</strong></div></div>
      </div>
      <p class="cart-note">Saved prices are shown when present. Missing prices use current catalog estimates; if no catalog price exists, the $0.00 mockup is not a recorded transaction amount.</p>
      <p class="cart-note">This test transaction is stored in the Hope ERP sales tables. No payment record was created. Use fictional, non-sensitive customer information.</p>
    </div>
    <div class="dialog-foot"><button class="button secondary" type="button" data-close>Close</button><button class="button" type="button" data-view-orders>View order history</button></div>
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function checkoutReviewSignature(summary) {
  return JSON.stringify({
    lines: summary.lines.map((line) => [line.code, line.quantity, line.priceCents]),
    totalCents: summary.totalCents.toString()
  });
}

function checkoutRequestKey(signature) {
  if (!state.checkoutIdempotencyKey) {
    try {
      state.checkoutIdempotencyKey = window.sessionStorage.getItem("hope-store-checkout-key");
    } catch (error) {
      console.error("Hope Market could not read the pending checkout key.", error);
    }
  }
  if (state.checkoutIdempotencyKey && state.checkoutIdempotencySignature === null) {
    state.checkoutIdempotencySignature = signature;
  }
  if (!state.checkoutIdempotencyKey || state.checkoutIdempotencySignature !== signature) {
    if (typeof window.crypto?.randomUUID === "function") {
      state.checkoutIdempotencyKey = window.crypto.randomUUID();
    } else {
      const bytes = window.crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      state.checkoutIdempotencyKey = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    state.checkoutIdempotencySignature = signature;
    try {
      window.sessionStorage.setItem("hope-store-checkout-key", state.checkoutIdempotencyKey);
    } catch (error) {
      console.error("Hope Market could not persist the pending checkout key.", error);
      state.checkoutIdempotencyKey = null;
      state.checkoutIdempotencySignature = null;
      throw new Error("Checkout could not securely retain its retry key. Enable session storage and try again.");
    }
  }
  return state.checkoutIdempotencyKey;
}

function checkoutOrderAccessCode(idempotencyKey) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem("hope-store-order-access-code") || "null");
    if (saved?.idempotencyKey === idempotencyKey && /^[A-F0-9]{32}$/.test(saved.accessCode)) {
      state.checkoutAccessCodeKey = idempotencyKey;
      state.checkoutAccessCode = saved.accessCode;
      return saved.accessCode;
    }
  } catch (error) {
    console.error("Hope Market could not read the pending order access code.", error);
  }

  if (state.checkoutAccessCodeKey === idempotencyKey && state.checkoutAccessCode) {
    return state.checkoutAccessCode;
  }
  if (typeof window.crypto?.getRandomValues !== "function") {
    throw new Error("Secure random generation is unavailable. This browser cannot create a safe order access code.");
  }
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  const accessCode = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  state.checkoutAccessCodeKey = idempotencyKey;
  state.checkoutAccessCode = accessCode;
  try {
    window.sessionStorage.setItem("hope-store-order-access-code", JSON.stringify({ idempotencyKey, accessCode }));
  } catch (error) {
    console.error("Hope Market could not persist the pending order access code.", error);
    state.checkoutAccessCode = null;
    state.checkoutAccessCodeKey = null;
    throw new Error("Checkout could not securely retain the order access code. Enable session storage and try again.");
  }
  return accessCode;
}

function openCustomerSignIn() {
  const dialog = $("#auth-dialog");
  dialog.innerHTML = `<div class="dialog-inner">
    <div class="dialog-head"><h2 id="auth-title">Customer sign in</h2><button class="icon-button" type="button" data-close aria-label="Close sign-in">×</button></div>
    <form class="checkout-form" id="customer-signin-form">
      <div class="dialog-body">
        <p class="message">Sign in with an existing verified account to view its order history. This form does not create accounts.</p>
        <label class="auth-field-label" for="auth-email">Email address
          <input class="field" id="auth-email" name="email" type="email" maxlength="254" autocomplete="username" value="${escapeHTML(state.user?.email || "")}" required>
        </label>
        <label class="auth-field-label" for="auth-password">Password
          <input class="field" id="auth-password" name="password" type="password" autocomplete="current-password" required>
        </label>
        <p class="checkout-error" id="auth-error" role="alert" hidden></p>
      </div>
      <div class="dialog-foot">
        <button class="button secondary" type="button" data-close>Cancel</button>
        <button class="button" id="customer-signin-submit" type="submit">Sign in</button>
      </div>
    </form>
  </div>`;
  if (!dialog.open) dialog.showModal();
}

function checkoutReviewMarkup(summary) {
  const rows = summary.lines.map((line) => `<div class="checkout-review-line">
    <span>${formatQuantity(line.quantity)} × ${escapeHTML(line.name)} <span class="cart-line-meta">(${formatMoney(line.priceCents)} each)</span></span>
    <strong>${formatMoney(line.lineTotalCents)}</strong>
  </div>`).join("");
  return `<div class="checkout-review" id="checkout-review">
    <h3>Order summary</h3>
    <div class="checkout-review-list">${rows}</div>
    <div class="cart-totals">
      <div class="cart-total"><span>Subtotal</span><strong>${formatMoney(summary.totalCents)}</strong></div>
      <div class="cart-total"><span>Total · no extra charges</span><strong>${formatMoney(summary.totalCents)}</strong></div>
    </div>
  </div>`;
}

async function openCheckout() {
  const summary = cartSummary();
  if (
    state.mode !== "live"
    || !summary.lines.length
    || summary.unresolved.length
    || state.checkoutPending
  ) {
    showToast("Refresh HopeDB and remove any unpriced items before checkout.");
    return;
  }

  try {
    await ensureStorefrontSession(window.hopeSupabase);
  } catch (error) {
    console.error("Hope Market could not create a guest checkout session.", error);
    showToast(error?.message || "Guest checkout could not be started. Try again.");
    return;
  }

  if (state.user) {
    try {
      state.profile = await loadStorefrontProfile(window.hopeSupabase);
    } catch (error) {
      console.error("Hope Market could not load current customer details before checkout.", {
        code: error?.code ?? null,
        status: error?.status ?? null,
        message: error?.message ?? "Unknown customer-profile error."
      });
      showToast("Your account details could not be loaded. Try checkout again.");
      return;
    }
  }

  const profile = state.profile;
  const customerName = getStorefrontCustomerName(profile, state.user);
  if (state.user && !customerName) {
    showToast("Add your first and last name to your account profile before checkout.");
    return;
  }
  if (state.user && customerName.length > 20) {
    showToast("Your account name exceeds Hope ERP's 20-character customer-name limit. Update it before checkout.");
    return;
  }

  const dialog = $("#checkout-dialog");
  state.checkoutReviewSignature = checkoutReviewSignature(summary);
  dialog.innerHTML = `<div class="dialog-inner">
    <div class="dialog-head"><h2 id="checkout-title">Review Hope ERP order</h2><button class="icon-button" type="button" data-close aria-label="Close checkout">×</button></div>
    <form class="checkout-form" id="checkout-form">
      <div class="dialog-body">
        ${checkoutReviewMarkup(summary)}
        <div class="checkout-fields">
          <label for="checkout-name">Customer name
            <input class="field" id="checkout-name" name="name" type="text" minlength="2" maxlength="20" autocomplete="name" value="${escapeHTML(customerName)}" ${profile || state.user ? "readonly" : ""} required>
          </label>
          <label for="checkout-address">Address
            <input class="field" id="checkout-address" name="address" type="text" maxlength="50" autocomplete="street-address" value="${escapeHTML(profile?.address || "")}" required>
          </label>
          <label for="checkout-email">Contact email
            <input class="field" id="checkout-email" name="email" type="email" maxlength="254" autocomplete="email" value="${escapeHTML(state.profile?.email || state.user?.email || "")}" ${state.user ? "readonly" : ""} required>
          </label>
          <label for="checkout-payterm">Payment terms
            <select class="field" id="checkout-payterm" name="paymentTerm" required ${profile || state.user ? "disabled" : ""}>
              ${["COD", "30D", "45D"].map((term) => `<option value="${term}" ${profile?.paymentTerm === term ? "selected" : ""}>${term}</option>`).join("")}
            </select>
          </label>
        </div>
        <label class="checkout-terms" for="checkout-terms">
          <input id="checkout-terms" name="terms" type="checkbox" required>
          <span>I have read the <a href="#terms" data-terms-link>terms and privacy notice</a>. I understand this records an ERP transaction, not a purchase; no money or payment is collected and no delivery is arranged.</span>
        </label>
        <p class="checkout-error" id="checkout-error" role="alert" hidden></p>
      </div>
      <div class="dialog-foot">
        <button class="button secondary" type="button" data-close>Cancel</button>
        <button class="button" id="confirm-checkout" type="submit">Confirm transaction</button>
      </div>
    </form>
  </div>`;
  dialog.showModal();
}

async function submitCheckout(event) {
  event.preventDefault();
  if (state.checkoutPending) return;
  const form = event.target;
  if (!form.reportValidity()) return;

  const submit = $("#confirm-checkout");
  const errorMessage = $("#checkout-error");
  const reviewedSignature = state.checkoutReviewSignature;
  const customer = {
    name: $("#checkout-name").value,
    address: $("#checkout-address").value,
    contactEmail: $("#checkout-email").value,
    paymentTerm: $("#checkout-payterm").value
  };
  if (!$("#checkout-terms").checked) return;
  let reviewUpdated = false;
  state.checkoutPending = true;
  form.querySelectorAll("input, button").forEach((field) => {
    field.disabled = true;
  });
  submit.textContent = "Refreshing catalog…";
  errorMessage.hidden = true;

  try {
    await ensureStorefrontSession(window.hopeSupabase);
    if (!await refreshCatalog()) {
      throw new Error("The current HopeDB catalog and prices could not be verified. Your cart was not submitted.");
    }
    const currentSummary = cartSummary();
    if (!currentSummary.lines.length || currentSummary.unresolved.length) {
      throw new Error("One or more items no longer have a verified price. Review your cart; no order was saved.");
    }
    const currentSignature = checkoutReviewSignature(currentSummary);
    if (currentSignature !== reviewedSignature) {
      state.checkoutReviewSignature = currentSignature;
      $("#checkout-review").outerHTML = checkoutReviewMarkup(currentSummary);
      errorMessage.textContent = "Catalog prices changed. Review the updated total above and confirm again.";
      errorMessage.hidden = false;
      reviewUpdated = true;
      return;
    }
    submit.textContent = "Saving ERP transaction…";
    const signature = JSON.stringify({
      customerName: customer.name.trim(),
      address: customer.address.trim(),
      contactEmail: customer.contactEmail.trim().toLowerCase(),
      paymentTerm: customer.paymentTerm,
      catalog: currentSignature
    });
    const idempotencyKey = checkoutRequestKey(signature);
    const orderAccessCode = checkoutOrderAccessCode(idempotencyKey);
    const order = await submitStorefrontCheckout(window.hopeSupabase, {
      customerName: customer.name,
      address: customer.address,
      contactEmail: customer.contactEmail,
      orderAccessCode,
      paymentTerm: customer.paymentTerm,
      termsAccepted: true,
      items: currentSummary.lines.map(({ code, quantity }) => ({ code, quantity })),
      idempotencyKey
    });
    state.checkoutIdempotencyKey = null;
    state.checkoutIdempotencySignature = null;
    try {
      window.sessionStorage.removeItem("hope-store-checkout-key");
      window.sessionStorage.removeItem("hope-store-order-access-code");
    } catch (error) {
      console.error("Hope Market could not clear completed checkout credentials.", error);
    }
    state.checkoutAccessCode = null;
    state.checkoutAccessCodeKey = null;
    state.cart.clear();
    persistCart();
    renderCartCount();
    $("#checkout-dialog").close();
    state.checkoutPending = false;
    showStoreOrder(order, true, orderAccessCode);
    if (state.user) {
      try {
        state.profile = await loadStorefrontProfile(window.hopeSupabase);
      } catch (error) {
        console.error("Hope Market could not refresh the customer profile after checkout.", {
          code: error?.code ?? null,
          message: error?.message ?? "Unknown customer-profile error."
        });
      }
      await refreshOrderHistory(true);
    }
  } catch (error) {
    console.error("Hope Market checkout failed.", {
      code: error?.code ?? null,
      status: error?.status ?? null,
      message: error?.message ?? "Unknown checkout error."
    });
    if (typeof error?.message === "string" && error.message.startsWith("Your saved customer details changed.")) {
      try {
        const profile = await loadStorefrontProfile(window.hopeSupabase);
        if (!profile || !profile.name || !profile.address || !profile.paymentTerm) {
          throw new TypeError("The saved customer profile was incomplete.");
        }
        state.profile = profile;
        $("#checkout-name").value = getStorefrontCustomerName(profile, state.user);
        $("#checkout-name").readOnly = true;
        $("#checkout-address").value = profile.address;
        $("#checkout-address").readOnly = false;
        $("#checkout-email").value = profile.email || state.user?.email || "";
        $("#checkout-payterm").value = profile.paymentTerm;
        $("#checkout-payterm").disabled = true;
        errorMessage.textContent = "Your account details were refreshed. Review them and confirm the transaction again.";
      } catch (profileError) {
        console.error("Hope Market could not refresh saved customer details.", {
          code: profileError?.code ?? null,
          status: profileError?.status ?? null,
          message: profileError?.message ?? "Unknown customer-profile error."
        });
        errorMessage.textContent = "Checkout could not reload your account details. No transaction was saved; close checkout and retry.";
      }
    } else {
      errorMessage.textContent = error?.message || "The transaction could not be confirmed. Check order history before retrying.";
    }
    errorMessage.hidden = false;
  } finally {
    state.checkoutPending = false;
    if (submit.isConnected) {
      form.querySelectorAll("input, button").forEach((field) => {
        field.disabled = false;
      });
      submit.textContent = reviewUpdated ? "Confirm updated transaction" : "Confirm transaction";
    }
  }
}

function addToCart(code, rawQuantity = 1) {
  const item = state.items.find((product) => product.code === code);
  const quantity = validateQuantity(rawQuantity);
  if (state.mode !== "live" || !item || item.priceCents == null) {
    showToast("A current catalog price is required before adding this item.");
    return false;
  }
  if (quantity === null) {
    showToast("Enter a whole-number quantity from 1 to 99,999,999.");
    return false;
  }
  const current = state.cart.get(code) ?? 0;
  const nextQuantity = validateQuantity(current + quantity);
  if (nextQuantity === null) {
    showToast("The maximum quantity per product is 99,999,999.");
    return false;
  }
  state.cart.set(code, nextQuantity);
  persistCart();
  renderCartCount();
  showToast(`${item.name} added to cart.`);
  return true;
}

function changeCartQuantity(code, change) {
  const current = state.cart.get(code);
  if (current === undefined) return;
  const quantity = current + change;
  if (quantity <= 0) state.cart.delete(code);
  else if (validateQuantity(quantity) === null) {
    showToast("The maximum quantity per product is 99,999,999.");
    return;
  } else state.cart.set(code, validateQuantity(quantity));
  persistCart();
  renderCartCount();
  renderCart();
}

function pruneCartToCatalog() {
  const current = new Map(state.items.map((item) => [item.code, item]));
  const removed = [];
  for (const code of state.cart.keys()) {
    const item = current.get(code);
    if (!item || item.priceCents == null) {
      state.cart.delete(code);
      removed.push(code);
    }
  }
  if (removed.length) {
    persistCart();
    showToast(`${removed.length} item${removed.length === 1 ? "" : "s"} removed because no active product price is available.`);
  }
}

async function refreshCatalog() {
  setStatus("connecting");
  state.items = [];
  renderProducts();
  const client = window.hopeSupabase;
  if (
    typeof client?.functions?.invoke !== "function"
    || typeof client?.auth?.getUser !== "function"
    || typeof client?.auth?.onAuthStateChange !== "function"
  ) {
    console.error("Hope Market requires an initialized Supabase v2 browser client.", {
      configured: Boolean(window.HOPE_SUPABASE_CONFIG?.url && window.HOPE_SUPABASE_CONFIG?.publishableKey),
      clientAvailable: Boolean(client)
    });
    setStatus(
      "connection-error",
      "The initialized client is incomplete or not a Supabase v2 client. No product rows were accepted; the complete catalog count is unknown."
    );
    renderFilters();
    renderProducts();
    return false;
  }

  try {
    const result = await loadStorefrontCatalog(client);
    state.items = buildCatalog(result.products, result.priceHistory, result.today);
    renderFilters();
    if (result.productError) {
      logCatalogError(result.productError);
      if (result.priceHistoryError) logCatalogError(result.priceHistoryError);
      const errorCode = result.productError.code ? ` (${result.productError.code})` : "";
      const countMessage = result.productCountComplete
        ? `${result.productCount} active products were returned.`
        : `${result.productCount} product rows were returned before the request failed; the complete active-product count is unknown.`;
      setStatus(
        classifyStoreError(result.productError),
        `${countMessage} Product query${errorCode} failed. Use Refresh catalog to retry.`
      );
      renderProducts();
      return false;
    } else if (result.priceHistoryError) {
      logCatalogError(result.priceHistoryError);
      const errorCode = result.priceHistoryError.code ? ` (${result.priceHistoryError.code})` : "";
      setStatus(
        "partial-catalog",
        `${result.productCount} active products loaded. Price-history query${errorCode} failed; prices are not verified. Use Refresh catalog to retry.`
      );
      renderProducts();
      return false;
    } else {
      setStatus("live");
      pruneCartToCatalog();
    }
  } catch (error) {
    logCatalogError(error);
    const errorCode = error?.code ? ` (${error.code})` : "";
    setStatus(classifyStoreError(error), `No complete catalog result was received${errorCode}; the database total is unknown. Use Refresh catalog to retry.`);
    state.items = [];
    renderFilters();
    renderProducts();
    return false;
  }
  renderProducts();
  return true;
}

async function refreshOrderHistory(reset = false) {
  if (!state.user || state.ordersLoading) return;
  if (reset) {
    state.orders = [];
    state.orderOffset = 0;
    state.hasMoreOrders = false;
    state.orderError = null;
    state.orderHistoryMigrationMissing = false;
  }
  state.ordersLoading = true;
  renderOrderHistory();
  try {
    const page = await loadStorefrontOrders(window.hopeSupabase, {
      limit: 20,
      offset: state.orderOffset
    });
    const knownOrders = new Set(state.orders.map((order) => order.transactionNo));
    state.orders.push(...page.orders.filter((order) => !knownOrders.has(order.transactionNo)));
    state.orderOffset += page.orders.length;
    state.hasMoreOrders = page.hasMore;
    state.orderError = null;
    state.orderHistoryMigrationMissing = false;
  } catch (error) {
    console.error("Hope Market could not load verified order history.", {
      code: error?.code ?? null,
      message: error?.message ?? "Unknown order-history error."
    });
    if (error?.code === "PGRST202" || error?.code === "42883") {
      state.orderHistoryMigrationMissing = true;
      state.orderError = "Account order history is temporarily unavailable.";
    } else if (error?.code === "42501" || error?.status === 401 || error?.status === 403) {
      state.orderHistoryMigrationMissing = false;
      state.orderError = "Access to order history was denied. Ask an administrator to verify the storefront permissions.";
    } else {
      state.orderHistoryMigrationMissing = false;
      state.orderError = "Hope ERP order history could not be loaded. Check your connection and retry.";
    }
  } finally {
    state.ordersLoading = false;
    renderOrderHistory();
  }
}

async function copyOrderAccessCode(accessCode) {
  try {
    if (typeof navigator.clipboard?.writeText !== "function") {
      throw new Error("Clipboard access is unavailable.");
    }
    await navigator.clipboard.writeText(accessCode);
    showToast("Order access code copied.");
  } catch (error) {
    console.error("Hope Market could not copy the order access code.", error);
    showToast("Copy failed. Select and copy the code manually.");
  }
}

function updateCustomerAccountButton() {
  const button = $("#customer-account");
  if (!button) return;
  button.textContent = state.user ? "Sign out" : "Customer sign in";
  button.title = state.user?.email ? `Signed in as ${state.user.email}` : "Sign in with a verified email";
  button.setAttribute("aria-label", button.title);
}

async function refreshCustomerAccount() {
  try {
    const user = await getVerifiedStorefrontUser(window.hopeSupabase);
    state.user = user;
    updateCustomerAccountButton();
    if (!user) {
      state.profile = null;
      state.orders = [];
      state.orderOffset = 0;
      state.hasMoreOrders = false;
      state.orderError = null;
      state.orderHistoryMigrationMissing = false;
      renderOrderHistory();
      return;
    }

    try {
      state.profile = await loadStorefrontProfile(window.hopeSupabase);
    } catch (error) {
      state.profile = null;
      console.error("Hope Market could not load the customer profile.", {
        code: error?.code ?? null,
        message: error?.message ?? "Unknown customer-profile error."
      });
    }
    await refreshOrderHistory(true);
  } catch (error) {
    console.error("Hope Market could not refresh the customer session.", {
      code: error?.code ?? null,
      message: error?.message ?? "Unknown customer-session error."
    });
    state.user = null;
    state.profile = null;
    state.orderError = "Your customer session could not be checked. Sign in again or retry.";
    state.orderHistoryMigrationMissing = false;
    updateCustomerAccountButton();
    renderOrderHistory();
  }
}

async function submitCustomerSignIn(event) {
  event.preventDefault();
  const form = event.target;
  if (!form.reportValidity()) return;
  const emailInput = $("#auth-email");
  const passwordInput = $("#auth-password");
  const submit = $("#customer-signin-submit");
  const errorMessage = $("#auth-error");
  submit.disabled = true;
  emailInput.disabled = true;
  passwordInput.disabled = true;
  errorMessage.hidden = true;
  try {
    const result = await signInStorefrontWithPassword(
      window.hopeSupabase,
      emailInput.value,
      passwordInput.value
    );
    if (!result.user.email_confirmed_at) {
      await signOutCustomer();
      throw new Error("Customer email is not verified.");
    }
    $("#auth-dialog").close();
    await refreshCustomerAccount();
  } catch (error) {
    console.error("Hope Market customer password sign-in failed.", {
      code: error?.code ?? null,
      status: error?.status ?? null,
      message: error?.message ?? "Unknown password sign-in error."
    });
    errorMessage.textContent = "Could not sign in. Check that you have an existing account, your password is correct, and your email is verified.";
    errorMessage.hidden = false;
    submit.disabled = false;
    emailInput.disabled = false;
    passwordInput.disabled = false;
  }
}

async function signOutCustomer() {
  const { error } = await window.hopeSupabase.auth.signOut({ scope: "local" });
  if (error) throw error;
}

document.addEventListener("click", (event) => {
  const termsLink = event.target.closest("a[data-terms-link]");
  if (termsLink) {
    $("#checkout-dialog").close();
    return;
  }
  const button = event.target.closest("button");
  if (!button) return;

  if (button.hasAttribute("data-add")) {
    addToCart(button.dataset.add);
  } else if (button.hasAttribute("data-details")) {
    showProductDetails(button.dataset.details);
  } else if (button.hasAttribute("data-inc")) {
    changeCartQuantity(button.dataset.inc, 1);
  } else if (button.hasAttribute("data-dec")) {
    changeCartQuantity(button.dataset.dec, -1);
  } else if (button.hasAttribute("data-remove")) {
    state.cart.delete(button.dataset.remove);
    persistCart();
    renderCartCount();
    renderCart();
  } else if (button.hasAttribute("data-clear")) {
    state.cart.clear();
    persistCart();
    renderCartCount();
    showToast("Cart cleared.");
    renderCart();
  } else if (button.hasAttribute("data-close")) {
    button.closest("dialog")?.close();
  } else if (button.hasAttribute("data-checkout")) {
    $("#cart-dialog").close();
    void openCheckout();
  } else if (button.hasAttribute("data-order-reference")) {
    const order = state.orders.find((item) => item.transactionNo === button.dataset.orderReference);
    if (order) showStoreOrder(order);
    else showToast("That Hope ERP order is no longer in the loaded history. Refresh your orders.");
  } else if (button.hasAttribute("data-customer-signin")) {
    openCustomerSignIn();
  } else if (button.hasAttribute("data-refresh-orders")) {
    void refreshOrderHistory(true);
  } else if (button.hasAttribute("data-load-more-orders")) {
    void refreshOrderHistory();
  } else if (button.hasAttribute("data-view-orders")) {
    $("#info-dialog").close();
    document.querySelector("#order-history").scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (button.id === "customer-account") {
    if (state.user) {
      void signOutCustomer().then(() => refreshCustomerAccount()).catch((error) => {
        console.error("Hope Market could not sign out the customer.", error);
        showToast("Could not sign out. Try again.");
      });
    } else {
      openCustomerSignIn();
    }
  } else if (button.id === "open-cart") {
    renderCart();
  } else if (button.id === "mobile-menu") {
    const open = button.getAttribute("aria-expanded") !== "true";
    setMobileMenu(open);
  } else if (button.id === "refresh-catalog") {
    void refreshCatalog();
  } else if (button.hasAttribute("data-copy-order-code")) {
    void copyOrderAccessCode(button.dataset.copyOrderCode);
  }
});

document.addEventListener("submit", (event) => {
  if (event.target.id === "checkout-form") {
    void submitCheckout(event);
    return;
  }
  if (event.target.id === "customer-signin-form") {
    void submitCustomerSignIn(event);
    return;
  }
  if (event.target.id !== "product-detail-form") return;
  event.preventDefault();
  const input = $("#detail-quantity");
  const error = $("#detail-error");
  const quantity = validateQuantity(input.value);
  if (quantity === null) {
    error.textContent = "Enter a whole-number quantity from 1 to 99,999,999.";
    error.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return;
  }
  if (addToCart(state.selectedProductCode, quantity)) {
    $("#info-dialog").close();
  }
});

$("#search").addEventListener("input", (event) => {
  state.search = event.target.value;
  renderProducts();
});
$("#category").addEventListener("change", (event) => {
  state.category = event.target.value;
  renderProducts();
});
$("#sort").addEventListener("change", (event) => {
  state.sort = event.target.value;
  renderProducts();
});
$("#store-nav").addEventListener("click", (event) => {
  if (event.target.closest("a, button")) setMobileMenu(false);
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && !(dialog.id === "checkout-dialog" && state.checkoutPending)) dialog.close();
  });
});
$("#checkout-dialog").addEventListener("cancel", (event) => {
  if (state.checkoutPending) event.preventDefault();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setMobileMenu(false);
});

loadSavedCart();
renderOrderHistory();
updateCustomerAccountButton();
setStatus(state.mode);
renderProducts();
renderCartCount();
void refreshCatalog();
void refreshCustomerAccount();
window.hopeSupabase?.auth?.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
    window.setTimeout(() => {
      void refreshCustomerAccount();
      if (event === "TOKEN_REFRESHED" && state.mode === "auth-error") void refreshCatalog();
    }, 0);
  }
});
