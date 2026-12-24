// "Send consent link" when the server can't send email (the staging server): the button
// doesn't claim "Link sent"; a notice says the client wasn't emailed and offers Copy link.
// When it was emailed, "Link sent ✓" as before. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const emailed of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await setup(context);
      // A booking still to come (the fixture's is 11am today, which may have passed): the
      // consent link is offered before the session, not after it.
      await context.route('**/studio/me/bookings/booking-1', r => r.fulfill({ json: { ...booking, chosen_time: new Date(Date.now() + 2 * 86400e3).toISOString() } }));
      await context.route('**/studio/me/clients/consent-link', r => r.fulfill({ status: 201, json: { token: 'tok', expires_at: '2099-01-01T00:00:00Z', url: 'https://vanta.tattoo/consent?token=tok', emailed } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + '/dashboard/appointments?booking=booking-1', { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      const send = panel.getByRole('button', { name: /Send consent link/ });
      await send.first().click();
      if (emailed) {
        await panel.getByRole('button', { name: /Link sent/ }).waitFor();
      } else {
        await page.getByText(/doesn’t send emails/).waitFor();
        assert.equal(await panel.getByRole('button', { name: /Link sent/ }).count(), 0, 'no "Link sent" when nothing was emailed');
        await page.getByRole('button', { name: 'Copy link' }).click();
        await page.getByText('Link copied').waitFor();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'https://vanta.tattoo/consent?token=tok');
      }
      assert.deepEqual(errors, []);
      console.log(`PASS consent link, emailed=${emailed}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
