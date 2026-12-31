import { createClient } from '@supabase/supabase-js';

let _client;
export function getSupabase() {
  if (!_client) _client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  return _client;
}

export function resetSupabaseClient() {
  _client = null;
}

// Client-facing pages (the consent form, the booking form) keep their own sign-in, under a
// different storage key. On a shared device (the front-desk iPad) the studio's dashboard
// login is never taken for the client's, and a client's sign-in never replaces it or waits
// there for the next person (they're signed out once they've sent the form).
let _clientPages;
export const CLIENT_AUTH_STORAGE_KEY = 'vanta-client-auth';
export function getClientSupabase() {
  if (!_clientPages) _clientPages = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { storageKey: CLIENT_AUTH_STORAGE_KEY } },
  );
  return _clientPages;
}

// After a client sends a form: their saved details first (if any), then sign them out of
// this device. Waits at most a few seconds, so leaving the page is never held up.
export async function finishClientSession(saveDetails) {
  const client = getClientSupabase();
  const steps = (async () => {
    if (saveDetails) await client.auth.updateUser({ data: saveDetails }).catch(() => {});
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  })();
  await Promise.race([steps, new Promise(resolve => setTimeout(resolve, 3000))]);
}
