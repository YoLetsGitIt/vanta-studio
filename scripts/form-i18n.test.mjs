// Every text a form marks for translation has Korean, Chinese and Japanese, with the same {slots}.
// Add new wording to lib/form-translations.mjs when you add tr('…') / msg('…') in a
// client form (booking link, walk-in, consent, availability, reminders).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import catalog from '../lib/form-translations.mjs';
import { pickLang, setLang, tr, trc, trn, dateLocale } from '../lib/form-i18n.mjs';

const ROOTS = ['app', 'components', 'lib'];
const files = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return files(path);
  return /\.(m?js)$/.test(name) && !name.startsWith('form-translations') ? [path] : [];
});

// The English keys used in code: tr('…'), msg('…'), trParts('…'), trn(n, '…', '…'),
// and tr(x ? '…' : '…').
const STR = `'((?:[^'\\\\]|\\\\.)*)'`;
const PATTERNS = [
  new RegExp(`\\b(?:tr|msg|trParts)\\(\\s*${STR}`, 'g'),
  new RegExp(`\\btr\\([^()'\`]*?\\?\\s*${STR}\\s*:\\s*${STR}`, 'g'),
  new RegExp(`\\btrn\\([^,]+,\\s*${STR},\\s*${STR}`, 'g'),
];
export function usedKeys() {
  const keys = new Set();
  for (const root of ROOTS) for (const file of files(root)) {
    const src = readFileSync(file, 'utf8');
    for (const re of PATTERNS) for (const m of src.matchAll(re)) {
      for (const k of m.slice(1)) if (k !== undefined) keys.add(k.replace(/\\(.)/g, '$1'));
    }
  }
  return [...keys].sort();
}

const slots = s => (s.match(/\{\w+\}/g) || []).sort().join(',');

test('every marked text has Korean, Chinese and Japanese', () => {
  const missing = usedKeys().filter(k => !catalog[k]?.ko || !catalog[k]?.['zh-Hans'] || !catalog[k]?.ja);
  assert.deepEqual(missing, []);
});

test('translations keep the same {slots}', () => {
  const wrong = Object.entries(catalog).flatMap(([en, t]) => ['ko', 'zh-Hans', 'ja']
    .filter(l => t[l] && slots(t[l]) !== slots(en)).map(l => `${l}: ${en}`));
  assert.deepEqual(wrong, []);
});

test('picks the first supported language from the browser list', () => {
  assert.equal(pickLang(['ko-KR', 'en-AU']), 'ko');
  assert.equal(pickLang(['zh-Hant-TW']), 'zh');
  assert.equal(pickLang(['fr-FR', 'zh-CN', 'ko']), 'zh');
  assert.equal(pickLang(['en-GB', 'ko']), 'en');
  assert.equal(pickLang(['ja-JP', 'en']), 'ja');
  assert.equal(pickLang(['fr-FR']), 'en');
  assert.equal(pickLang([]), 'en');
});

test('tr fills slots and falls back to English', () => {
  setLang('ko');
  try {
    assert.equal(tr('Pay {amount}', { amount: '$5.00' }), catalog['Pay {amount}'].ko.replace('{amount}', '$5.00'));
    assert.equal(tr('Not a real key {x}', { x: 1 }), 'Not a real key 1');
    assert.equal(dateLocale(), 'ko-KR');
    assert.match(trn(2, '{n} min', '{n} min'), /2/);
    // The body part, not the Back button.
    assert.equal(trc('Back', 'body part'), catalog['Back (body part)'].ko);
    assert.equal(trc('Arm', 'body part'), catalog.Arm.ko);
  } finally {
    setLang('en');
  }
  assert.equal(tr('Pay {amount}', { amount: '$5.00' }), 'Pay $5.00');
  assert.equal(trc('Back', 'body part'), 'Back');
});
