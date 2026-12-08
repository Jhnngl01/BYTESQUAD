import assert from "node:assert/strict";
import test from "node:test";
import {
  createStorefrontOrderLookupHandler,
  getTrustedStorefrontClientAddress
} from "./storefront-order-lookup.js";

const accessCode = "0123456789ABCDEF0123456789ABCDEF";

function createHandler(overrides = {}) {
  const calls = { rateLimit: [], lookup: [], logs: [] };
  const handler = createStorefrontOrderLookupHandler({
    isApprovedOrigin: (origin) => origin === "https://store.example",
    corsHeaders: () => ({ "Content-Type": "application/json" }),
    getClientAddress: () => "192.0.2.10",
    consumeRateLimit: async (...args) => {
      calls.rateLimit.push(args);
      return { allowed: true, error: null };
    },
    lookupOrder: async (...args) => {
      calls.lookup.push(args);
      return { data: { transactionNo: "HM123456" }, error: null };
    },
    logError: (...args) => calls.logs.push(args),
    ...overrides
  });
  return { handler, calls };
}

function lookupRequest(body, options = {}) {
  return new Request("https://project.example/functions/v1/storefront-order-lookup", {
    method: options.method ?? "POST",
    headers: {
      Origin: options.origin ?? "https://store.example",
      "Content-Type": "application/json"
    },
    body: options.body ?? JSON.stringify(body)
  });
}

test("lookup rejects unapproved origins before accessing rate limits or order data", async () => {
  const { handler, calls } = createHandler();
  const response = await handler(lookupRequest(
    { transactionNo: "HM123456", accessCode },
    { origin: "https://attacker.example" }
  ));
  assert.equal(response.status, 403);
  assert.deepEqual(calls.rateLimit, []);
  assert.deepEqual(calls.lookup, []);
});

test("lookup rate limits before checking an access code", async () => {
  const { handler, calls } = createHandler({
    consumeRateLimit: async (...args) => {
      calls.rateLimit.push(args);
      return { allowed: false, error: null };
    }
  });
  const response = await handler(lookupRequest({ transactionNo: "HM123456", accessCode }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "900");
  assert.deepEqual(calls.lookup, []);
});

test("lookup fails closed when the rate-limit service fails", async () => {
  const { handler, calls } = createHandler({
    consumeRateLimit: async () => ({ allowed: false, error: { code: "XX000" } })
  });
  const response = await handler(lookupRequest({ transactionNo: "HM123456", accessCode }));
  assert.equal(response.status, 503);
  assert.deepEqual(calls.lookup, []);
});

test("lookup rejects oversized request bodies before parsing or querying", async () => {
  const { handler, calls } = createHandler();
  const response = await handler(lookupRequest({}, {
    body: JSON.stringify({ transactionNo: "HM123456", accessCode, padding: "x".repeat(1100) })
  }));
  assert.equal(response.status, 413);
  assert.deepEqual(calls.rateLimit, []);
  assert.deepEqual(calls.lookup, []);
});

test("invalid access-code formats are rate limited but never reach the lookup RPC", async () => {
  const { handler, calls } = createHandler();
  const response = await handler(lookupRequest({ transactionNo: "HM123456", accessCode: "wrong" }));
  assert.equal(response.status, 400);
  assert.deepEqual(calls.rateLimit, [["192.0.2.10", "HM123456"]]);
  assert.deepEqual(calls.lookup, []);
});

test("a transaction and incorrect valid-format code are rejected without revealing order existence", async () => {
  const { handler, calls } = createHandler({
    lookupOrder: async (...args) => {
      calls.lookup.push(args);
      return { data: null, error: { code: "42501", message: "invalid order or code" } };
    }
  });
  const response = await handler(lookupRequest({ transactionNo: "hm123456", accessCode }));
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: "The transaction number or access code is invalid."
  });
  assert.deepEqual(calls.lookup, [["HM123456", accessCode]]);
});

test("valid lookup returns only the RPC result for its transaction and access code", async () => {
  const order = { transactionNo: "HM123456", items: [] };
  const { handler, calls } = createHandler({
    lookupOrder: async (...args) => {
      calls.lookup.push(args);
      return { data: order, error: null };
    }
  });
  const response = await handler(lookupRequest({
    transactionNo: " hm123456 ",
    accessCode: "0123-4567 89abcdef0123456789abcdef"
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { order });
  assert.deepEqual(calls.rateLimit, [["192.0.2.10", "HM123456"]]);
  assert.deepEqual(calls.lookup, [["HM123456", accessCode]]);
});

test("lookup rejects an RPC response for a different transaction", async () => {
  const { handler } = createHandler({
    lookupOrder: async () => ({
      data: { transactionNo: "HM654321" },
      error: null
    })
  });
  const response = await handler(lookupRequest({ transactionNo: "HM123456", accessCode }));
  assert.equal(response.status, 502);
});

test("lookup logs do not include an access code when the RPC fails", async () => {
  const { handler, calls } = createHandler({
    lookupOrder: async () => ({ data: null, error: { code: "XX000" } })
  });
  const response = await handler(lookupRequest({ transactionNo: "HM123456", accessCode }));
  assert.equal(response.status, 502);
  assert.equal(JSON.stringify(calls.logs).includes(accessCode), false);
});

test("client address uses the trusted gateway address and rejects missing addresses", () => {
  assert.equal(
    getTrustedStorefrontClientAddress(new Headers({
      "cf-connecting-ip": "192.0.2.15",
      "x-forwarded-for": "198.51.100.10, 192.0.2.20"
    })),
    "192.0.2.15"
  );
  assert.equal(
    getTrustedStorefrontClientAddress(new Headers({ "x-forwarded-for": "198.51.100.10, 192.0.2.20" })),
    "192.0.2.20"
  );
  assert.equal(getTrustedStorefrontClientAddress(new Headers()), null);
});
