function apiError(error) {
  const wrapped = new Error(error?.message || "The Hope Market service could not be reached.");
  wrapped.code = error?.code ?? null;
  wrapped.status = error?.status ?? null;
  wrapped.cause = error;
  return wrapped;
}

async function invoke(client, name, body) {
  if (typeof client?.functions?.invoke !== "function") {
    throw new TypeError("The initialized Supabase client does not support Edge Functions.");
  }
  const { data, error } = await client.functions.invoke(name, { body });
  if (error) {
    const response = error.context;
    if (response instanceof Response) {
      let payload;
      try {
        payload = await response.clone().json();
      } catch {
        payload = null;
      }
      if (payload && typeof payload.error === "string") {
        const wrapped = new Error(payload.error);
        wrapped.code = payload.code ?? error.code ?? null;
        wrapped.status = response.status;
        wrapped.cause = error;
        throw wrapped;
      }
      const wrapped = apiError(error);
      wrapped.status = response.status;
      throw wrapped;
    }
    throw apiError(error);
  }
  return data;
}

export async function loadStorefrontCatalog(client) {
  const data = await invoke(client, "storefront-catalog", {});
  if (!data || !Array.isArray(data.products) || !Array.isArray(data.priceHistory)) {
    throw new TypeError("The Hope Market catalog response was incomplete.");
  }
  return data;
}

export async function signInStorefrontWithPassword(client, email, password) {
  if (typeof client?.auth?.signInWithPassword !== "function") {
    throw new TypeError("Supabase password sign-in is unavailable.");
  }
  const result = await client.auth.signInWithPassword({
    email: String(email ?? "").trim(),
    password: String(password ?? "")
  });
  if (result.error) throw apiError(result.error);
  if (!result.data?.user || !result.data?.session) {
    throw new TypeError("Supabase did not return an authenticated customer session.");
  }
  return result.data;
}

export async function getVerifiedStorefrontUser(client) {
  if (typeof client?.auth?.getUser !== "function") {
    throw new TypeError("Supabase email verification is unavailable.");
  }
  const { data, error } = await client.auth.getUser();
  if (error) {
    if (error.name === "AuthSessionMissingError" || error.status === 401) return null;
    throw apiError(error);
  }
  const user = data?.user;
  return user?.email && user.email_confirmed_at ? user : null;
}

export async function ensureStorefrontSession(client) {
  if (typeof client?.auth?.getSession !== "function") {
    throw new TypeError("Supabase customer sessions are unavailable.");
  }
  const { data, error } = await client.auth.getSession();
  if (error) throw apiError(error);
  if (data?.session?.user) return data.session.user;

  if (typeof client.auth.signInAnonymously !== "function") {
    throw new TypeError("Guest checkout is unavailable.");
  }
  const result = await client.auth.signInAnonymously();
  if (result.error) throw apiError(result.error);
  if (!result.data?.session?.user) {
    throw new TypeError("Supabase did not create a guest checkout session.");
  }
  return result.data.session.user;
}

export async function submitStorefrontCheckout(client, payload) {
  const data = await invoke(client, "storefront-checkout", payload);
  if (!data?.order || typeof data.order.transactionNo !== "string") {
    throw new TypeError("The checkout response did not include a saved transaction.");
  }
  return data.order;
}

export async function loadStorefrontOrderByCode(client, transactionNo, accessCode) {
  const data = await invoke(client, "storefront-order-lookup", {
    transactionNo: String(transactionNo ?? "").trim().toUpperCase(),
    accessCode: String(accessCode ?? "").replace(/[\s-]/g, "").toUpperCase()
  });
  if (!data?.order || typeof data.order.transactionNo !== "string") {
    throw new TypeError("The order lookup response was incomplete.");
  }
  return data.order;
}

export async function loadStorefrontProfile(client) {
  if (typeof client?.rpc !== "function") throw new TypeError("Supabase order access is unavailable.");
  const { data, error } = await client.rpc("storefront_customer_profile");
  if (error) throw apiError(error);
  return data;
}

export async function loadStorefrontOrders(client, { limit = 20, offset = 0 } = {}) {
  if (typeof client?.rpc !== "function") throw new TypeError("Supabase order access is unavailable.");
  const { data, error } = await client.rpc("storefront_order_history", {
    p_limit: limit,
    p_offset: offset
  });
  if (error) throw apiError(error);
  if (!data || !Array.isArray(data.orders) || typeof data.hasMore !== "boolean") {
    throw new TypeError("The Hope Market order-history response was incomplete.");
  }
  return data;
}
