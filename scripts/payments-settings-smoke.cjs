// Settings → Payments: deposits either through Vanta (Stripe: card or PayTo) or straight to
// the studio (its own PayID or bank transfer), never both. Build the studio (out/) and serve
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
      const section = page.locator('section[aria-labelledby="deposit-options-title"]');
      await section.waitFor();
      const text = async () => (await section.innerText()).replace(/\s+/g, ' ');

      // Through Vanta: card and PayTo explained; the studio's own details aren't shown.
      const mode = section.getByRole('radiogroup', { name: 'How clients pay deposits' });
      assert.equal(await mode.getByRole('radio', { name: /Through Vanta/ }).getAttribute('aria-checked'), 'true');
      await section.getByText('How clients can pay', { exact: true }).waitFor();
      assert.equal(await section.getByRole('textbox', { name: 'PayID' }).count(), 0);
      assert.equal((await text()).includes('old@ink.example'), false, 'own PayID not shown while paying through Vanta');

      if (!connected) {
        await section.getByText('Connect Stripe to take deposits', { exact: true }).waitFor();
        // Straight to you needs no Stripe.
        await mode.getByRole('radio', { name: /Straight to you/ }).click();
        assert.equal(await section.getByText('Connect Stripe to take deposits', { exact: true }).count(), 0);
        await section.getByRole('textbox', { name: 'PayID' }).waitFor();
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.getByRole('button', { name: /^Sav/ }).waitFor({ state: 'detached' });
        assert.equal(puts.at(-1).card_enabled, false);
        assert.equal(puts.at(-1).payid_enabled, true);
        await section.getByText('Clients pay you directly by PayID.', { exact: true }).waitFor();
        console.log(`PASS not connected: Straight to you by PayID without Stripe at ${width}px`);
      } else {
        await section.getByText('Stripe connected', { exact: true }).waitFor();
        await section.getByText('See what the client pays').click();
        await section.locator('#fee-example-deposit').fill('250');
        assert.match(await text(), /Client pays \$258\.00/);
        await section.getByRole('radio', { name: /The studio/ }).click();
        assert.match(await text(), /You receive in Stripe \$242\.00/);
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.getByRole('button', { name: /^Sav/ }).waitFor({ state: 'detached' });
        assert.equal(puts.at(-1).booking_fee_payer, 'business');
        assert.equal(puts.at(-1).card_enabled, true);

        // Straight to you: PayID (kept from before) and bank transfer, with their details.
        await mode.getByRole('radio', { name: /Straight to you/ }).click();
        assert.equal(await section.getByText('How clients can pay', { exact: true }).count(), 0, 'Vanta details hidden');
        assert.equal(await section.getByRole('textbox', { name: 'PayID' }).inputValue(), 'old@ink.example');
        const bank = section.getByRole('switch', { name: 'Bank transfer' });
        assert.equal(await bank.getAttribute('aria-checked'), 'false', 'bank with missing details shows off');
        await bank.click();
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.getByText('Enter the account name, BSB and account number, or switch bank transfer off.').waitFor();
        await section.getByRole('textbox', { name: 'Account name' }).fill('Ink Studio Pty Ltd');
        await section.getByRole('textbox', { name: 'Account number' }).fill('12345678');
        await section.getByRole('button', { name: 'Save', exact: true }).click();
        await section.getByRole('button', { name: /^Sav/ }).waitFor({ state: 'detached' });
        const body = puts.at(-1);
        assert.equal(body.card_enabled, false);
        assert.equal(body.payid_enabled, true);
        assert.equal(body.bank_enabled, true);
        assert.equal(body.bank_account_number, '12345678');
        await section.getByText('Clients pay you directly by PayID or bank transfer.', { exact: true }).waitFor();
        if (process.env.STUDIO_QA_OUTPUT) await section.screenshot({ path: `${process.env.STUDIO_QA_OUTPUT}/payments-direct-${width}.png` });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'No sideways scroll');
        console.log(`PASS connected: through Vanta (fee payer) and straight to you (PayID + bank) at ${width}px`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
