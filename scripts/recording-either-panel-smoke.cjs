// A finished booking shows one payment line ("Paid $375 · Card"). The artist/studio check
// shows only when the studio chose "Studio and artist"; "Studio or artist" with the
// artist's recording has nothing for the studio to do; nothing recorded: Record payment.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [rule, splits, expect, method = 'card'] of [
      ['either', [{ recorded_by: 'artist', method: 'card', amount: 375 }], 'artist'],
      ['either', [], 'none', null],
      ['both', [{ recorded_by: 'artist', method: 'card', amount: 375 }], 'both'],
      ['studio_only', [], 'paid'],
    ]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await setup(context);
      const start = new Date(Date.now() - 26 * 3600e3); start.setSeconds(0, 0);
      const booking = { id: 'rec-1', requester_name: 'Mia Chen', requester_email: 'mia@example.test', status: 'completed', outcome: 'completed', outcome_at: new Date().toISOString(),
        source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee', chosen_time: start.toISOString(), proposed_duration_minutes: 120, final_price: 375, payment_method: method, created_at: start.toISOString() };
      await context.route('**/studio/me', r => r.fulfill({ json: { status: 'approved', studio_id: 'test-studio', studio: { name: 'Northside Tattoo Studio', timezone: 'Australia/Melbourne', subscription_status: 'active', payment_recording_requirement: rule } } }));
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [booking] } }));
      await context.route(/\/studio\/me\/bookings\/rec-1$/, r => r.fulfill({ json: booking }));
      await context.route(/\/studio\/me\/bookings\/rec-1\/payment$/, r => r.fulfill({ json: { all_splits: splits } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=rec-1`, { waitUntil: 'networkidle' });
      const panel = page.locator('body');
      const notYet = () => panel.getByText('Not recorded yet', { exact: true }).count();
      if (expect === 'artist') {
        await panel.getByText('Paid $375 · Card', { exact: true }).waitFor();
        assert.equal(await notYet(), 0, 'no Not recorded for the studio');
        assert.equal(await panel.getByRole('button', { name: /^(Record|Edit) payment$/ }).count(), 0, 'nothing to record');
        if (shots) await page.screenshot({ path: `${shots}/recording-either.png` });
      } else if (expect === 'none') {
        await panel.getByText('Payment to record', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Record payment' }).waitFor();
      } else if (expect === 'both') {
        await panel.getByText('Paid $375 · Card', { exact: true }).waitFor();
        await panel.getByText('Both record it', { exact: true }).waitFor();
        assert.equal(await notYet(), 1, 'studio still to record');
      } else {
        // Paid by card at the finish: one line, no red check rows.
        await panel.getByText('Paid $375 · Card', { exact: true }).waitFor();
        assert.equal(await notYet(), 0);
        assert.equal(await panel.getByText('Both record it').count(), 0);
        await panel.getByRole('button', { name: 'Edit payment' }).waitFor();
      }
      assert.deepEqual(errors, []);
      console.log(`PASS ${rule}: ${expect}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
