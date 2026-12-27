// Settings → Payments → Payment recording requirement offers "Studio or artist": whoever
// finishes the booking records how the client paid. Choosing it saves 'either'. On the
// Financial payout panel, a booking the artist recorded isn't listed as missing.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
      await setup(context);
      const patches = [];
      await context.route(/\/studio\/me\/profile$/, r => {
        if (r.request().method() === 'PATCH') patches.push(r.request().postDataJSON());
        return r.fulfill({ json: { ok: true } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings?tab=payments`, { waitUntil: 'networkidle' });
      const choices = page.getByRole('radiogroup', { name: 'Who records payments' });
      await choices.waitFor();
      assert.deepEqual((await choices.getByRole('radio').allInnerTexts()).map(t => t.split('\n')[0]), ['The studio', 'The artist', 'Studio or artist', 'Studio and artist'], `${width}: choices`);
      await choices.getByRole('radio', { name: /Studio or artist/ }).click();
      assert.equal(await choices.getByRole('radio', { name: /Studio or artist/ }).getAttribute('aria-checked'), 'true');
      await choices.getByText('Whoever finishes the session records it. One is enough.').waitFor();
      await page.locator('section[aria-labelledby="recording-title"]').getByRole('button', { name: 'Save', exact: true }).click();
      for (let i = 0; i < 20 && !patches.length; i++) await page.waitForTimeout(150);
      assert.equal(patches.at(-1)?.payment_recording_requirement, 'either', `${width}: saved either`);
      assert.deepEqual(errors, []);
      console.log(`PASS payment recording either ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
