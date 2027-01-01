// A booking on the schedule's day view opens from the keyboard: Tab to its block, then Enter
// or Space. The blocks only answered a click (the week view's are buttons already), so
// keyboard users couldn't open bookings from the day view.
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

    await page.getByRole('group', { name: 'Calendar view' }).getByRole('button', { name: 'Day', exact: true }).click();
    for (const key of ['Enter', 'Space']) {
      const block = page.locator('.studio-day-block[data-booking-id="booking-1"]');
      await block.waitFor();
      assert.equal(await block.getAttribute('role'), 'button');
      assert.equal(await block.getAttribute('tabindex'), '0', 'the block takes focus');
      await block.focus();
      await page.keyboard.press(key);
      const close = page.getByRole('button', { name: 'Close booking details' }).first();
      await close.waitFor({ timeout: 10000 });
      await close.click();
      await close.waitFor({ state: 'hidden' });
    }
    assert.deepEqual(errors, []);
    console.log('schedule keyboard ok: a booking on the day view opens with Enter and with Space');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
