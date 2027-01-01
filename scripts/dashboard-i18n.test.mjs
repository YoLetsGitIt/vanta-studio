// Every dashboard text in lib/i18n.js has Chinese, Korean and Japanese, with the same {slots}.
// A key missing from one language shows English there (the sidebar's Marketing did in
// Chinese and Korean). lib/i18n.js holds JSX, so the test reads it as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const LANGS = ['en', "'zh-Hans'", 'ko', 'ja'];

function catalog() {
  const lines = readFileSync(new URL('../lib/i18n.js', import.meta.url), 'utf8').split('\n');
  const start = lang => lines.findIndex(line => line === `  ${lang}: {`);
  const out = {};
  for (const lang of LANGS) {
    const from = start(lang);
    assert.ok(from >= 0, `lib/i18n.js has no ${lang} block`);
    const to = lines.findIndex((line, i) => i > from && line === '  },');
    const entries = {};
    for (const line of lines.slice(from + 1, to)) {
      const m = line.match(/^\s{4}([A-Za-z_]\w*):\s*(.*)$/);
      if (m) entries[m[1]] = m[2];
    }
    out[lang.replace(/'/g, '')] = entries;
  }
  return out;
}

const slots = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test('every dashboard text has zh-Hans, ko and ja', () => {
  const all = catalog();
  const en = Object.keys(all.en);
  assert.ok(en.length > 100, 'read the English block');
  for (const lang of ['zh-Hans', 'ko', 'ja']) {
    const missing = en.filter(key => !(key in all[lang]));
    const extra = Object.keys(all[lang]).filter(key => !(key in all.en));
    assert.deepEqual(missing, [], `${lang} is missing`);
    assert.deepEqual(extra, [], `${lang} has keys English doesn't`);
  }
});

test('translations keep the same {slots}', () => {
  const all = catalog();
  for (const lang of ['zh-Hans', 'ko', 'ja']) {
    for (const [key, text] of Object.entries(all.en)) {
      if (!(key in all[lang])) continue;
      assert.deepEqual(slots(all[lang][key]), slots(text), `${lang} ${key}`);
    }
  }
});
