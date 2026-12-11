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
      // Commission reads as a sentence; Change opens it, and who records payments is under Advanced.
      await page.getByRole('button', { name: 'Change' }).first().click();
      await page.getByText('Advanced', { exact: true }).click();
      const select = page.getByLabel('Payment recording requirement');
      await select.waitFor();
      assert.deepEqual(await select.locator('option').allTextContents(), ['Studio only', 'Artist only', 'Studio and artist', 'Studio or artist'], `${width}: options`);
      await select.selectOption('either');
      await page.getByText(/whoever finishes the booking records it/).waitFor();
      await page.getByRole('button', { name: 'Save changes' }).click();
      for (let i = 0; i < 20 && !patches.length; i++) await page.waitForTimeout(150);
      assert.equal(patches.at(-1)?.payment_recording_requirement, 'either', `${width}: saved either`);
      assert.deepEqual(errors, []);
      console.log(`PASS payment recording either ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
