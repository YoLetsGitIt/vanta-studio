// Buttons and options that change their border colour when chosen keep the right border
// when let go. They set `border` and a chosen style set `borderColor`; letting go removed
// borderColor, which also wiped the colour `border` had set, so the border turned the
// colour of the text (the schedule's Today button after moving off today, a free time or
// an option picked and then replaced). The base styles now set the colour on its own.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await setup(context);
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });

    // The colour a CSS variable stands for, as the browser computes it.
    const colourOf = variable => page.evaluate(v => {
      const probe = document.createElement('div');
      probe.style.borderTop = `1px solid var(${v})`;
      document.body.appendChild(probe);
      const colour = getComputedStyle(probe).borderTopColor;
      probe.remove();
      return colour;
    }, variable);
    const today = page.locator('button[data-guide="today"][title]'); // the styled one (a plain twin is hidden)
    await today.waitFor();
    const borderOf = () => today.evaluate(el => getComputedStyle(el).borderTopColor);

    assert.ok(await today.isDisabled(), 'starts on today');
    assert.equal(await borderOf(), await colourOf('--border'), 'on today: the quiet border');
    await page.getByRole('button', { name: /^Next (week|day)$/ }).first().click();
    await page.waitForFunction(() => !document.querySelector('button[data-guide="today"][title]').disabled);
    await page.waitForTimeout(600); // border colours are animated
    assert.equal(await borderOf(), await colourOf('--border-strong'), 'off today: its own border, not the text colour');
    assert.deepEqual(errors, []);
    console.log('border colours ok: the Today button keeps its border after moving off today');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
