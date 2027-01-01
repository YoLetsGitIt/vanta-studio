import { tr } from './form-i18n.mjs';

// When the server can't be reached, fetch() fails with the browser's own words: "Failed to fetch"
// (Chrome), "Load failed" (Safari), "NetworkError when attempting to fetch resource." (Firefox).
// Those aren't written for clients, and they don't mean the link is wrong.
export function unreachable(error) {
  return /failed to fetch|load failed|networkerror/i.test(String(error?.message ?? error ?? ''));
}

// What to tell the client about a failed request.
export function problem(error, fallback) {
  if (unreachable(error)) return tr('Please check your connection and try again.');
  return error?.message || fallback;
}
