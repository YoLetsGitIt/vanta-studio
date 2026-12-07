// "Artist or studio" (Settings → Booking requests → Who confirms booking times): whoever
// replies first. The setting saves 'either'; a request handed to an artist still shows the
// studio's own actions (Book a time, Offer times), and an unassigned one offers both
// Assign artist and the studio's actions. Remote services are mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;
const windows = [{ day_of_week: 1, start_time: '09:30', end_time: '17:00' }];
const request = (id, artist) => ({ id, requester_name: 'Mia Chen', requester_email: 'mia@example.test', requester_phone: '+61400000001', status: 'pending', source: 'studio', body_location: 'Forearm', design_details: 'Fine line swallow', created_at: new Date().toISOString(), artist_id: artist, artist_name: artist === 'artist-1' ? 'Jamie Lee' : undefined, availability_windows: windows });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
      await setup(context);
      let mode = 'artist'; const puts = [];
      const bookings = { 'req-a': request('req-a', 'artist-1'), 'req-u': request('req-u', '00000000-0000-0000-0000-000000000000') };
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: Object.values(bookings) } }));
      await context.route(/\/studio\/me\/bookings\/(req-[au])$/, r => r.fulfill({ json: bookings[r.request().url().match(/(req-[au])$/)[1]] }));
      await context.route(/\/studio\/me\/bookings\/req-[au]\/offered-times$/, r => r.fulfill({ json: { offer: null } }));
      await context.route(/\/stripe\/status/, r => r.fulfill({ json: { connected: true, charges_enabled: true, card_enabled: true, manual_deposits_ready: false } }));
      await context.route(/\/studio\/me\/booking-management$/, r => {
        if (r.request().method() === 'PUT') { mode = r.request().postDataJSON().mode; puts.push(mode); }
        return r.fulfill({ json: { mode } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));

      // Three choices; picking "Artist or studio" saves 'either' and shows its steps.
      await page.goto(`${base}/dashboard/settings?tab=requests`, { waitUntil: 'networkidle' });
      const card = page.locator('section', { has: page.getByRole('heading', { name: 'Who confirms booking times' }) });
      await card.getByRole('radio').first().waitFor();
      assert.equal(await card.getByRole('radio').count(), 3, `${width}: three choices`);
      for (const name of [/^Artists confirm/, /^The studio confirms/, /^Artist or studio/]) assert.equal(await card.getByRole('radio', { name }).count(), 1, `${width}: ${name}`);
      await card.getByRole('radio', { name: /^Artist or studio/ }).click();
      await card.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
      assert.deepEqual(puts, ['either']);
      assert.equal(await card.getByRole('radio', { name: /^Artist or studio/ }).getAttribute('aria-checked'), 'true');
      assert.ok(await card.getByRole('list', { name: 'How a booking works when artist or studio' }).getByText(/whoever replies first/).isVisible(), `${width}: flow says whoever replies first`);
      if (shots) await card.screenshot({ path: `${shots}/either-settings-${width}.png` });

      // Handed to Jamie: waiting on Jamie, but the studio can still reply itself.
      await page.goto(`${base}/dashboard/appointments?booking=req-a`, { waitUntil: 'networkidle' });
      await page.getByText('Waiting for Jamie Lee to send times, a quote and the session length, or send them yourself.').waitFor();
      await page.getByRole('button', { name: 'Offer times' }).waitFor();
      await page.getByRole('button', { name: 'Book a time' }).first().waitFor();
      if (shots) await page.screenshot({ path: `${shots}/either-assigned-${width}.png` });

      // Not assigned yet: assign an artist, or reply as the studio.
      await page.goto(`${base}/dashboard/appointments?booking=req-u`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Assign artist' }).waitFor();
      await page.getByRole('button', { name: 'Offer times' }).waitFor();
      assert.deepEqual(errors, []);
      console.log(`PASS either confirms ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
