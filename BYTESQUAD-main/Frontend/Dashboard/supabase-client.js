(() => {
  const config = window.HOPE_SUPABASE_CONFIG;
  const createClient = window.supabase?.createClient;

  if (!config?.url || !config?.publishableKey || !createClient) {
    window.hopeSupabaseError = new Error("Supabase configuration or the Supabase browser SDK is unavailable.");
    console.error(window.hopeSupabaseError.message);
    return;
  }

  window.hopeSupabase = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
})();
