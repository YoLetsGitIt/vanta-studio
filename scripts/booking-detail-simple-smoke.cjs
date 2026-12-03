// Booking details on a phone, simplified: the first screen holds the appointment, price,
// consent and health; email, "Deposit: None", the source pill and long explanations are
// left out; notes, timeline, marketing and other bookings wait behind "More details",
// which opens and closes them. Desktop keeps everything in view. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const start = new Date(Date.now() - 37 * 60000);
const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
const walkin = { ...booking, source: 'walkin', chosen_time: local(start), length_open: true, duration_minutes: null, estimated_quote: null };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const phone of [true, false]) {
      const context = await browser.newContext({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone });
      await setup(context);
      await context.route('**/studio/me/bookings/booking-1', r => r.fulfill({ json: walkin }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + '/dashboard/appointments?booking=booking-1', { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      await panel.getByText(/min so far/).first().waitFor();
      const visible = async text => (await panel.getByText(text).first().isVisible().catch(() => false));
      const more = panel.getByRole('button', { name: 'More details' });
      if (phone) {
        assert.equal(await visible(/min so far/), true, 'how long so far');
        assert.equal(await visible(/Its length is recorded/), false, 'no explanation');
        assert.equal(await visible(booking.requester_email), false, 'email is on the client page');
        assert.equal(await visible('Walk-in'), false, 'no source pill');
        assert.equal(await visible('None'), false, 'no "Deposit: None"');
        assert.equal(await visible('Timeline'), false, 'timeline waits behind More details');
        assert.equal(await visible('Marketing'), false, 'marketing waits behind More details');
        await more.click();
        await panel.getByText('Timeline').first().waitFor();
        await panel.getByText('Marketing').first().waitFor();
        await panel.getByRole('button', { name: 'Fewer details' }).click();
        await panel.getByText('Timeline').first().waitFor({ state: 'hidden' });
        // Everything else still on the first screen fits without sideways scroll.
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      } else {
        assert.equal(await more.isVisible().catch(() => false), false, 'no More details on desktop');
        assert.equal(await visible('Timeline'), true);
        assert.equal(await visible(/Its length is recorded/), true);
      }
      assert.deepEqual(errors, []);
      console.log(`PASS booking details ${phone ? 'phone' : 'desktop'}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
