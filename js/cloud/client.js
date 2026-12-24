/** The Supabase client, if the app is set up for the cloud, and the signed-in session. */
export const CFG = window.MIS_SITIOS_CONFIG || {};
export let session = null;
export const setSession = (s) => {
  session = s;
};
export let sb = null;
try {
  if (CFG.supabaseUrl && CFG.supabaseKey && window.supabase)
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true },
    });
} catch {
  sb = null; // a broken configuration: the app works without the cloud
}
