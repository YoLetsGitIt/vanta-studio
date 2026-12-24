// Needs action is one tap: each row has the job's own button (Offer times, Confirm,
// Approve, Mark received, Mark sent, Record) and a client with several jobs is one row.
// Nothing real is called.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 950 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      await context.addInitScript(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return String(k).startsWith('vanta-payments-prompt-snooze') ? String(Date.now() + 9e9) : get.call(this, k); }; });
      const ago = h => new Date(Date.now() - h * 3600000).toISOString();
      const soon = new Date(Date.now() + 4 * 86400000).toISOString();
      const noah = { ...booking, id: 'noah', requester_name: 'Noah Patel', requester_email: 'noah@example.test', status: 'requires_confirmation', source: 'studio', chosen_time: soon, deposit_required: true, deposit_amount: 100, created_at: ago(30) };
      const ava = { ...booking, id: 'ava', requester_name: 'Ava Chen', requester_email: 'ava@example.test', status: 'pending', source: 'studio', chosen_time: null, artist_id: null, availability_windows: [], deposit_required: false, created_at: ago(3) };
      const mia = { ...booking, id: 'mia', requester_name: 'Mia Lee', requester_email: 'mia@example.test', status: 'confirmed', source: 'studio', chosen_time: soon, deposit_required: true, deposit_amount: 50, created_at: ago(50) };
      let attention = {
        bookings: [noah, ava, mia], open_walkins: [], pending_reimbursements: [],
        deposit_claims: { mia: { method: 'payid', recorded_at: ago(2) } },
        pending_artists: [{ id: 'art-9', name: 'Kai Tanaka', email: 'kai@example.test' }],
        reschedule_requests: [{ booking_id: 'zoe', requester_name: 'Zoe Hart', artist_name: 'Sam', preferred_time: soon, chosen_time: soon, created_at: ago(6) }],
        refunds_owed: [],
      };
      const calls = [];
      await context.route('**/studio/me/dashboard-attention', r => r.fulfill({ json: attention }));
      await context.route('**/studio/me/booking-management', r => r.fulfill({ json: { mode: 'studio' } }));
      await context.route(/\/studio\/me\/bookings\/(noah|ava)$/, r => r.fulfill({ json: r.request().url().endsWith('noah') ? noah : ava }));
      await context.route(/\/studio\/me\/bookings\/noah\/confirm$/, r => { calls.push('confirm noah'); attention = { ...attention, bookings: attention.bookings.filter(b => b.id !== 'noah') }; return r.fulfill({ json: { status: 'confirmed' } }); });
      await context.route(/\/studio\/me\/bookings\/zoe\/reschedule-request\/approve$/, r => { calls.push('approve zoe'); attention = { ...attention, reschedule_requests: [] }; return r.fulfill({ json: { ok: true } }); });
      await context.route(/\/studio\/me\/bookings\/mia\/deposit-received$/, r => { calls.push(`received mia ${r.request().postDataJSON()?.method}`); return r.fulfill({ json: { status: 'confirmed', method: 'payid' } }); });
      await context.route(/\/studio\/me\/artists\/art-9\/approve$/, r => { calls.push('approve kai'); return r.fulfill({ json: { ok: true } }); });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/needs-action`, { waitUntil: 'networkidle' });
      const main = page.locator('main');
      await main.getByText('Noah Patel').waitFor();
      // Noah's booking waits to be confirmed and has an unpaid deposit: one row, both jobs.
      assert.equal(await main.getByText('Noah Patel').count(), 1, 'Noah once');
      await main.getByText(/To confirm · Deposit unpaid/).waitFor();
      // The job's own button on every row; no "Open".
      for (const [who, label] of [['Noah Patel', 'Confirm'], ['Ava Chen', 'Offer times'], ['Zoe Hart', /^Approve /], ['Mia Lee', 'Mark received'], ['Kai Tanaka', 'Approve']]) {
        const row = main.locator('li').filter({ hasText: who });
        const names = await row.getByRole('button').evaluateAll(els => els.map(e => e.getAttribute('aria-label') || e.textContent));
        const want = typeof label === 'string' ? n => n === `${label}: ${who}` : n => label.test(n) && n.endsWith(`: ${who}`);
        assert.equal(names.filter(want).length, 1, `${who}: ${label} in ${JSON.stringify(names)}`);
      }
      assert.equal(await main.getByRole('button', { name: /^Open/ }).count(), 0, 'No Open buttons');
      if (width >= 800) {
        // Done right there.
        await main.locator('li').filter({ hasText: 'Zoe Hart' }).getByRole('button', { name: /^Approve .*: Zoe Hart$/ }).click();
        await page.getByText('Moved. Zoe has been emailed the new time').waitFor();
        await main.locator('li').filter({ hasText: 'Mia Lee' }).getByRole('button', { name: 'Mark received: Mia Lee', exact: true }).click();
        await page.getByText('Deposit from Mia marked received').waitFor();
        await main.locator('li').filter({ hasText: 'Kai Tanaka' }).getByRole('button', { name: 'Approve: Kai Tanaka', exact: true }).click();
        await page.getByText('Kai Tanaka has joined your studio').waitFor();
        // Open on the next step: Ava's request opens straight on Offer times.
        await main.locator('li').filter({ hasText: 'Ava Chen' }).getByRole('button', { name: 'Offer times: Ava Chen', exact: true }).click();
        await page.getByRole('dialog', { name: 'Offer times' }).waitFor();
        await page.getByRole('dialog', { name: 'Offer times' }).getByRole('button', { name: 'Cancel' }).click();
        await page.getByRole('button', { name: 'Close booking details' }).first().click();
        // Noah: one tap confirms.
        await main.locator('li').filter({ hasText: 'Noah Patel' }).getByRole('button', { name: 'Confirm: Noah Patel', exact: true }).click();
        await page.waitForFunction(() => true);
        for (let i = 0; i < 50 && !calls.includes('confirm noah'); i++) await page.waitForTimeout(100);
        assert.deepEqual(calls.sort(), ['approve kai', 'approve zoe', 'confirm noah', 'received mia payid']);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS Needs action one tap at ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
