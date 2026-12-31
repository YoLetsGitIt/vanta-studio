// Clients: details a form gave that differ from the client record wait in "New from a
// form" at the top of the panel. Apply changes the record, Ignore drops it, and nothing
// changes on its own (anyone with a form's link can type any email).
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;

const oldAddress = '1 Old Street, Melbourne VIC 3000';
const newAddress = '9 New Road, Sydney NSW 2000';
const newParts = { line1: '9 New Road', city: 'Sydney', state: 'NSW', postcode: '2000', country: 'AU' };

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      let client = { id: 'client-7', name: 'Ava Reed', email: 'ava@example.test', allergies: 'Latex', address: oldAddress, booking_count: 0 };
      const updates = [
        { id: 'fu-allergies', field: 'allergies', value: 'None', current: 'Latex', source: 'walk_in', created_at: new Date().toISOString() },
        { id: 'fu-address', field: 'address', value: newAddress, current: oldAddress, source: 'booking_form', created_at: new Date().toISOString() },
      ];
      const posted = [];
      await context.route('**/studio/me/consent-templates', r => r.fulfill({ json: { templates: [] } }));
      await context.route(/\/studio\/me\/clients(\?|$)/, r => r.fulfill({ json: { clients: [client] } }));
      await context.route(/\/studio\/me\/clients\/client-7(\?|$)/, r => r.fulfill({ json: { client, bookings: [], form_updates: posted.length ? [] : updates } }));
      await context.route(/\/studio\/me\/client-form-updates\/([\w-]+)$/, async r => {
        const id = r.request().url().split('/').pop();
        const { action } = JSON.parse(r.request().postData() || '{}');
        if (width === 390 && id === 'fu-allergies') return r.fulfill({ status: 500, json: { error: 'down' } });
        posted.push([id, action]);
        if (id === 'fu-address' && action === 'apply') client = { ...client, address: newAddress, address_parts: newParts };
        return r.fulfill({ json: { status: action } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/clients?client=client-7`, { waitUntil: 'networkidle' });
      const panel = page.locator('#client-detail');
      await panel.waitFor();
      const card = panel.locator('section', { has: page.getByRole('heading', { name: 'New from a form' }) });
      await card.waitFor();
      await card.getByText('Walk-in form', { exact: false }).waitFor();
      await card.getByText('Booking form', { exact: false }).waitFor();
      assert.equal(await card.locator('li').count(), 2);
      // The client's record is unchanged until someone applies it.
      await panel.getByText(oldAddress).first().waitFor();
      if (shots) await page.screenshot({ path: `${shots}/client-form-updates-${width}.png` });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');

      const item = field => card.locator('li').filter({ hasText: field });
      if (width === 1440) {
        await item('Allergies').getByRole('button', { name: 'Apply' }).click();
        await card.locator('li').filter({ hasText: 'Allergies' }).waitFor({ state: 'detached' });
        await item('Address').getByRole('button', { name: 'Ignore' }).click();
        await card.waitFor({ state: 'detached' });
        await panel.getByText(oldAddress).first().waitFor();
        assert.deepEqual(posted, [['fu-allergies', 'apply'], ['fu-address', 'ignore']]);
      } else {
        await item('Address').getByRole('button', { name: 'Apply' }).click();
        await card.locator('li').filter({ hasText: 'Address' }).waitFor({ state: 'detached' });
        await panel.getByText('9 New Road').first().waitFor();
        // A failed request keeps the update and says so.
        await item('Allergies').getByRole('button', { name: 'Apply' }).click();
        await card.getByRole('alert').filter({ hasText: 'Couldn’t update the client' }).waitFor();
        assert.equal(await card.locator('li').count(), 1);
        assert.deepEqual(posted, [['fu-address', 'apply']]);
      }
      assert.deepEqual(errors, []);
      console.log(`PASS form updates in the client panel ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
