// Settings → Payments: deposits by Stripe (card / PayTo), the studio's PayID and bank
// transfer, in any mix; the platform fee is only on Stripe. Build the studio (out/) and serve
// it first. All backend calls are mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || process.env.VANTA_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || process.env.VANTA_STUDIO_TEST_URL || 'http://127.0.0.1:3029';

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [width, connected] of [[1280, true], [1280, false], [390, true]]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      await setup(context);
      const puts = [];
      let saved = { payid: 'old@ink.example', payid_name: '', payid_enabled: true, bank_account_name: '', bank_bsb: '062-000', bank_account_number: '', bank_enabled: true, card_enabled: true, booking_fee_payer: 'client' };
      await context.route(/\/studio\/me\/deposit-methods/, route => {
        if (route.request().method() === 'PUT') {
          const body = route.request().postDataJSON();
          puts.push(body);
          saved = { ...saved, ...body };
          return route.fulfill({ json: saved });
        }
        return route.fulfill({ json: saved });
      });
      await context.route(/\/studio\/me\/stripe\/status/, route => route.fulfill({ json: connected
        ? { connected: true, charges_enabled: true, details_submitted: true, payouts_enabled: true }
        : { connected: false, charges_enabled: false } }));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
      await page.goto(`${base}/dashboard/settings?tab=payments`, { waitUntil: 'networkidle' });
      const section = page.locator('section[aria-labelledby="deposits-title"]');
      await section.waitFor();
      const text = async () => (await section.innerText()).replace(/\s+/g, ' ');

      // Every way is its own switch: Stripe (card / PayTo), PayID, bank transfer.
      assert.equal(await section.getByRole('radiogroup', { name: 'How clients pay deposits' }).count(), 0, 'no one-or-the-other choice');
      const payid = section.getByRole('switch', { name: 'PayID' });
      const bank = section.getByRole('switch', { name: 'Bank transfer' });
      assert.equal(await payid.getAttribute('aria-checked'), 'true', 'PayID saved before shows on');
      assert.equal(await section.getByRole('textbox', { name: 'PayID' }).inputValue(), 'old@ink.example');
      assert.equal(await bank.getAttribute('aria-checked'), 'false', 'bank with missing details shows off');
      // What the client sees, from these settings.
      const preview = section.getByRole('group', { name: 'What your client sees' });
      await preview.waitFor();

      if (!connected) {
        await section.getByRole('button', { name: 'Connect Stripe' }).waitFor();
        await preview.getByText(/^PayID/).first().waitFor();
        assert.equal(await section.getByRole('switch', { name: 'Card or PayTo' }).count(), 0, 'no card switch before Stripe');
        await section.getByText('PayID', { exact: true }).first().waitFor();
        assert.equal(await section.locator('dd').first().innerText(), 'PayID');
        console.log(`PASS not connected: PayID on without Stripe at ${width}px`);
      } else {
        const card = section.getByRole('switch', { name: 'Card or PayTo' });
        assert.equal(await card.getAttribute('aria-checked'), 'true');
        assert.equal(await section.locator('dd').first().innerText(), 'Card / PayTo, PayID');
        assert.equal(await section.locator('dd').nth(1).innerText(), 'Paid by the client');
        // Platform fee example and who pays it.
        await section.getByText('Who pays the platform fee', { exact: true }).waitFor();
        await section.locator('#fee-example-deposit').fill('250');
        await preview.getByText('$258.00', { exact: true }).waitFor();
        await preview.getByText(/^PayID/).first().waitFor();
        await section.getByRole('radio', { name: /The studio/ }).click();
        
        await preview.getByText('Fee covered by you: you receive $242.00').waitFor();
        // Bank transfer on too, with its details: all three together.
        await bank.click();
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.getByText('Enter the account name, BSB and account number, or switch bank transfer off.').waitFor();
        await section.getByRole('textbox', { name: 'Account name' }).fill('Ink Studio Pty Ltd');
        await section.getByRole('textbox', { name: 'Account number' }).fill('12345678');
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.locator('dd', { hasText: 'Card / PayTo, PayID, Bank transfer' }).waitFor();
        const body = puts.at(-1);
        assert.equal(body.card_enabled, true);
        assert.equal(body.payid_enabled, true);
        assert.equal(body.bank_enabled, true);
        assert.equal(body.booking_fee_payer, 'business');
        // Card off: PayID and bank stay.
        await card.click();
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.locator('dd', { hasText: /^PayID, Bank transfer$/ }).waitFor();
        assert.equal(puts.at(-1).card_enabled, false);
        if (process.env.STUDIO_QA_OUTPUT) await section.screenshot({ path: `${process.env.STUDIO_QA_OUTPUT}/payments-mix-${width}.png` });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'No sideways scroll');
        console.log(`PASS connected: card / PayTo, PayID and bank together; fee payer; card off at ${width}px`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
