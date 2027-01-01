// Client forms (booking link, walk-in, consent, availability) in the visitor's own
// language: English, Korean, Simplified Chinese or Japanese, picked from the phone or
// computer's language list (or ?lang=ko|zh|ja|en). The same languages as the apps. Text is keyed by
// its English wording in form-translations.mjs;
// anything without a translation shows in English. Separate from lib/i18n.js, which is
// the dashboard's own language setting; the same module as the website's lib/i18n.mjs.
//
// Pages render English first (the static HTML), then switch once React has hydrated,
// so the server and client markup always match. Components that show text call
// useFormLang() (lib/useFormLang.js) so they re-render when the language is picked.
//
// Never translate values sent to the server or compared in code: only what people read.

import catalog from './form-translations.mjs';

export const LANGS = ['en', 'ko', 'zh', 'ja'];
const CATALOG_KEY = { ko: 'ko', zh: 'zh-Hans', ja: 'ja' };
const DATE_LOCALE = { en: 'en-AU', ko: 'ko-KR', zh: 'zh-CN', ja: 'ja-JP' };
const HTML_LANG = { en: 'en', ko: 'ko', zh: 'zh-Hans', ja: 'ja' };

let current = 'en';
let started = false;
let titleEn = null;
let titleShown = null;
let titleWatcher = null;
const listeners = new Set();

/** Language from a browser language list, e.g. ['ko-KR', 'en'] → 'ko'. First supported one wins. */
export function pickLang(list) {
  for (const raw of list || []) {
    const tag = String(raw || '').toLowerCase();
    if (tag.startsWith('ko')) return 'ko';
    if (tag.startsWith('zh')) return 'zh';
    if (tag.startsWith('ja')) return 'ja';
    if (tag.startsWith('en')) return 'en';
  }
  return 'en';
}

function detect() {
  try {
    const asked = new URLSearchParams(window.location.search).get('lang');
    if (asked) return pickLang([asked]);
  } catch { /* no window */ }
  try {
    const nav = window.navigator;
    return pickLang(nav.languages?.length ? nav.languages : [nav.language]);
  } catch {
    return 'en';
  }
}

export function lang() { return current; }

/** The space between two sentences: none in Chinese or Japanese, whose sentences end in 。 */
export function gap() { return current === 'zh' || current === 'ja' ? '' : ' '; }

// Any title other than the one shown here is a new English one (the page's own, or Next putting it back).
function showTitle() {
  if (document.title !== titleShown) titleEn = document.title;
  const [first, ...rest] = titleEn.split(' | ');
  titleShown = [tr(first), ...rest].join(' | ');
  if (document.title !== titleShown) document.title = titleShown;
}

/** For tests and previews. */
export function setLang(next) {
  const value = LANGS.includes(next) ? next : 'en';
  if (value === current) return;
  current = value;
  try { document.documentElement.lang = HTML_LANG[value]; } catch { /* no document */ }
  // The tab title too ("Studio booking | Vanta" → "스튜디오 예약 | Vanta"); English is kept to switch back.
  // Next writes the English title back just after hydration, so a watcher on <head> puts it back.
  try {
    showTitle();
    if (!titleWatcher && typeof MutationObserver !== 'undefined') {
      titleWatcher = new MutationObserver(showTitle);
      titleWatcher.observe(document.head, { subtree: true, childList: true, characterData: true });
    }
  } catch { /* no document */ }
  for (const fn of listeners) fn();
}

/** Called by useLang() after hydration: picks the language once, then tells every subscriber. */
export function subscribe(fn) {
  listeners.add(fn);
  if (!started) {
    started = true;
    const picked = detect();
    // Right away, so messages set while the page opens are in the visitor's language too.
    if (picked !== current) setLang(picked);
  }
  return () => listeners.delete(fn);
}

/**
 * The text in the current language. `vars` fill {name} slots after translating:
 * tr('Join {studio}', { studio: name }).
 */
export function tr(text, vars) {
  let out = text;
  if (current !== 'en') {
    const entry = catalog[text];
    const translated = entry && entry[CATALOG_KEY[current]];
    if (translated) out = translated;
  }
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars && vars[k] != null ? String(vars[k]) : m));
  return out;
}

/**
 * tr() for a word that means something else elsewhere, e.g. trc('Back', 'body part')
 * uses the "Back (body part)" translation (등 / 背部), not the Back button's.
 * English always shows `text`; without a context entry it's tr(text).
 */
export function trc(text, context) {
  if (current === 'en') return text;
  const entry = catalog[`${text} (${context})`];
  return (entry && entry[CATALOG_KEY[current]]) || tr(text);
}

/** tr() for a count: trn(n, '{n} photo', '{n} photos'). */
export function trn(n, one, many, vars) {
  return tr(n === 1 ? one : many, { n, ...vars });
}

/** Locale for dates, times and months in the current language (Australian English by default). */
export function dateLocale() { return DATE_LOCALE[current]; }

/**
 * A time zone people can read: "Sydney time" in English, the language's own name in
 * Korean and Chinese (호주 동부 시간 / 澳大利亚东部时间).
 */
export function zoneLabel(timeZone) {
  if (!timeZone) return '';
  const city = timeZone.split('/').pop().replaceAll('_', ' ');
  if (current !== 'en') {
    try {
      const name = new Intl.DateTimeFormat(dateLocale(), { timeZone, timeZoneName: 'longGeneric' })
        .formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value;
      if (name && !/^GMT/.test(name)) return name;
    } catch { /* unknown zone */ }
  }
  return tr('{city} time', { city });
}

/** Joins a short list the way the language does: "a, b and c" / "a, b 및 c" / "a、b和c". */
export function listJoin(items) {
  const list = items.filter(Boolean);
  try {
    return new Intl.ListFormat(dateLocale(), { style: 'long', type: 'conjunction' }).format(list);
  } catch {
    return list.join(', ');
  }
}

/**
 * Marks English text to be translated later with tr(value): option lists whose
 * English value is what's saved (placements, skin tones). Returns the text unchanged.
 */
export const msg = (text) => text;

/**
 * A country's name in the current language, from its ISO code (Intl knows them all).
 * English keeps the name the list already has, e.g. "United States / Canada" for US.
 */
export function regionName(code, english) {
  if (current === 'en' || !code) return english;
  try {
    const names = new Intl.DisplayNames([dateLocale()], { type: 'region' });
    if (code === 'US' && /canada/i.test(english || '')) return `${names.of('US')} / ${names.of('CA')}`;
    return names.of(code) || english;
  } catch {
    return english;
  }
}
