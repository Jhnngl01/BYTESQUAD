import assert from "node:assert/strict";
import test from "node:test";
import {
  getRequestClientIp,
  isDuplicateInviteError,
  parseAccessRequest
} from "./erp-access-request.js";

test("normalizes names and email for a valid access request", () => {
  assert.deepEqual(parseAccessRequest({
    firstName: "  Ada ",
    lastName: " Lovelace  ",
    email: " ADA@EXAMPLE.COM "
  }), {
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    fullName: "Ada Lovelace"
  });
});

test("rejects malformed, oversized, and control-character access-request fields", () => {
  for (const value of [
    null,
    { firstName: "", lastName: "Lovelace", email: "ada@example.com" },
    { firstName: "Ada", lastName: "Lovelace", email: "not-an-email" },
    { firstName: "A".repeat(81), lastName: "Lovelace", email: "ada@example.com" },
    { firstName: "Ada\nAdmin", lastName: "Lovelace", email: "ada@example.com" }
  ]) {
    assert.throws(() => parseAccessRequest(value), TypeError);
  }
});

test("uses the trusted connection address for request throttling", () => {
  const cloudflareHeaders = new Headers({
    "cf-connecting-ip": "203.0.113.8",
    "x-forwarded-for": "198.51.100.1, 203.0.113.7"
  });
  assert.equal(getRequestClientIp(cloudflareHeaders), "203.0.113.8");
  assert.equal(getRequestClientIp(new Headers({
    "x-forwarded-for": "198.51.100.1, 203.0.113.7"
  })), "203.0.113.7");
});

test("identifies duplicate invitations without surfacing account existence", () => {
  assert.equal(isDuplicateInviteError({ code: "email_exists" }), true);
  assert.equal(isDuplicateInviteError({ status: 422, message: "User already registered" }), true);
  assert.equal(isDuplicateInviteError({ status: 500, message: "Mail service failed" }), false);
});
