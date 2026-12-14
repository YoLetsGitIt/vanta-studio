// An artist's own appointment type: with an hourly rate, the price starts at the rate and
// follows the length (still typed over). There's no "Quoted": every type has a price.
// Both the dialog (+ on the artist's row) and the in-place editor on their menu.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3029';

// The price follows the length a moment after it changes (an effect): wait up to 2s.
async function settle(input, want) {
  for (let i = 0; i < 20 && (await input.inputValue()) !== want; i++) await new Promise(r => setTimeout(r, 100));
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const [width, height] of [[1440, 1000], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await setup(context);
      const types = [
        { id: 'shared-1', name: 'Consultation', duration_minutes: 30, color: '#06b6d4', price: null, price_basis: null, deposit: null, archived: false, artist_id: null, audience: 'tattoo', not_offered_by: [] },
        { id: 'sam-1', name: 'Full day', duration_minutes: 480, color: '#8b5cf6', price: 1400, price_basis: null, deposit: 200, archived: false, artist_id: 'artist-0', artist_owned: true, not_offered_by: [] },
      ];
      const writes = [];
      await context.route(/\/studio\/me\/appointment-types/, async route => {
        const req = route.request(), method = req.method(), body = req.postDataJSON?.() ?? null;
        if (method !== 'GET') writes.push({ method, body });
        if (method === 'POST') { const t = { id: `new-${writes.length}`, archived: false, not_offered_by: [], ...body }; types.push(t); return route.fulfill({ status: 201, json: t }); }
        if (method === 'PATCH') { const t = types.find(x => req.url().endsWith(x.id)); Object.assign(t, body); return route.fulfill({ json: t }); }
        return route.fulfill({ json: { types, studio_sets_for: ['artist-0', 'artist-1'] } });
      });
      // Sam charges $150 an hour; Jamie has no hourly rate.
      await context.route(/\/studio\/me\/artist-rates$/, route => route.fulfill({ json: { rates: [{ artist_id: 'artist-0', hourly_rate: 150 }] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
      await page.locator('[data-tour-settings-tab="types"]').first().click(); // appointment types have their own tab
      await page.getByRole('group', { name: 'All tattooers' }).waitFor();
      assert.ok(await page.getByRole('group', { name: 'All tattooers' }).getByText('No price').isVisible(), `${width}: an old quoted type reads No price`);

      // + for Sam: the price starts at an hour of his rate and follows the length.
      await page.getByRole('button', { name: 'Add a type for Sam Anderson' }).click();
      const dialog = page.getByRole('dialog');
      const price = dialog.getByLabel('Price ($)');
      assert.equal(await dialog.getByRole('radio', { name: 'Quoted' }).count(), 0, `${width}: no Quoted`);
      assert.equal(await price.inputValue(), '150', `${width}: 1 h of $150/h`);
      await dialog.getByText('$150/h × 1 h').waitFor();
      await dialog.getByLabel('Hours').selectOption('3');
      assert.equal(await price.inputValue(), '450', `${width}: 3 h`);
      await price.fill('400'); // typed over: the sum goes
      assert.equal(await dialog.getByText(/\/h ×/).count(), 0, `${width}: sum hidden once typed over`);
      await dialog.getByLabel('Minutes').selectOption('30');
      assert.equal(await price.inputValue(), '525', `${width}: length change prices it again`);
      await dialog.getByText('$150/h × 3 h 30 min').waitFor();
      await dialog.getByLabel('Minutes').selectOption('0');
      await price.fill('400');
      await dialog.getByLabel('Name').fill('Half day');
      await dialog.getByRole('button', { name: 'Add type' }).click();
      await dialog.waitFor({ state: 'detached' });
      let w = writes.at(-1);
      assert.deepEqual([w.method, w.body.artist_id, w.body.duration_minutes, w.body.price], ['POST', 'artist-0', 180, 400], `${width}: typed price kept`);

      // Jamie has no hourly rate: nothing filled in, and a price is needed.
      await page.getByRole('button', { name: 'Add a type for Jamie Lee' }).click();
      assert.equal(await dialog.getByLabel('Price ($)').inputValue(), '', `${width}: no rate, no price`);
      await dialog.getByLabel('Name').fill('Walk-in');
      await dialog.getByRole('button', { name: 'Add type' }).click();
      await dialog.getByText('Enter the price, or choose another way to price it.').waitFor();
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      // A studio type has no Quoted either.
      await page.getByRole('group', { name: 'All tattooers' }).getByRole('button', { name: /^Consultation/ }).click();
      assert.equal(await dialog.getByRole('radio', { name: 'Quoted' }).count(), 0, `${width}: studio type, no Quoted`);
      assert.equal(await dialog.getByRole('radio', { name: 'Set price' }).getAttribute('aria-checked'), 'true');
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      // On Sam's menu: a saved type keeps its price until the length changes.
      await page.getByRole('button', { name: 'Open Sam Anderson’s menu' }).click();
      const menu = page.getByRole('list', { name: 'Sam Anderson’s types' });
      await menu.getByRole('button', { name: 'Change Full day' }).click();
      let form = page.getByRole('form', { name: 'Change Full day' });
      assert.equal(await form.getByLabel(/Price/).inputValue(), '1400', `${width}: saved price kept`);
      await form.getByLabel('Hours').selectOption('6');
      await settle(form.getByLabel(/Price/), '900');
      assert.equal(await form.getByLabel(/Price/).inputValue(), '900', `${width}: 6 h of $150/h`);
      await form.getByLabel('Minutes').selectOption('30');
      await settle(form.getByLabel(/Price/), '975');
      assert.equal(await form.getByLabel(/Price/).inputValue(), '975', `${width}: 6.5 h`);
      await form.getByRole('button', { name: 'Save' }).click();
      await form.waitFor({ state: 'detached' });
      w = writes.at(-1);
      assert.deepEqual([w.method, w.body.duration_minutes, w.body.price], ['PATCH', 390, 975], `${width}: in place saved`);
      await page.getByRole('button', { name: '+ Add a type for Sam' }).click();
      form = page.getByRole('form', { name: 'New type' });
      assert.equal(await form.getByLabel(/Price/).inputValue(), '150', `${width}: new in place starts at 1 h`);
      await form.getByLabel(/Price/).fill('');
      await form.getByLabel('Name').fill('Touch-up');
      await form.getByRole('button', { name: 'Add' }).click();
      await form.getByText('Enter the price.').waitFor();

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `${width}: page wider than the screen: ${overflow}`);
      assert.deepEqual(errors, []);
      console.log(`PASS hourly price ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
