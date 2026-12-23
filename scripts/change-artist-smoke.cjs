// A finished session recorded against the wrong artist: Actions → Change artist, pick who
// really did it (an artist who has left can be picked; the current one can't), add a note,
// and it's saved. A session already in a payout shows the server's reason.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [width, paidOut] of [[1280, false], [390, true]]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
      await setup(context);
      const start = new Date(Date.now() - 26 * 3600e3); start.setSeconds(0, 0);
      const booking = { id: 'fin-9', requester_name: 'Mia Chen', requester_email: 'mia@example.test', status: 'completed', outcome: 'completed', outcome_at: new Date().toISOString(),
        source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee', chosen_time: start.toISOString(), proposed_duration_minutes: 120, final_price: 375, payment_method: 'card', created_at: start.toISOString() };
      await context.route('**/studio/me', r => r.fulfill({ json: { status: 'approved', studio_id: 'test-studio', studio: { name: 'Northside Tattoo Studio', timezone: 'Australia/Melbourne', subscription_status: 'active' } } }));
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [booking] } }));
      await context.route(/\/studio\/me\/bookings\/fin-9$/, r => r.fulfill({ json: booking }));
      await context.route(/\/studio\/me\/bookings\/fin-9\/payment$/, r => r.fulfill({ json: { all_splits: [] } }));
      await context.route(/\/studio\/me\/artists\?status=approved/, r => r.fulfill({ json: { artists: [{ artistId: 'artist-1', name: 'Jamie Lee' }, { artistId: 'artist-2', name: 'Sam Rivers' }] } }));
      await context.route(/\/studio\/me\/artists\?status=removed/, r => r.fulfill({ json: { artists: [{ artistId: 'artist-3', name: 'Jo Lake' }] } }));
      let sent = null;
      await context.route(/\/studio\/me\/bookings\/fin-9\/artist$/, r => {
        sent = r.request().postDataJSON();
        if (paidOut) return r.fulfill({ status: 409, json: { error: 'This session is in a payout to Jamie Lee on 20 Dec 2026. Delete that payout in Finance first, then change the artist.' } });
        booking.artist_id = sent.artist_id;
        return r.fulfill({ json: booking });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=fin-9`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'More actions' }).click();
      // Chromium with touch emulated stops painting and hit-testing the page while the phone
      // actions sheet is open (fine in a fresh full browser), so the item is clicked in the page.
      await page.getByRole('menuitem', { name: 'Change artist' }).dispatchEvent('click');
      const dialog = page.getByRole('dialog', { name: 'Change who did it' });
      await dialog.waitFor();
      const radio = name => dialog.getByRole('radio', { name: new RegExp(name) });
      assert.ok(await radio('Jamie Lee').isDisabled(), `${width}: the recorded artist can't be picked`);
      await radio('Jo Lake').getByText('Left the studio').waitFor();
      assert.ok(await dialog.getByRole('button', { name: 'Change artist' }).isDisabled(), `${width}: waits for a pick`);
      await radio('Sam Rivers').click();
      await dialog.getByLabel(/Note/).fill('Sam covered for Jamie');
      if (shots) await page.screenshot({ path: `${shots}/change-artist-${width}.png` });
      await dialog.getByRole('button', { name: 'Change artist' }).click();
      if (paidOut) {
        await dialog.getByRole('alert').filter({ hasText: 'Delete that payout in Finance first' }).waitFor();
      } else {
        await dialog.waitFor({ state: 'detached' });
        await page.getByText(/Recorded Sam Rivers as the artist/).waitFor();
      }
      assert.deepEqual(sent, { artist_id: 'artist-2', reason: 'Sam covered for Jamie' });
      assert.deepEqual(errors, []);
      console.log(`PASS change artist ${width}px${paidOut ? ' (paid out)' : ''}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
