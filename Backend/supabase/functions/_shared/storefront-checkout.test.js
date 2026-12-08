import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCheckoutPayload } from "./storefront-checkout.js";

const validPayload = () => ({
  customerName: "Sample Customer",
  address: "Test address",
  contactEmail: "Customer@Example.Test",
  orderAccessCode: "0123456789abcdef0123456789abcdef",
  paymentTerm: "COD",
  termsAccepted: true,
  items: [{ code: "pc0001", quantity: 2 }],
  idempotencyKey: "9b26fd33-c141-4f4d-aaf1-97b534501210"
});

test("checkout payload normalizes identity, terms, codes, quantities, and item order", () => {
  const payload = validPayload();
  payload.customerName = " Sample Customer ";
  payload.items = [
    { code: "pr0002", quantity: 3 },
    { code: "pc0001", quantity: 1 }
  ];
  assert.deepEqual(normalizeCheckoutPayload(payload), {
    customerName: "Sample Customer",
    address: "Test address",
    contactEmail: "customer@example.test",
    orderAccessCode: "0123456789ABCDEF0123456789ABCDEF",
    paymentTerm: "COD",
    termsAccepted: true,
    items: [{ code: "PC0001", quantity: 1 }, { code: "PR0002", quantity: 3 }],
    idempotencyKey: "9b26fd33-c141-4f4d-aaf1-97b534501210"
  });
});

test("checkout rejects fractional quantities, duplicate products, and malformed request keys", () => {
  const fractional = validPayload();
  fractional.items[0].quantity = 1.01;
  assert.throws(() => normalizeCheckoutPayload(fractional), /whole number/);

  const duplicates = validPayload();
  duplicates.items = [{ code: "PC0001", quantity: 1 }, { code: "pc0001", quantity: 2 }];
  assert.throws(() => normalizeCheckoutPayload(duplicates), /appears more than once/);

  const invalidKey = validPayload();
  invalidKey.idempotencyKey = "not-a-uuid";
  assert.throws(() => normalizeCheckoutPayload(invalidKey), /secure checkout request key/);
});

test("checkout rejects extra order fields and unsupported payment terms", () => {
  const extraField = validPayload();
  extraField.items[0].price = 1;
  assert.throws(() => normalizeCheckoutPayload(extraField), /product code and quantity/);

  const invalidTerm = validPayload();
  invalidTerm.paymentTerm = "PAID";
  assert.throws(() => normalizeCheckoutPayload(invalidTerm), /payment terms/);

  const missingAcknowledgement = validPayload();
  missingAcknowledgement.termsAccepted = false;
  assert.throws(() => normalizeCheckoutPayload(missingAcknowledgement), /acknowledge/);
});

test("checkout validates a contact email and high-entropy order access code", () => {
  const alternateEmail = validPayload();
  alternateEmail.contactEmail = "Guest@Outlook.Example";
  assert.equal(normalizeCheckoutPayload(alternateEmail).contactEmail, "guest@outlook.example");

  const invalidEmail = validPayload();
  invalidEmail.contactEmail = "not-an-email";
  assert.throws(() => normalizeCheckoutPayload(invalidEmail), /valid contact email/);

  const missingAddress = validPayload();
  missingAddress.address = "";
  assert.throws(() => normalizeCheckoutPayload(missingAddress), /Enter an address/);

  const invalidCode = validPayload();
  invalidCode.orderAccessCode = "easy-to-guess";
  assert.throws(() => normalizeCheckoutPayload(invalidCode), /secure order access code/);
});
