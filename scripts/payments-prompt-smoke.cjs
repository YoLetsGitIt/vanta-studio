// "Payments to record": on opening the dashboard with finished sessions nobody recorded and
// nothing on now, the studio is shown them; not while a session is under way; "Not now" puts
// it off (it doesn't come back on reload); the schedule marks the past sessions.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const busy of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await setup(context);
      const now = Date.now(), iso = m => new Date(now + m * 60000).toISOString();
      const past = [
        { id: 'p1', requester_name: 'Alexandra Montgomery', artist_name: 'Sam Anderson', artist_id: 'artist-0', status: 'confirmed', source: 'studio', chosen_time: iso(-300), proposed_duration_minutes: 90 },
        { id: 'p2', requester_name: 'Jordan Park', artist_name: 'Jamie Lee', artist_id: 'artist-1', status: 'confirmed', source: 'studio', chosen_time: iso(-1560), proposed_duration_minutes: 120 },
      ];
      const onNow = busy ? [{ id: 'now', requester_name: 'Busy', status: 'confirmed', chosen_time: iso(-20), proposed_duration_minutes: 60 }] : [];
      await context.route('**/studio/me/dashboard-attention', r => r.fulfill({ json: { bookings: [...past, ...onNow], open_walkins: [{ booking_id: 'w1', requester_name: 'Riley Chen', artist_name: 'Taylor Smith', chosen_time: iso(-420), stopped: true }], pending_artists: [], pending_reimbursements: [] } }));
      await context.route('**/studio/me/schedule*', r => r.fulfill({ json: { entries: past.map(p => ({ bookingId: p.id, artistId: p.artist_id, artistName: p.artist_name, clientName: p.requester_name, source: 'studio', status: 'confirmed', chosenTime: p.chosen_time, durationMins: p.proposed_duration_minutes })) } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
      const prompt = page.getByRole('dialog', { name: /sessions to finish/ });
      if (busy) {
        await page.waitForTimeout(2500);
        assert.equal(await prompt.count(), 0, 'waits while a session is on');
      } else {
        await prompt.waitFor();
        assert.equal(await prompt.getByRole('heading').first().innerText(), '3 sessions to finish');
        assert.equal(await prompt.getByRole('button', { name: 'Finish session', exact: true }).count(), 3, 'one button, Finish session');
        assert.deepEqual(await prompt.locator('li p:first-child').allInnerTexts(), ['Jordan Park', 'Riley Chen\nWalk-in', 'Alexandra Montgomery']);
        await prompt.getByRole('button', { name: 'Not now', exact: true }).click();
        await prompt.waitFor({ state: 'detached' });
        assert.ok(await page.locator('[data-booking-id="p1"][data-needs-payment]').count(), 'marked on the schedule');
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(2500);
        assert.equal(await prompt.count(), 0, 'put off after Not now');
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS sessions to finish prompt');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
