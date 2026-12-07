import { getSupabase } from './supabase';

// "View as studio": the founder opens a studio's dashboard from admin.vanta.tattoo
// with a pass (see vanta-backend internal/viewas). The pass lives in this tab's
// sessionStorage only, so it never replaces anyone's real login and closing the
// tab ends it. Changes made with it save to that studio; the API logs each one.

const KEY = 'vanta-view-as';
export const ADMIN_URL = 'https://admin.vanta.tattoo/#studios';

function decode(token) {
  try {
    const payload = token.slice('vview.'.length).split('.')[0];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(decodeURIComponent(escape(json)));
    return claims?.sub && claims.exp ? claims : null;
  } catch {
    return null;
  }
}

export function startViewAs(token) {
  if (!token?.startsWith('vview.') || !decode(token)) return false;
  try { sessionStorage.setItem(KEY, token); return true; } catch { return false; }
}

// The current pass, or null. An expired pass is dropped.
export function getViewAs() {
  if (typeof window === 'undefined') return null;
  let token;
  try { token = sessionStorage.getItem(KEY); } catch { return null; }
  if (!token) return null;
  const claims = decode(token);
  if (!claims || claims.exp * 1000 <= Date.now()) {
    endViewAs();
    return null;
  }
  return {
    token,
    studioName: claims.studio || '',
    expiresAt: claims.exp * 1000,
    user: { id: claims.sub, email: claims.email || '' },
  };
}

export function endViewAs() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

// Same shape as supabase.auth.getSession(), answered from the pass when there is one.
export async function getStudioSession() {
  const view = getViewAs();
  if (view) return { data: { session: { access_token: view.token, user: view.user, viewAs: true } } };
  return getSupabase().auth.getSession();
}
