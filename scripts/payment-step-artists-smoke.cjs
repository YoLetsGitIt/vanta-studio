// Record payment is Finish session's payment step: editing picks the method already
// recorded, the price box has its "$", and the receipt shows the deposit and what's left.
// A deposit that was asked for and never paid says "$100 · not paid" (not "None"). The
// Artists pages use plain words (Artists, "Studio keeps 25%", 1 h 30 min; no Join requests
// button when nobody's waiting, as artists join with the studio code or an invite),
// an artist's upcoming bookings open, and their booking types and rates are one link
// away. Reports → Performance leaves out columns nobody has figures for.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1280, 390]) {
      const phone = width < 500;
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: phone, hasTouch: phone });
      await setup(context);
      const errors = [];
      const start = new Date(Date.now() - 26 * 3600e3); start.setSeconds(0, 0);
      // Paid $375 by card at the finish (no separate payment rows), $100 deposit paid.
      const done = { id: 'rec-1', requester_name: 'Oliver Brown', requester_email: 'oliver@example.test', status: 'completed', outcome: 'completed', outcome_at: new Date().toISOString(),
        source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee', chosen_time: start.toISOString(), proposed_duration_minutes: 120, final_price: 375, payment_method: 'card',
        deposit_required: true, deposit_amount: 100, deposit_paid_at: start.toISOString(), created_at: start.toISOString() };
      // Over, to finish: a $100 deposit was asked for and never paid.
      const over = { id: 'fin-2', requester_name: 'Mia Carter', requester_email: 'mia@example.test', status: 'confirmed', source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
        chosen_time: new Date(Date.now() - 4 * 3600e3).toISOString(), proposed_duration_minutes: 120, estimated_quote: 300, deposit_required: true, deposit_amount: 100, created_at: start.toISOString() };
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [done, over] } }));
      await context.route(/\/studio\/me\/bookings\/rec-1$/, r => r.fulfill({ json: done }));
      await context.route(/\/studio\/me\/bookings\/rec-1\/payment$/, r => r.fulfill({ json: { all_splits: [] } }));
      await context.route(/\/studio\/me\/bookings\/fin-2$/, r => r.fulfill({ json: over }));
      await context.route(/\/studio\/me\/bookings\/fin-2\/appointment-types$/, r => r.fulfill({ json: { types: [], rates: null, selected_id: null } }));
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message));

      // Record payment, editing what was recorded at the finish.
      await page.goto(`${base}/dashboard/appointments?booking=rec-1`, { waitUntil: 'networkidle' });
      await page.getByText('Paid $375 · Card', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Edit payment' }).click();
      const record = page.getByRole('dialog', { name: 'Record payment' });
      await record.waitFor();
      assert.equal(await record.getByRole('button', { name: 'Card', exact: true }).getAttribute('aria-pressed'), 'true', `${width}: the recorded method is picked`);
      const price = record.getByLabel('Final price');
      assert.equal(await price.inputValue(), '375');
      assert.equal(await price.evaluate(el => el.parentElement.textContent.trim()), '$', `${width}: "$" in the price box`);
      const receipt = record.getByLabel('What’s left to collect');
      await receipt.getByText(/^Deposit paid/).waitFor();
      await receipt.getByText('−$100', { exact: true }).waitFor();
      await receipt.getByText('$275', { exact: true }).waitFor();
      if (shots) await page.screenshot({ path: `${shots}/record-payment-${width}.png` });
      await record.getByRole('button', { name: 'Cancel' }).click();
      await record.waitFor({ state: 'hidden' });

      // Finish session: the unpaid deposit says so, and nothing comes off what's left.
      await page.goto(`${base}/dashboard/appointments?booking=fin-2`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Finish session' }).first().click();
      const finish = page.getByRole('dialog', { name: 'Finish session' });
      const left = finish.getByLabel('What’s left to collect');
      await left.getByText('$100 · not paid', { exact: true }).waitFor();
      assert.equal(await left.getByText('None', { exact: true }).count(), 0);
      await left.getByText('$300', { exact: true }).first().waitFor();
      assert.equal(await left.locator('strong').last().innerText(), '$300', `${width}: the whole price is left to collect`);
      if (shots) await page.screenshot({ path: `${shots}/finish-unpaid-deposit-${width}.png` });
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS Record payment = Finish session's payment step, unpaid deposit at ${width}px`);
    }

    // Artists, an artist's page, their booking types, and Reports → Performance.
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await setup(context);
      const today = new Date(); today.setHours(12, 0, 0, 0);
      await context.route(/\/studio\/me\/bookings\/booking-2$/, r => r.fulfill({ json: { id: 'booking-2', requester_name: 'Alexandra Montgomery-Williams', status: 'confirmed', source: 'studio',
        artist_id: 'artist-1', artist_name: 'Jamie Lee', chosen_time: today.toISOString(), proposed_duration_minutes: 90, created_at: today.toISOString() } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/artists`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Artists', exact: true, level: 1 }).waitFor();
      assert.equal(await page.getByText(/My Artists|Pending Review/).count(), 0);
      await page.getByText(/1 session · 1 h 30 min/).first().waitFor();
      assert.equal(await page.getByRole('button', { name: /^Join requests/ }).count(), 0, 'no Join requests button with nobody waiting');
      assert.equal(await page.getByText(/\d hrs?\b/).count(), 0, 'no "hrs"');

      await page.goto(`${base}/dashboard/artists?id=membership-1`, { waitUntil: 'networkidle' });
      // Commission in plain words: Jamie has their own studio-booking rate.
      await page.getByText('Set just for Jamie', { exact: true }).waitFor();
      await page.getByText('Studio keeps 25%', { exact: true }).waitFor();
      assert.equal(await page.getByText(/studio rate$/).count() <= 1, true);
      // Their booking types and rates, one link away.
      const types = page.getByRole('link', { name: 'Booking types and rates for Jamie Lee' });
      assert.match(await types.getAttribute('href'), /\/dashboard\/settings\?tab=types&artist=artist-1$/);
      // An upcoming booking opens.
      const row = page.getByRole('button', { name: /Open booking$/ }).first();
      await row.click();
      await page.locator('.studio-booking-detail').first().waitFor();
      if (shots) await page.screenshot({ path: `${shots}/artist-page.png` });

      await page.goto(`${base}/dashboard/settings?tab=types&artist=artist-1`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'All artists' }).waitFor({ timeout: 15000 });

      await page.goto(`${base}/dashboard/reports?tab=performance`, { waitUntil: 'networkidle' });
      await page.locator('thead th', { hasText: 'Sessions' }).first().waitFor();
      const headers = (await page.locator('thead th').allInnerTexts()).map(h => h.trim());
      for (const shown of ['Artist', 'Sessions', 'Sales']) assert.ok(headers.includes(shown), `${shown} column: ${headers}`);
      for (const empty of ['Average booking', 'Deposits', 'Hours', 'Sales per hour']) assert.ok(!headers.includes(empty), `no empty ${empty} column: ${headers}`);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS Artists words, artist page links and bookings, empty Performance columns left out');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
