// Every setting, listed: opens each Settings tab and writes down every control on it
// (inputs, selects, switches, checkboxes, radios, buttons and links) by its label, plus
// the section headings. Run before and after reorganising Settings and compare, so no
// option goes missing:
//   node scripts/settings-inventory.cjs > before.json   (then after.json)
//   node scripts/settings-inventory.cjs --compare before.json after.json
const fs = require('node:fs');

if (process.argv[2] === '--compare') {
  const [before, after] = process.argv.slice(3).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
  const all = inv => new Map(Object.values(inv.tabs).flat().map(c => [`${c.kind}: ${c.name}`, c]));
  const was = all(before), now = all(after);
  const missing = [...was.keys()].filter(k => !now.has(k));
  const added = [...now.keys()].filter(k => !was.has(k));
  console.log(`Before: ${was.size} controls in ${Object.keys(before.tabs).length} tabs. After: ${now.size} in ${Object.keys(after.tabs).length}.`);
  console.log(missing.length ? `Missing (${missing.length}):\n  ${missing.join('\n  ')}` : 'Nothing missing.');
  if (added.length) console.log(`New (${added.length}):\n  ${added.join('\n  ')}`);
  process.exitCode = missing.length ? 1 : 0;
  return;
}

const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await setup(context);
  const page = await context.newPage();
  await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
  // The tabs, as the page lists them.
  const tabs = await page.locator('[data-tour-settings-tab]').evaluateAll(els => [...new Set(els.map(e => e.getAttribute('data-tour-settings-tab')))]);
  const out = { tabs: {}, headings: {} };
  for (const tab of tabs) {
    await page.goto(`${base}/dashboard/settings?tab=${tab}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const found = await page.evaluate(() => {
      const main = document.querySelector('main') ?? document.body;
      const text = el => (el?.innerText ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const nameOf = el => {
        const by = el.getAttribute('aria-labelledby');
        return (el.getAttribute('aria-label')
          || (by && by.split(' ').map(id => text(document.getElementById(id))).join(' '))
          || (el.labels?.[0] && text(el.labels[0]))
          || el.getAttribute('placeholder')
          || text(el)
          || el.getAttribute('title')
          || el.getAttribute('name')
          || '').slice(0, 120);
      };
      const kindOf = el => {
        const role = el.getAttribute('role');
        if (role === 'switch' || role === 'radio' || role === 'checkbox' || role === 'tab') return role;
        if (el.tagName === 'INPUT') return el.type === 'checkbox' || el.type === 'radio' ? el.type : 'input';
        return el.tagName.toLowerCase();
      };
      const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
      // The sidebar and the tab row aren't settings.
      const skip = el => el.closest('nav, aside, [data-tour-settings-tab], .studio-sidebar, .studio-mobile-header');
      const controls = [...main.querySelectorAll('input, select, textarea, button, a[href], [role="switch"], [role="radio"], [role="checkbox"]')]
        .filter(el => !skip(el) && (visible(el) || el.type === 'file'))
        .map(el => ({ kind: kindOf(el), name: nameOf(el) }))
        .filter(c => c.name);
      const headings = [...main.querySelectorAll('h2, h3')].filter(visible).map(text).filter(Boolean);
      return { controls, headings };
    });
    // One entry per control (a name can repeat, e.g. one "Remove" per station).
    const seen = new Map();
    out.tabs[tab] = found.controls.map(c => { const key = `${c.kind}: ${c.name}`; const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return n > 1 ? { ...c, name: `${c.name} #${n}` } : c; });
    out.headings[tab] = found.headings;
  }
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
