// Settings → Bookings & walk-ins → Booking form: the form colours can be changed right there
// (the same shared colours as Studio → Logo and colours), saved with Save once they change.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await setup(context);
    const puts = [];
    await context.route('**/studio/me/form-style', route => {
      puts.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/settings?tab=requests`, { waitUntil: 'networkidle' });
    const group = page.getByRole('group', { name: 'Booking form colours' });
    await group.waitFor();
    const hex = group.getByRole('textbox', { name: 'Form highlight hex colour' });
    await hex.fill('#ff3366');
    await page.waitForTimeout(800);
    assert.equal(puts.length, 0, 'not saved behind your back');
    const bar = group.getByRole('group', { name: 'Unsaved changes' });
    await bar.getByRole('button', { name: 'Save', exact: true }).click();
    await bar.waitFor({ state: 'hidden' });
    assert.equal(puts.at(-1).accent_color, '#ff3366');
    assert.equal(await group.getByText('Request booking').count(), 0, 'no example card here: the preview shows it');
    if (shots) await page.getByRole('region', { name: /Booking form/ }).or(page.locator('section[aria-labelledby="booking-form-title"]')).first().screenshot({ path: `${shots}/booking-form-colours.png` });
    // Add it to your website: the no-code Book now link comes first, then the code.
    const site = page.getByRole('group', { name: 'Add it to your website' });
    await site.getByText('Easiest: a Book now button').waitFor();
    const link = await site.locator('span').filter({ hasText: /^https?:\/\// }).first().innerText();
    assert.match(link, /^https?:\/\/\S+$/, `booking link shown: ${link}`);
    await site.getByRole('button', { name: 'Copy link' }).waitFor();
    if (shots) await site.screenshot({ path: `${shots}/website-book-now.png` });
    // Studio → Logo and colours has the same editor, with no example card either.
    await page.goto(`${base}/dashboard/settings?tab=studio`, { waitUntil: 'networkidle' });
    const branding = page.locator('section[aria-labelledby="branding-title"]');
    await branding.getByText('Form colours', { exact: true }).waitFor();
    assert.equal(await branding.getByText('Request booking').count(), 0, 'no example card in Logo and colours');
    assert.deepEqual(errors, []);
    console.log('PASS booking form colours');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
