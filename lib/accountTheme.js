'use client';

// The dashboard theme follows the account (Supabase user metadata, studio_theme), so it's
// the same on every browser and phone. Each browser still keeps its own copy (lib/theme),
// which paints before anything loads; this records whose it is, and whether the latest
// choice has reached the account yet (it may have been made offline).
import { getSupabase } from './supabase';
import { getTheme, savedTheme, setTheme, validTheme } from './theme';
import { getViewAs } from './viewAs';

const KEY = 'vanta-theme-account'; // { id, unsaved }
export const THEME_CHANGED = 'vanta:theme-changed';
let choices = 0; // an answer still on its way must not undo a newer choice

function record() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? null; } catch { return null; }
}
function remember(id, unsaved = false) {
  try { localStorage.setItem(KEY, JSON.stringify({ id, unsaved })); } catch { /* private mode */ }
}

function show(theme) {
  if (theme === getTheme() && theme === savedTheme()) return;
  setTheme(theme);
  window.dispatchEvent(new Event(THEME_CHANGED));
}

async function saveToAccount(id, theme) {
  const turn = choices;
  remember(id, true);
  try {
    const { error } = await getSupabase().auth.updateUser({ data: { studio_theme: theme } });
    if (!error && turn === choices) remember(id, false);
  } catch { /* offline: tried again next time the dashboard opens */ }
}

// The person picked a theme in Settings.
export function chooseAccountTheme(theme) {
  const next = setTheme(theme);
  if (getViewAs()) return next; // looking at someone else's studio: theirs isn't ours to change
  choices += 1;
  getSupabase().auth.getSession().then(({ data: { session } }) => {
    if (session?.user) saveToAccount(session.user.id, next);
  }).catch(() => {});
  return next;
}

// The dashboard opened for this person: use their account's theme.
export async function syncAccountTheme(user) {
  if (!user?.id || getViewAs()) return;
  const known = record();
  const mine = known?.id === user.id;
  if (mine && known.unsaved) { saveToAccount(user.id, getTheme()); return; }
  // Just signed in on this browser: the session says, before the page shows.
  if (!mine && validTheme(user.user_metadata?.studio_theme)) {
    show(user.user_metadata.studio_theme);
    remember(user.id);
  }
  // The stored session can be an hour old; ask, in case it was changed elsewhere since.
  const turn = choices;
  let account;
  try {
    const { data, error } = await getSupabase().auth.getUser();
    if (error || data?.user?.id !== user.id) return;
    account = data.user.user_metadata?.studio_theme;
  } catch { return; }
  if (turn !== choices) return;
  if (validTheme(account)) { show(account); remember(user.id); return; }
  // Nothing on the account yet. A theme picked here before this existed is theirs, unless
  // someone else was the last to use this browser: then theirs is the default.
  if (known && !mine) { show('dark'); remember(user.id); return; }
  if (savedTheme()) saveToAccount(user.id, savedTheme());
  else remember(user.id);
}
