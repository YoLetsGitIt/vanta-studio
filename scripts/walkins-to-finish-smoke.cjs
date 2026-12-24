// Needs action lists walk-ins that stopped without being finished, whatever the studio's
// payment recording setting, and opens them. Ones in progress or waiting aren't listed, and
// aren't "Past sessions to finish". Nothing real is called.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
      await setup(context);
      const ago = h => new Date(Date.now() - h * 3600000).toISOString();
      const w = (id, name, h, extra = {}) => ({ booking_id: id, requester_name: name, artist_name: 'Sam Anderson', chosen_time: ago(h), stopped: false, ...extra });
      const open = [w('stopped', 'Robin Stopped', 7, { stopped: true, open_until: ago(1) }), w('just', 'Jess Just', 6.1, { open_until: ago(0.1) }), w('running', 'Riley Running', 2, { open_until: ago(-4) }), w('waiting', 'Wren Waiting', 2)];
      const past = { ...booking, deposit_required: false, status: 'confirmed', source: 'walkin', proposed_duration_minutes: 60 };
      await context.route('**/studio/me/dashboard-attention', r => r.fulfill({ json: { bookings: [...open.map(x => ({ ...past, id: x.booking_id, requester_name: x.requester_name, chosen_time: x.chosen_time })), { ...past, id: 'old', source: 'studio', requester_name: 'Olive Old', chosen_time: ago(30) }], open_walkins: open, deposit_claims: {}, pending_artists: [], pending_reimbursements: [] } }));
      await context.route('**/studio/me/bookings/stopped', r => r.fulfill({ json: { ...past, id: 'stopped', requester_name: 'Robin Stopped', chosen_time: ago(7), open_until: ago(1), length_open: true } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      const needs = page.locator('section[aria-labelledby="needs-action-title"]').first();
      // Needs action: walk-ins to finish sit under Finish up, each marked "Walk-in", with how long it's waited.
      const group = needs.getByRole('group', { name: /Finish up/ });
      await group.waitFor();
      assert.equal(await group.getByText(/^Walk-in ·/).count(), 2);
      assert.match(await needs.locator('[data-booking-id="stopped"]').innerText(), /7 hrs/);
      assert.equal(await needs.locator('[data-booking-id="running"], [data-booking-id="waiting"]').count(), 0);
      assert.match(await needs.locator('[data-booking-id="stopped"]').innerText(), /Robin Stopped/);
      if (process.env.STUDIO_QA_OUTPUT) await page.screenshot({ path: `${process.env.STUDIO_QA_OUTPUT}/walkins-to-finish.png` });
      // One tap from the sidebar: a walk-in to finish opens straight on Mark as Complete.
      await needs.locator('[data-booking-id="stopped"]').click();
      await page.getByRole('dialog').last().getByLabel('Session length').waitFor();
      assert.equal(await page.getByRole('dialog').last().getByLabel('Session length').inputValue(), '360');
      // The Needs action page: Record opens straight on Mark as Complete.
      await page.goto(`${base}/dashboard/needs-action?show=finish`, { waitUntil: 'networkidle' });
      const row = page.locator('main li').filter({ hasText: 'Robin Stopped' });
      await row.getByRole('button', { name: 'Record', exact: true }).click();
      assert.equal(await page.getByRole('dialog').last().getByLabel('Session length').inputValue(), '360');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PASS walk-ins to finish');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
