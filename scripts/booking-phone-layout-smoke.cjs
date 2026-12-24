// The booking panel on a phone, as studios see it after a session's time has passed:
// the client, the appointment, a flagged consent answer, price not set, a signed form.
// Checks nothing runs off the side and the rows read cleanly, and saves screenshots.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [390, 360]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light' });
      await setup(context);
      const start = new Date(Date.now() - 24 * 86400e3); start.setHours(15, 48, 0, 0);
      const booking = { id: 'ph-1', requester_name: 'Dani Shaaked', requester_email: 'dani.shaaked.longname@example.test', requester_phone: '+61414000151',
        dob: '1975-03-02', status: 'confirmed', source: 'studio', artist_id: 'artist-1', artist_name: 'Dani', station_id: 'st-1',
        chosen_time: start.toISOString(), proposed_duration_minutes: 60, session_type: 'tattoo', created_at: start.toISOString() };
      const sub = { id: 'cs-1', template_id: 'tpl-1', template_name: 'TATTOORA AUSTRALIA PTY LTD', submitted_at: start.toISOString(), signer_name: 'Dani Shaaked',
        answers: { q1: 'Yes' }, flags: [{ field_id: 'q1', label: 'Do you have diabetes, epilepsy, hemophilia or a heart condition?', answer: 'Yes', expected: 'No' }] };
      await context.route('**/studio/me', r => r.fulfill({ json: { status: 'approved', studio_id: 'test-studio', studio: { name: 'Northside Tattoo Studio', timezone: 'Australia/Melbourne', subscription_status: 'active' } } }));
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [booking] } }));
      await context.route(/\/studio\/me\/bookings\/ph-1$/, r => r.fulfill({ json: booking }));
      await context.route(/\/studio\/me\/bookings\/ph-1\/consent-submissions/, r => r.fulfill({ json: { submissions: [sub] } }));
      await context.route(/\/studio\/me\/bookings\/ph-1\/payment$/, r => r.fulfill({ json: { all_splits: [] } }));
      await context.route(/\/studio\/me\/artists\?status=approved/, r => r.fulfill({ json: { artists: [{ artistId: 'artist-1', name: 'Dani' }] } }));
      await context.route(/\/studio\/me\/clients\/consents/, r => r.fulfill({ json: { consents: { [booking.requester_email]: { consent_version: '1', signed_at: start.toISOString() } } } }));
      await context.route(/\/studio\/me\/stations$/, r => r.fulfill({ json: { stations: [{ id: 'st-1', name: 'Station 1' }] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=ph-1`, { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      await panel.getByText('answer to check').waitFor();
      await page.waitForTimeout(400);
      if (shots) await page.screenshot({ path: `${shots}/booking-phone-${width}.png` });
      const overflow = await page.evaluate(() => [...document.querySelectorAll('.studio-booking-detail *')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); })
        .map(el => el.className || el.tagName).slice(0, 5));
      assert.deepEqual(overflow, [], `${width}: nothing runs off the side`);
      assert.deepEqual(errors, []);
      console.log(`PASS booking phone layout ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
