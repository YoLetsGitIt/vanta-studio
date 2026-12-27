// The booking panel says what each button will do: Confirm says the deposit is still
// due; Reassign artist opens a dialog in the studio's style; after the session there's
// one price ("$600 was $450") and one quiet line when no consent was signed; on the day,
// Sign here opens the form on this device (Send them the link is second); on a phone the
// deposit row reads "$100 · Link sent" on the label's line, not the booking's status again.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

const now = Date.now();
const iso = ms => new Date(ms).toISOString();
const B = {
  d1: { id: 'd1', requester_name: 'Noah Patel', requester_email: 'noah@example.test', status: 'requires_confirmation', source: 'booking_page', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: iso(now + 3 * 86400e3), proposed_duration_minutes: 120, estimated_quote: 450, deposit_required: true, deposit_amount: 100, created_at: iso(now - 86400e3) },
  c1: { id: 'c1', requester_name: 'Oliver Brown', requester_email: 'oliver@example.test', status: 'completed', outcome: 'completed', outcome_at: iso(now - 3600e3), source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: iso(now - 50 * 3600e3), proposed_duration_minutes: 120, estimated_quote: 450, final_price: 600, payment_method: 'card', created_at: iso(now - 9 * 86400e3) },
  t1: { id: 't1', requester_name: 'Isla Grant', requester_email: 'isla@example.test', status: 'confirmed', source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: (() => { const d = new Date(); d.setHours(23, 0, 0, 0); return d.toISOString(); })(), proposed_duration_minutes: 45, estimated_quote: 200, created_at: iso(now - 86400e3) },
  w1: { id: 'w1', requester_name: 'Ava Brooks', requester_email: 'ava@example.test', status: 'awaiting_payment', source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
    chosen_time: iso(now + 3 * 86400e3), proposed_duration_minutes: 120, estimated_quote: 450, deposit_required: true, deposit_amount: 100, selection_token_expires_at: iso(now + 2 * 86400e3), created_at: iso(now - 86400e3) },
};

async function contextAt(browser, width) {
  const phone = width < 500;
  const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: phone, hasTouch: phone });
  await setup(context);
  await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: Object.values(B) } }));
  for (const b of Object.values(B)) await context.route(new RegExp(`/studio/me/bookings/${b.id}$`), r => r.fulfill({ json: b }));
  return context;
}

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    {
      const context = await contextAt(browser, 1280);
      const consentLinks = [];
      await context.route(/\/studio\/me\/clients\/consent-link$/, r => { consentLinks.push(r.request().postDataJSON()); return r.fulfill({ json: { url: `${base}/consent?s=test-studio&t=abc`, emailed: false } }); });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));

      // Confirm, with the deposit not paid yet.
      await page.goto(`${base}/dashboard/appointments?booking=d1`, { waitUntil: 'networkidle' });
      await page.getByText('Noah chose a time. Confirm now; the $100 deposit is still due.', { exact: true }).waitFor();
      // Reassign artist: the studio's dialog, without the artist it's with now.
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Reassign artist' }).click();
      const reassign = page.getByRole('dialog', { name: 'Reassign artist' });
      await reassign.getByText('Give Noah’s request to another artist.').waitFor();
      const options = await reassign.locator('option').allInnerTexts();
      assert.ok(!options.includes('Jamie Lee'), `the current artist isn't offered: ${options}`);
      assert.ok(options.includes('Sam Anderson'));
      assert.equal(await page.locator('.studio-legacy-overlay').count(), 0, 'no old overlay');
      assert.ok(await reassign.getByRole('button', { name: 'Reassign' }).isDisabled(), 'waits for an artist');
      if (shots) await page.screenshot({ path: `${shots}/reassign-dialog.png` });
      await reassign.getByRole('button', { name: 'Cancel' }).click();
      await reassign.waitFor({ state: 'hidden' });

      // After the session: one price, and one quiet line for consent.
      await page.goto(`${base}/dashboard/appointments?booking=c1`, { waitUntil: 'networkidle' });
      const payment = page.locator('section[aria-labelledby="bdp-payment-title"]');
      await payment.getByText('was $450').waitFor();
      assert.equal(await payment.getByText('$450', { exact: true }).count(), 0, 'no second price row');
      await page.getByText('No consent form was signed for this booking.', { exact: true }).waitFor();
      assert.equal(await page.getByText('No consent on file').count(), 0, 'no red heading');
      assert.equal(await page.locator('section[aria-labelledby="bdp-consent-title"]').count(), 0, 'no consent card');

      // On the day: Sign here first, on this device, without emailing.
      await page.goto(`${base}/dashboard/appointments?booking=t1`, { waitUntil: 'networkidle' });
      const consent = page.locator('section[aria-labelledby="bdp-consent-title"]');
      await consent.getByText('It’s today: Isla can sign on this device.').waitFor();
      await consent.getByRole('button', { name: 'Send them the link' }).waitFor();
      const [tab] = await Promise.all([context.waitForEvent('page'), consent.getByRole('button', { name: 'Sign here' }).click()]);
      await tab.waitForURL(/\/consent\?s=test-studio/);
      assert.equal(consentLinks.at(-1)?.send_email, false, 'Sign here doesn’t email the client');
      assert.equal(consentLinks.at(-1)?.booking_id, 't1');
      await tab.close();
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS Confirm says the deposit is due, Reassign artist dialog, one price, quiet consent, Sign here on the day');
    }
    {
      const context = await contextAt(browser, 390);
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=w1`, { waitUntil: 'networkidle' });
      const row = page.locator('.studio-bdp-row', { has: page.locator('.studio-bdp-row-label', { hasText: 'Deposit' }) });
      await row.getByText('Link sent', { exact: true }).waitFor();
      assert.equal(await row.getByText('Waiting on client').count(), 0, 'the row doesn’t repeat the status');
      const label = await row.locator('.studio-bdp-row-label').boundingBox();
      const amount = await row.locator('.studio-bdp-deposit > span').first().boundingBox();
      assert.match(await row.locator('.studio-bdp-deposit > span').first().innerText(), /^\$100\b/);
      assert.ok(Math.abs((label.y + label.height / 2) - (amount.y + amount.height / 2)) < 8, `the amount sits on the label's line: ${JSON.stringify({ label, amount })}`);
      if (shots) await page.screenshot({ path: `${shots}/deposit-row-phone.png` });
      // After the session on a phone: one quiet consent row.
      await page.goto(`${base}/dashboard/appointments?booking=c1`, { waitUntil: 'networkidle' });
      const consentRow = page.locator('.studio-bdp-row', { has: page.locator('.studio-bdp-row-label', { hasText: 'Consent' }) });
      await consentRow.getByText('None signed', { exact: true }).waitFor();
      assert.equal(await consentRow.evaluate(el => /tone--danger/.test(el.className)), false, 'not red');
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS phone deposit row lines up and says Link sent; quiet consent row');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
