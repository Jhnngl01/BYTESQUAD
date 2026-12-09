import assert from "node:assert/strict";
import test from "node:test";
import {
  ensureStorefrontSession,
  getVerifiedStorefrontUser,
  loadStorefrontCatalog,
  loadStorefrontOrderByCode,
  loadStorefrontOrders,
  loadStorefrontProfile,
  signInStorefrontWithPassword,
  submitStorefrontCheckout
} from "./storefront-api.js";

test("catalog loading uses the server catalog function and validates its response", async () => {
  const expected = { products: [{ prodcode: "PC0001" }], priceHistory: [] };
  const calls = [];
  const result = await loadStorefrontCatalog({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: expected, error: null };
      }
    }
  });
  assert.deepEqual(calls, [["storefront-catalog", { body: {} }]]);
  assert.equal(result, expected);
  await assert.rejects(loadStorefrontCatalog({
    functions: { invoke: async () => ({ data: { products: [] }, error: null }) }
  }), /response was incomplete/);
});

test("catalog function errors retain the HTTP status and safe response message", async () => {
  const context = new Response(JSON.stringify({ error: "Catalog unavailable." }), {
    status: 503,
    headers: { "Content-Type": "application/json" }
  });
  await assert.rejects(
    loadStorefrontCatalog({
      functions: { invoke: async () => ({ data: null, error: { message: "Edge function failed", context } }) }
    }),
    (error) => error.message === "Catalog unavailable." && error.status === 503
  );
});

test("password sign-in uses an existing account without creating one", async () => {
  let request;
  const user = { id: "customer-1", email_confirmed_at: "2025-01-01T00:00:00Z" };
  const session = { user };
  const result = await signInStorefrontWithPassword({
    auth: {
      signInWithPassword: async (value) => {
        request = value;
        return { data: { user, session }, error: null };
      }
    }
  }, " customer@example.test ", "correct-password");
  assert.deepEqual(request, {
    email: "customer@example.test",
    password: "correct-password"
  });
  assert.equal(result.user, user);
  assert.equal(result.session, session);
  await assert.rejects(signInStorefrontWithPassword({
    auth: { signUp: async () => { throw new Error("must not create accounts"); } }
  }, "customer@example.test", "password"), /password sign-in is unavailable/);
});

test("the verified-account helper accepts only verified Supabase users", async () => {
  assert.equal(await getVerifiedStorefrontUser({
    auth: { getUser: async () => ({ data: { user: { email: "test@example.test" } }, error: null }) }
  }), null);
  const verified = { email: "test@example.test", email_confirmed_at: "2025-01-01T00:00:00Z" };
  assert.equal(await getVerifiedStorefrontUser({
    auth: { getUser: async () => ({ data: { user: verified }, error: null }) }
  }), verified);
});

test("guest checkout creates an anonymous session without requiring a verified email", async () => {
  const anonymousUser = { id: "guest-user", is_anonymous: true };
  let signInCalls = 0;
  assert.equal(await ensureStorefrontSession({
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInAnonymously: async () => {
        signInCalls += 1;
        return { data: { session: { user: anonymousUser } }, error: null };
      }
    }
  }), anonymousUser);
  assert.equal(signInCalls, 1);
});

test("checkout invokes the server and rejects a success response without a transaction number", async () => {
  const order = { transactionNo: "HM000001" };
  const calls = [];
  const payload = {
    customerName: "Sample Customer",
    address: "Test address",
    contactEmail: "customer@example.test",
    orderAccessCode: "0123456789ABCDEF0123456789ABCDEF",
    items: [{ code: "PC0001", quantity: 1 }]
  };
  assert.equal(await submitStorefrontCheckout({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: { order }, error: null };
      }
    }
  }, payload), order);
  assert.deepEqual(calls, [["storefront-checkout", { body: payload }]]);
  await assert.rejects(submitStorefrontCheckout({
    functions: { invoke: async () => ({ data: { order: {} }, error: null }) }
  }), /saved transaction/);
});

test("order lookup sends the transaction number and normalized access code", async () => {
  const order = { transactionNo: "HM000001" };
  const calls = [];
  assert.equal(await loadStorefrontOrderByCode({
    functions: {
      invoke: async (...args) => {
        calls.push(args);
        return { data: { order }, error: null };
      }
    }
  }, " hm000001 ", "0123-4567 89abcdef0123456789abcdef"), order);
  assert.deepEqual(calls, [[
    "storefront-order-lookup",
    { body: { transactionNo: "HM000001", accessCode: "0123456789ABCDEF0123456789ABCDEF" } }
  ]]);
});

test("profile and order history are read through ownership-checked RPCs", async () => {
  const calls = [];
  const client = {
    rpc: async (...args) => {
      calls.push(args);
      return args[0] === "storefront_customer_profile"
        ? { data: { customerNo: "C0001" }, error: null }
        : { data: { orders: [], hasMore: false }, error: null };
    }
  };
  assert.deepEqual(await loadStorefrontProfile(client), { customerNo: "C0001" });
  assert.deepEqual(await loadStorefrontOrders(client, { limit: 20, offset: 40 }), { orders: [], hasMore: false });
  assert.deepEqual(calls, [
    ["storefront_customer_profile"],
    ["storefront_order_history", { p_limit: 20, p_offset: 40 }]
  ]);
});
