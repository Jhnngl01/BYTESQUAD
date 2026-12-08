const MAX_QUANTITY = 99_999_999;
const MAX_ITEMS = 100;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeCheckoutPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A checkout object is required.");
  }

  const customerName = typeof value.customerName === "string" ? value.customerName.trim() : "";
  const address = typeof value.address === "string" ? value.address.trim() : "";
  const contactEmail = typeof value.contactEmail === "string" ? value.contactEmail.trim().toLowerCase() : "";
  const orderAccessCode = typeof value.orderAccessCode === "string"
    ? value.orderAccessCode.replace(/[\s-]/g, "").toUpperCase()
    : "";
  const paymentTerm = value.paymentTerm;
  const termsAccepted = value.termsAccepted;
  if (customerName.length < 2 || customerName.length > 20) {
    throw new TypeError("Enter a customer name between 2 and 20 characters.");
  }
  if (!address || address.length > 50) {
    throw new TypeError("Enter an address between 1 and 50 characters.");
  }
  if (
    contactEmail.length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)
  ) {
    throw new TypeError("Enter a valid contact email address.");
  }
  if (!/^[A-F0-9]{32}$/.test(orderAccessCode)) {
    throw new TypeError("A secure order access code is required.");
  }
  if (!["COD", "30D", "45D"].includes(paymentTerm)) {
    throw new TypeError("Choose COD, 30D, or 45D payment terms.");
  }
  if (termsAccepted !== true) {
    throw new TypeError("Read and acknowledge the test transaction terms before checkout.");
  }
  if (!UUID_V4.test(value.idempotencyKey ?? "")) {
    throw new TypeError("A valid secure checkout request key is required.");
  }
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > MAX_ITEMS) {
    throw new TypeError(`Choose between 1 and ${MAX_ITEMS} distinct products.`);
  }

  const seen = new Set();
  const items = value.items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new TypeError("Each cart item must contain a product code and quantity.");
    }
    if (Object.keys(item).some((key) => key !== "code" && key !== "quantity")) {
      throw new TypeError("Each cart item must contain only a product code and quantity.");
    }
    const code = typeof item.code === "string" ? item.code.trim().toUpperCase() : "";
    const quantity = item.quantity;
    if (!/^[A-Z0-9]{1,6}$/.test(code)) {
      throw new TypeError("A cart item has an invalid product code.");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new TypeError(`Quantity for ${code} must be a whole number from 1 to ${MAX_QUANTITY}.`);
    }
    if (seen.has(code)) throw new TypeError(`Product ${code} appears more than once in the cart.`);
    seen.add(code);
    return { code, quantity };
  }).sort((left, right) => left.code.localeCompare(right.code));

  return {
    customerName,
    address,
    contactEmail,
    orderAccessCode,
    paymentTerm,
    termsAccepted,
    items,
    idempotencyKey: value.idempotencyKey.toLowerCase()
  };
}
