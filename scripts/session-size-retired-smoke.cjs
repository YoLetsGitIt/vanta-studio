// Session sizes are retired: a booking stored with an old size ('small', 'large') never
// shows it — the bookings list leaves it out, a client's history says Tattoo — and New
// Appointment has no touch-up / retouch box. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const sized = { ...booking, session_type: 'large' };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [sized] } }));
      await context.route('**/studio/me/bookings/booking-1', r => r.fulfill({ json: sized }));
      await context.route('**/studio/me/clients/client-1', r => r.fulfill({ json: { client: { id: 'client-1', name: booking.requester_name, email: booking.requester_email }, bookings: [sized] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));

      await page.goto(base + '/dashboard/appointments', { waitUntil: 'networkidle' });
      const row = page.locator('.studio-booking-row').first();
      await row.waitFor();
      assert.doesNotMatch(await row.innerText(), /\bLarge\b|\bSmall\b/, 'no old size in the bookings list');

      await page.goto(base + '/dashboard/clients?client=client-1', { waitUntil: 'networkidle' });
      const panel = page.locator('#client-detail');
      await panel.waitFor();
      await panel.getByText(/Tattoo · Sam Anderson/).first().waitFor();
      assert.equal(await panel.getByText(/\bLarge\b/).count(), 0, 'no old size in the client history');

      await page.goto(base + '/dashboard/schedule', { waitUntil: 'networkidle' });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { bookingType: 'studio' } })));
      const appt = page.getByRole('dialog', { name: 'New Appointment', exact: true });
      await appt.waitFor();
      assert.equal(await appt.getByText(/retouch|touch-up/i).count(), 0, 'no touch-up / retouch box');

      assert.deepEqual(errors, []);
      console.log(`PASS session sizes retired at ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
