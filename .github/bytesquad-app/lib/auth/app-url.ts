export function getAppOrigin() {
  const configuredUrl = process.env.APP_URL;
  if (!configuredUrl) {
    throw new Error("APP_URL is not configured.");
  }

  const appUrl = new URL(configuredUrl);
  const isLocalHttp = appUrl.protocol === "http:" && appUrl.hostname === "localhost";
  if (
    (appUrl.protocol !== "https:" && !isLocalHttp) ||
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== "/" ||
    appUrl.search ||
    appUrl.hash
  ) {
    throw new Error("APP_URL must be an HTTPS origin (or localhost during development).");
  }

  return appUrl.origin;
}