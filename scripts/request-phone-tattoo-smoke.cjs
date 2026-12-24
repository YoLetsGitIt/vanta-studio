// On a phone, a request shows the tattoo first: the description and reference photos sit
// on the first screen above the price (what the studio replies to), not under More
// details. Once booked they stay on the first screen, under the summary.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;
const pixel = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#8a6"/></svg>');

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const booked of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await setup(context);
      const when = new Date(Date.now() + 5 * 86400e3); when.setHours(11, 0, 0, 0);
      const booking = { id: 'rq-1', requester_name: 'Ava Chen', requester_email: 'ava@example.test', status: booked ? 'confirmed' : 'pending', source: 'studio',
        body_location: 'Left forearm', design_details: 'Fine-line peony with two buds, about palm size', created_at: new Date().toISOString(), session_type: 'tattoo',
        ...(booked ? { chosen_time: when.toISOString(), proposed_duration_minutes: 120, artist_id: 'artist-1', artist_name: 'Mia' } : {}),
        reference_images: [{ id: 'i1', signed_url: pixel }, { id: 'i2', signed_url: pixel }] };
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [booking] } }));
      await context.route(/\/studio\/me\/bookings\/rq-1$/, r => r.fulfill({ json: booking }));
      await context.route(/\/studio\/me\/booking-management$/, r => r.fulfill({ json: { mode: 'studio' } }));
      await context.route(/\/studio\/me\/artists\?status=approved/, r => r.fulfill({ json: { artists: [{ artistId: 'artist-1', name: 'Mia' }] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=rq-1`, { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      const design = panel.getByText('Fine-line peony with two buds, about palm size');
      await design.waitFor({ state: 'visible' });
      assert.equal(await panel.locator('img[src^="data:image/svg"]').count(), 2, 'Reference photos shown');
      assert.ok(await panel.locator('img[src^="data:image/svg"]').first().isVisible(), 'Photos visible without More details');
      const price = panel.locator('.studio-bdp-summary').first();
      await price.waitFor();
      const [d, pr] = [await design.boundingBox(), await price.boundingBox()];
      if (booked) assert.ok(d.y > pr.y, 'Booked: the summary comes first');
      else assert.ok(d.y < pr.y, 'Request: the tattoo comes before the price');
      assert.equal(await panel.getByText('Fine-line peony with two buds, about palm size').count(), 1, 'Shown once');
      if (shots) await page.screenshot({ path: `${shots}/request-phone-${booked ? 'booked' : 'request'}.png` });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      console.log(`PASS phone shows the tattoo ${booked ? 'once booked' : 'first on a request'}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
