// The studio's Finish session follows the app's steps: What was it? (the artist's types,
// the booked one picked and folded, Change to pick another), Session length (a slider; an
// hourly type's price follows it), Final price with the deposit and what's left, Payment
// method (split across methods), Sold aftercare? (off; on asks how much), Photo (optional). Confirm waits until it's ready and sends
// the type, length, price, payments and photo. Remote services are mocked.
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.STUDIO_QA_OUTPUT;

// A tiny red PNG to pick as the photo.
function png() {
  const crc = buf => { let c, crc = 0xffffffff; for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(8 * (1 + 8 * 3)); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) raw[y * 25 + 1 + x * 3] = 220;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
      await setup(context);
      const start = new Date(Date.now() - 3 * 3600e3); start.setSeconds(0, 0);
      const booking = { id: 'fin-1', requester_name: 'Mia Chen', requester_email: 'mia@example.test', status: 'confirmed', source: 'studio', artist_id: 'artist-1', artist_name: 'Jamie Lee',
        chosen_time: start.toISOString(), proposed_duration_minutes: 120, estimated_quote: 300, deposit_required: true, deposit_amount: 100, deposit_paid_at: start.toISOString(), created_at: start.toISOString(), body_location: 'Arm', design_details: 'Swallow' };
      let outcome = null; let put = 0;
      await context.route(/\/studio\/me\/bookings(\?|$)/, r => r.fulfill({ json: { bookings: [booking] } }));
      await context.route(/\/studio\/me\/bookings\/fin-1$/, r => r.fulfill({ json: booking }));
      await context.route(/\/studio\/me\/bookings\/fin-1\/appointment-types$/, r => r.fulfill({ json: {
        types: [
          { id: 't-small', name: 'Small tattoo', duration_minutes: 120, color: '#3b82f6', price: 300, price_basis: null },
          { id: 't-half', name: 'Half day', duration_minutes: 240, color: '#8b5cf6', price: null, price_basis: 'hourly' },
        ], rates: { hourly_rate: 150 }, selected_id: 't-small' } }));
      await context.route(/\/studio\/me\/bookings\/fin-1\/work-photos\/sign$/, r => r.fulfill({ json: { uploads: [{ upload_url: 'https://storage.test/put/fin-1/p.jpg', path: 'fin-1/p.jpg' }] } }));
      await context.route('https://storage.test/**', r => { put++; assert.equal(r.request().headers()['content-type'], 'image/jpeg'); return r.fulfill({ status: 200, body: '' }); });
      await context.route(/\/studio\/me\/bookings\/fin-1\/outcome$/, r => { outcome = r.request().postDataJSON(); return r.fulfill({ json: { outcome: 'completed' } }); });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/appointments?booking=fin-1`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Finish session' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Finish session' });
      await dialog.getByText('Record how long it took and how it was paid.').waitFor();

      // Booked as Small tattoo: picked, folded, its length and price kept.
      await dialog.getByRole('button', { name: /^Small tattoo, 2 h · \$300\. Change$/ }).waitFor();
      assert.equal(await dialog.getByLabel('Session length').inputValue(), '120');
      assert.equal(await dialog.getByLabel('Final price').inputValue(), '300');
      await dialog.getByText('Left to collect').waitFor();
      assert.ok(await dialog.getByText('$200', { exact: true }).isVisible(), `${width}: 300 - 100 deposit`);
      await page.getByRole('status').filter({ hasText: 'Choose how the client paid.' }).waitFor();
      assert.ok(await dialog.getByRole('button', { name: 'Finish session', exact: true }).isDisabled(), `${width}: confirm waits`);

      // Change to Half day: priced from the hourly rate, following the length.
      await dialog.getByRole('button', { name: /Change$/ }).click();
      await dialog.getByRole('radio', { name: /Half day/ }).click();
      await dialog.getByText('4 h', { exact: true }).waitFor();
      assert.equal(await dialog.getByLabel('Final price').inputValue(), '600');
      const slider = dialog.getByLabel('Session length');
      await slider.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
      await dialog.getByText('5 h', { exact: true }).waitFor();
      assert.equal(await dialog.getByLabel('Final price').inputValue(), '750', `${width}: 5 h × $150`);

      // Payment as buttons. Paid partly by card, partly cash: Split, and the other row takes what's left.
      const methods = dialog.getByRole('group', { name: 'Payment method' });
      for (const name of ['Card', 'Cash', 'Transfer', 'Afterpay', 'Split']) await methods.getByRole('button', { name, exact: true }).waitFor();
      await methods.getByRole('button', { name: 'Card', exact: true }).click();
      assert.equal(await methods.getByRole('button', { name: 'Card', exact: true }).getAttribute('aria-pressed'), 'true');
      await methods.getByRole('button', { name: 'Split', exact: true }).click();
      assert.equal(await dialog.getByLabel('Payment 1 method').inputValue(), 'card', `${width}: split keeps the method chosen`);
      await dialog.getByLabel('Payment 2 method').selectOption('cash');
      await dialog.getByLabel('Payment 1 amount').fill('500');
      assert.equal(await dialog.getByLabel('Payment 2 amount').inputValue(), '250', `${width}: the rest goes on the other row`);
      await dialog.getByLabel('Payment 2 amount').fill('200');
      await page.getByRole('status').filter({ hasText: 'Payments need to add up to the final price.' }).waitFor();
      await dialog.getByLabel('Payment 2 amount').fill('250');
      await dialog.getByText('✓ Adds up to $750').waitFor();

      // Sold aftercare? Off to start; on, Confirm waits for how much.
      const aftercare = dialog.getByRole('group', { name: 'Sold aftercare?' });
      assert.equal(await aftercare.getByRole('button', { name: 'Not recorded' }).getAttribute('aria-pressed'), 'true', `${width}: nothing assumed to start`);
      assert.equal(await aftercare.getByRole('button', { name: 'Sold', exact: true }).getAttribute('aria-pressed'), 'false', `${width}: sold not picked`);
      assert.equal(await aftercare.getByRole('button', { name: 'Not sold' }).getAttribute('aria-pressed'), 'false', `${width}: not sold not picked`);
      await aftercare.getByRole('button', { name: 'Sold', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Enter how much aftercare was sold.' }).waitFor();
      assert.ok(await dialog.getByRole('button', { name: 'Finish session', exact: true }).isDisabled(), `${width}: confirm waits for the amount`);
      await dialog.getByLabel('Aftercare sold, in dollars').fill('45');

      // A photo of the work.
      await dialog.locator('input[type="file"]').setInputFiles({ name: 'work.png', mimeType: 'image/png', buffer: png() });
      await dialog.getByRole('img', { name: 'Photo of the finished work' }).waitFor();
      assert.equal(await dialog.getByRole('radio').count(), 0, `${width}: the list stays folded on the picked type`);
      if (shots) await page.screenshot({ path: `${shots}/finish-${width}.png`, fullPage: false });

      await dialog.getByRole('button', { name: 'Finish session', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.equal(put, 1, `${width}: photo uploaded once`);
      assert.deepEqual({ ...outcome, payment_splits: undefined }, { outcome: 'completed', final_price: 750, duration_minutes: 300, appointment_type_id: 't-half', work_photos: ['fin-1/p.jpg'], aftercare: 'sold', aftercare_sold_amount: 45, payment_splits: undefined });
      assert.deepEqual(outcome.payment_splits, [{ method: 'card', amount: 500 }, { method: 'cash', amount: 250 }]);
      assert.deepEqual(errors, []);
      console.log(`PASS finish like the app ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
