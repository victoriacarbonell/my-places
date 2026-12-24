/*!
 * Mis sitios — cloud configuration
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * Supabase project URL and publishable (anon) key. Both are public by design:
 * access to data is enforced by Row Level Security (see supabase/schema.sql).
 * Leave them empty to run the app in local-only mode. On Vercel, the build writes them from
 * the SUPABASE_URL and SUPABASE_ANON_KEY environment variables.
 *
 * captcha is the public Cloudflare Turnstile site key (see js/captcha.js); its secret key goes
 * only in Supabase (Authentication → Attack Protection). Empty = no check.
 */
window.MIS_SITIOS_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
  captcha: '0x4AAAAAAG-kkeFrRFj4y1GY',
};
