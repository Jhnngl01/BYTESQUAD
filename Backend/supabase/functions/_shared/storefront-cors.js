export function parseApprovedStorefrontOrigins(configuredOrigins) {
  const origins = new Set();
  for (const value of String(configuredOrigins ?? "").split(",")) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(trimmed);
      if ((url.protocol === "https:" || url.protocol === "http:")
        && url.username === ""
        && url.password === ""
        && url.pathname === "/"
        && url.search === ""
        && url.hash === ""
        && !trimmed.includes("*")) {
        origins.add(url.origin);
      }
    } catch {
      // Ignore malformed production-origin configuration.
    }
  }
  return origins;
}

export function corsHeadersForOrigin(origin, configuredOrigins) {
  const headers = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };
  if (origin && parseApprovedStorefrontOrigins(configuredOrigins).has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function isApprovedStorefrontOrigin(origin, configuredOrigins) {
  return Boolean(origin) && parseApprovedStorefrontOrigins(configuredOrigins).has(origin);
}
