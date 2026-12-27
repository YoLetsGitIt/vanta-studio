// Financial → Payouts → Pay out: the studio chooses which session dates the payout is
// for. "Everything owed" pays the whole balance as before; "Last week", "Last month" or
// their own dates list the unpaid sessions on those days with the artist's cut, add up
// the total (reimbursements optional), and record the payout with those dates.
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Today in the studio's time zone, as the page sees it (the browser runs in Melbourne
// time; CI's own clock is UTC, a day behind on Sunday evenings UTC).
const today = (() => {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('-').map(Number);
  return new Date(y, m - 1, d);
})();
const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - 7);
const lastWeek = [iso(monday), iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6))];

const summary = { artist_id: 'artist-0', artist_name: 'Sam Anderson', total_earned: 1000, earned_studio: 1000, earned_personal: 0, artist_payout: 600, reimbursed: 50, total_paid: 50, outstanding: 600, incomplete_recordings: 0 };
const session = (id, day, name, cut) => ({ booking_id: id, chosen_time: `${day}T01:00:00Z`, client_name: name, gross: cut * 2, artist_cut: cut });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500, locale: 'en-AU', timezoneId: 'Australia/Melbourne' });
      await setup(context);
      const posted = [];
      const previews = [];
      await context.route(/\/studio\/me\/payouts$/, r => {
        if (r.request().method() === 'POST') { posted.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { status: 'ok' } }); }
        return r.fulfill({ json: { payouts: [summary] } });
      });
      await context.route(/\/studio\/me\/reimbursements$/, r => r.fulfill({ json: { reimbursements: [] } }));
      await context.route(/\/studio\/me\/artists\/artist-0\/payouts$/, r => r.fulfill({ json: { payouts: [
        { id: 'p1', amount: 50, paid_at: '2026-11-30T05:00:00Z', payment_method: 'bank_transfer', period_from: '2026-11-17', period_to: '2026-11-23', bookings: [] },
      ] } }));
      await context.route(/\/studio\/me\/artists\/artist-0\/payout-preview/, r => {
        const u = new URL(r.request().url());
        const from = u.searchParams.get('from'), to = u.searchParams.get('to');
        previews.push([from, to]);
        const sessions = from === lastWeek[0] && to === lastWeek[1]
          ? [session('b1', lastWeek[0], 'Alexandra Montgomery-Williams', 120), session('b2', lastWeek[1], 'Chris Ng', 180)]
          : [];
        return r.fulfill({ json: { from, to, sessions, sessions_total: sessions.reduce((n, s) => n + s.artist_cut, 0), missing_recordings: 0, outstanding: 600, other_owed: 50 } });
      });

      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/financial?tab=payouts`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Pay out: Sam Anderson' }).click();
      const dialog = page.getByRole('dialog', { name: 'Sam Anderson' });
      await dialog.waitFor();
      const range = dialog.getByRole('group', { name: 'Pay for' });
      assert.deepEqual(await range.getByRole('button').allInnerTexts(), ['Everything owed', 'Last week', 'Last month', 'Choose dates'], `${width}: choices`);
      assert.equal(await range.getByRole('button', { name: 'Everything owed' }).getAttribute('aria-pressed'), 'true');
      await dialog.getByRole('button', { name: 'Record payout of $600' }).waitFor();
      await dialog.getByText('Sessions 17 Nov – 23 Nov').waitFor(); // history keeps the dates

      // Last week: the sessions on those days, their total and the reimbursement.
      await range.getByRole('button', { name: 'Last week' }).click();
      assert.equal(await dialog.getByLabel('From').inputValue(), lastWeek[0]);
      assert.equal(await dialog.getByLabel('To').inputValue(), lastWeek[1]);
      await dialog.getByText('Alexandra Montgomery-Williams').waitFor();
      await dialog.getByText('2 sessions').waitFor();
      const other = dialog.getByRole('checkbox', { name: 'Add reimbursements and other amounts owed' });
      assert.equal(await other.isChecked(), true, 'reimbursements added by default');
      await dialog.getByRole('button', { name: 'Record payout of $350' }).waitFor();
      await other.uncheck();
      const pay = dialog.getByRole('button', { name: 'Record payout of $300' });
      await pay.waitFor();
      const overflow = await dialog.evaluate(el => el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1);
      assert.equal(overflow, false, `${width}: no sideways scroll`);
      await page.screenshot({ path: path.join(os.tmpdir(), `payout-dates-${width}.png`) });

      // Dates in the wrong order can't be paid.
      await dialog.getByLabel('From').fill(lastWeek[1]);
      await dialog.getByLabel('To').fill(lastWeek[0]);
      await dialog.getByText('The end date is before the start date.').waitFor();
      assert.equal(await range.getByRole('button', { name: 'Choose dates' }).getAttribute('aria-pressed'), 'true');
      assert.equal(await dialog.getByRole('button', { name: /^Record payout/ }).isDisabled(), true);
      // Dates with nothing unpaid.
      await dialog.getByLabel('From').fill('2020-01-01');
      await dialog.getByLabel('To').fill('2020-01-31');
      await dialog.getByText('No unpaid sessions on these dates.').waitFor();

      // Back to last week and pay.
      await range.getByRole('button', { name: 'Last week' }).click();
      await other.uncheck();
      await pay.click();
      for (let i = 0; i < 20 && !posted.length; i++) await page.waitForTimeout(150);
      assert.deepEqual(
        { amount: posted.at(-1)?.amount, from: posted.at(-1)?.period_from, to: posted.at(-1)?.period_to },
        { amount: 300, from: lastWeek[0], to: lastWeek[1] }, `${width}: payout for last week`);
      assert.deepEqual(errors, []);
      console.log(`PASS payout dates ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
