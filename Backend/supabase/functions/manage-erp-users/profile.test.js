import assert from "node:assert/strict";
import test from "node:test";
import { getProfileName } from "./profile.js";

test("full_name takes priority over other profile metadata", () => {
  assert.equal(
    getProfileName({
      full_name: "John Angelo Juanillo",
      first_name: "Other",
      last_name: "Person",
      name: "Fallback"
    }),
    "John Angelo Juanillo"
  );
});

test("first and last name metadata are combined when full_name is absent", () => {
  assert.equal(
    getProfileName({ first_name: "John Angelo", last_name: "Juanillo" }),
    "John Angelo Juanillo"
  );
});

test("name metadata is used after full_name and first/last metadata", () => {
  assert.equal(getProfileName({ name: "Hope User" }), "Hope User");
});

test("missing profile name remains null so email stays a separate field", () => {
  assert.equal(getProfileName({ email: "hope@example.test" }), null);
});
