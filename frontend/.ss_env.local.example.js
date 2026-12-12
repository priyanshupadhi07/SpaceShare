/* SpaceShare local runtime config — TEMPLATE (safe to commit, contains no secret).
   ---------------------------------------------------------------------------
   Copy this file to  frontend/.ss_env.local.js  and paste your own values.
   ss-backend.js reads window.SS_ENV; without it the frontend falls back to the
   local Supabase CLI defaults (http://127.0.0.1:54321) and stays in demo mode.

   Put the PUBLISHABLE (anon) key here. It is a public value: every table it
   can touch is guarded by row-level security, and the booking RPCs re-check
   ownership inside Postgres on every call.

   NEVER put the secret (service_role) key in a browser file. That key bypasses
   RLS entirely and belongs only on a server or in an Edge Function.

   After `supabase start`, print the publishable key with:
       supabase inspect platform python:settings --fields publishable_key
   or open http://127.0.0.1:54323  (Supabase Studio) and copy it from
   Project Settings -> API keys -> Publishable key.                                     */
window.SS_ENV = {
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_ANON_KEY: 'paste-your-publishable-key-here'
};
