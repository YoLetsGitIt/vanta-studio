'use client';

import { createElement, Fragment, useSyncExternalStore } from 'react';
import { lang, subscribe, tr } from './form-i18n.mjs';

/**
 * The visitor's language ('en' | 'ko' | 'zh' | 'ja'). English during hydration, then the
 * phone/computer language. Call it in any component that shows translated text and
 * isn't re-rendered by a parent that already calls it (page roots, memo'd parts).
 */
export function useFormLang() {
  return useSyncExternalStore(subscribe, lang, () => 'en');
}

/**
 * A translated sentence with links or other elements in it:
 * trParts('I agree to the {terms} and {privacy}', { terms: <a…/>, privacy: <a…/> }).
 * Each language puts the pieces where its grammar needs them.
 */
export function trParts(text, parts) {
  const out = tr(text).split(/(\{\w+\})/).filter(Boolean).map((piece, i) => {
    const key = piece.match(/^\{(\w+)\}$/)?.[1];
    return createElement(Fragment, { key: i }, key && key in parts ? parts[key] : piece);
  });
  return out;
}
