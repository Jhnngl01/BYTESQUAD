const TRANSACTION_NUMBER_PATTERN = /^HM[0-9]{6}$/;
const ACCESS_CODE_PATTERN = /^[A-F0-9]{32}$/;
const MAX_REQUEST_BYTES = 1024;

function normalizedTransactionNumber(value) {
  if (typeof value !== "string") return null;
  const transactionNo = value.trim().toUpperCase();
  return TRANSACTION_NUMBER_PATTERN.test(transactionNo) ? transactionNo : null;
}

function normalizedAccessCode(value) {
  if (typeof value !== "string") return null;
  const accessCode = value.replace(/[\s-]/g, "").toUpperCase();
  return ACCESS_CODE_PATTERN.test(accessCode) ? accessCode : null;
}

async function readLimitedBody(request) {
  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return { tooLarge: true, text: "" };
  }
  if (!request.body) return { tooLarge: false, text: "" };

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return { tooLarge: true, text: "" };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, text: new TextDecoder().decode(bytes) };
}

export function createStorefrontOrderLookupHandler({
  isApprovedOrigin,
  corsHeaders,
  getClientAddress,
  consumeRateLimit,
  lookupOrder,
  logError = (event, code) => console.error(event, { code })
}) {
  function respond(request, status, body, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders(request), ...extraHeaders }
    });
  }

  return async function handleOrderLookup(request) {
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") {
      if (!isApprovedOrigin(origin)) return respond(request, 403, { error: "Origin not allowed." });
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    if (origin && !isApprovedOrigin(origin)) return respond(request, 403, { error: "Origin not allowed." });
    if (request.method !== "POST") return respond(request, 405, { error: "Method not allowed." });

    const clientAddress = getClientAddress(request.headers);
    if (!clientAddress) {
      return respond(request, 503, { error: "Order lookup is temporarily unavailable." });
    }

    let rawBody;
    try {
      const { text, tooLarge } = await readLimitedBody(request);
      if (tooLarge) {
        return respond(request, 413, { error: "The order lookup request is too large." });
      }
      rawBody = text;
    } catch {
      logError("Storefront order lookup request could not be read.", null);
      return respond(request, 400, { error: "A valid order lookup request is required." });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      body = null;
    }

    const requestedTransactionNo = body && typeof body === "object" && !Array.isArray(body)
      ? body.transactionNo
      : null;
    const transactionNo = normalizedTransactionNumber(requestedTransactionNo);

    let rateLimit;
    try {
      rateLimit = await consumeRateLimit(clientAddress, transactionNo);
    } catch {
      logError("Storefront order lookup rate limiter failed.", null);
      return respond(request, 503, { error: "Order lookup is temporarily unavailable." });
    }
    if (rateLimit.error) {
      logError("Storefront order lookup rate limiter failed.", rateLimit.error.code ?? null);
      return respond(request, 503, { error: "Order lookup is temporarily unavailable." });
    }
    if (rateLimit.allowed !== true) {
      return respond(
        request,
        429,
        { error: "Too many order lookup attempts. Try again later." },
        { "Retry-After": "900" }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(request, 400, { error: "A valid order lookup request is required." });
    }

    const accessCode = normalizedAccessCode(body.accessCode);
    if (!transactionNo || !accessCode) {
      return respond(request, 400, { error: "The transaction number or access code is invalid." });
    }

    let lookup;
    try {
      lookup = await lookupOrder(transactionNo, accessCode);
    } catch {
      logError("Storefront order lookup RPC failed.", null);
      return respond(request, 502, { error: "The transaction number or access code is invalid." });
    }
    if (lookup.error) {
      if (lookup.error.code === "42501" || lookup.error.code === "22023") {
        return respond(request, 404, { error: "The transaction number or access code is invalid." });
      }
      logError("Storefront order lookup RPC failed.", lookup.error.code ?? null);
      return respond(request, 502, { error: "Order lookup is temporarily unavailable." });
    }
    if (
      !lookup.data
      || typeof lookup.data.transactionNo !== "string"
      || lookup.data.transactionNo !== transactionNo
    ) {
      logError("Storefront order lookup RPC returned an invalid response.", null);
      return respond(request, 502, { error: "Order lookup is temporarily unavailable." });
    }

    return respond(request, 200, { order: lookup.data });
  };
}

export function getTrustedStorefrontClientAddress(headers) {
  const cloudflareAddress = headers.get("cf-connecting-ip")?.trim();
  const forwardedAddresses = headers.get("x-forwarded-for")
    ?.split(",")
    .map((address) => address.trim())
    .filter(Boolean);
  const address = cloudflareAddress || forwardedAddresses?.at(-1);
  if (!address) return null;

  const ipv4Parts = address.split(".");
  if (
    ipv4Parts.length === 4
    && ipv4Parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  ) {
    return ipv4Parts.map(Number).join(".");
  }
  if (address.includes(":") && /^[0-9a-f:.]+$/i.test(address)) return address.toLowerCase();
  return null;
}
