import assert from "node:assert/strict";
import test from "node:test";
import {
  corsHeadersForOrigin,
  isApprovedStorefrontOrigin,
  parseApprovedStorefrontOrigins
} from "./storefront-cors.js";

test("CORS allows only explicitly configured development and storefront origins", () => {
  const configured = "http://127.0.0.1:5173,http://localhost:5173,https://hope.example/store,https://hopemarket.vercel.app";
  const origins = parseApprovedStorefrontOrigins(configured);
  assert(origins.has("http://127.0.0.1:5173"));
  assert(origins.has("http://localhost:5173"));
  assert(origins.has("https://hopemarket.vercel.app"));
  assert(!origins.has("https://evil.example"));
  assert(!origins.has("https://hopemarket.vercel.app.evil.example"));
  assert(!isApprovedStorefrontOrigin("https://evil.example", configured));
});

test("CORS rejects wildcard and malformed production configuration", () => {
  const origins = parseApprovedStorefrontOrigins("https://*.example.com,not-a-url,https://evil.example");
  assert(!origins.has("https://anything.example.com"));
  assert(origins.has("https://evil.example"));
});

test("CORS success and rejection responses expose origin-specific headers", () => {
  const success = corsHeadersForOrigin("http://127.0.0.1:5173", "http://127.0.0.1:5173");
  assert.equal(success["Access-Control-Allow-Origin"], "http://127.0.0.1:5173");
  assert.equal(success["Access-Control-Allow-Methods"], "POST, OPTIONS");
  assert(success["Access-Control-Allow-Headers"].includes("authorization"));
  assert.equal(success.Vary, "Origin");

  const rejected = corsHeadersForOrigin("https://evil.example", "");
  assert.equal(rejected["Access-Control-Allow-Origin"], undefined);
});
