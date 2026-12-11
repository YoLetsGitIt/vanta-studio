// The phone List view: artists are chosen from one dropdown (like Day and Week), not a
// row of chips. All artists shows every booking that day; choosing one shows only theirs.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await setup(context);
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/dashboard/schedule', { waitUntil: 'networkidle' });
    const filter = page.getByRole('combobox', { name: 'Artists shown' });
    await filter.waitFor();
    assert.equal(await page.getByRole('group', { name: 'Artists shown' }).count(), 0, 'no row of artist chips');
    const cards = page.locator('main [data-booking-id]');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 3, 'all artists: every booking');
    await filter.selectOption({ label: 'Jamie Lee · booked' });
    await page.waitForTimeout(200);
    assert.equal(await cards.count(), 1, 'one artist: only theirs');
    assert.match(await cards.first().innerText(), /Jamie Lee/);
    await filter.selectOption('all');
    await page.waitForTimeout(200);
    assert.equal(await cards.count(), 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log('PASS schedule list artist dropdown');
    await context.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
