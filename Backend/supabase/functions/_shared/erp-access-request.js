const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const controlCharacters = /[\u0000-\u001f\u007f]/;

export function parseAccessRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A valid access request is required.");
  }

  const firstName = typeof value.firstName === "string" ? value.firstName.trim() : "";
  const lastName = typeof value.lastName === "string" ? value.lastName.trim() : "";
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  if (!firstName || firstName.length > 80 || controlCharacters.test(firstName)
    || !lastName || lastName.length > 80 || controlCharacters.test(lastName)
    || email.length > 254 || !emailPattern.test(email)) {
    throw new TypeError("Enter a valid first name, last name, and email address.");
  }

  return {
    firstName,
    lastName,
    email,
    fullName: `${firstName} ${lastName}`
  };
}

export function getRequestClientIp(headers) {
  const cloudflareIp = headers.get("cf-connecting-ip")?.trim();
  if (cloudflareIp) return cloudflareIp;

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const addresses = forwardedFor.split(",").map((address) => address.trim()).filter(Boolean);
    return addresses.at(-1) ?? "";
  }

  return "";
}

export function isDuplicateInviteError(error) {
  const code = String(error?.code ?? "").toLowerCase();
  if (code === "email_exists" || code === "user_already_exists") return true;

  return error?.status === 422
    && /already (?:registered|exists)|user exists/i.test(String(error?.message ?? ""));
}
