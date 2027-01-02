// Clients: the panel's numbers are Next booking, Last visit, Total spent and No-shows;
// consent follows the next booking, so days ahead it's a grey "Not signed yet" in the panel
// and the list (never red), and with nothing booked there's no consent chip at all;
// emailing a campaign is a small Email button that opens a dialog.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;
const day = n => { const d = new Date(Date.now() + n * 86400e3); d.setHours(11, 0, 0, 0); return d.toISOString(); };
const template = { id: 'tmpl-1', name: 'Tattoo consent', updated_at: '2026-01-01T00:00:00Z', fields: [] };

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [width, upcoming] of [[1440, true], [390, false]]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      const mk = (id, n, extra) => ({ id, requester_name: 'Mia Chen', requester_email: 'mia@example.test', artist_id: 'artist-0', artist_name: 'Sam Anderson', status: 'completed', source: 'studio', chosen_time: day(n), created_at: day(n - 10), session_type: 'tattoo', ...extra });
      const bookings = [
        mk('b1', -40, { outcome: 'completed', final_price: 450 }),
        mk('b2', -12, { outcome: 'completed', final_price: 300.5 }),
        mk('b3', -5, { outcome: 'no_show', status: 'confirmed' }),
        ...(upcoming ? [mk('b4', 9, { status: 'confirmed' })] : []),
      ];
      const client = { id: 'client-9', name: 'Mia Chen', email: 'mia@example.test', booking_count: bookings.length, last_booking: bookings.at(-1).chosen_time,
        consent_booking: upcoming ? { id: 'b4', status: 'confirmed', source: 'studio', chosen_time: day(9), signed: false, sent_at: null } : null };
      await context.route('**/studio/me/consent-templates', r => r.fulfill({ json: { templates: [template] } }));
      await context.route(/\/studio\/me\/clients(\?|$)/, r => r.fulfill({ json: { clients: [client] } }));
      await context.route(/\/studio\/me\/clients\/client-9(\?|$)/, r => r.fulfill({ json: { client, bookings } }));
      await context.route('**/studio/me/marketing/templates', r => r.fulfill({ json: { templates: [{ id: 't1', name: 'We miss you', subject: 'Come back', body: 'Hi' }] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/clients?client=client-9`, { waitUntil: 'networkidle' });
      const panel = page.locator('#client-detail');
      await panel.waitFor();
      const stat = label => panel.locator('dl div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
      assert.equal(await stat('Total spent').textContent(), '$750.50');
      assert.equal(await stat('No-show').textContent(), '1');
      assert.equal(await stat('Next booking').textContent(), upcoming ? new Date(day(9)).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: new Date(day(9)).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : 'None');
      assert.notEqual(await stat('Last visit').textContent(), 'None');
      assert.equal(await panel.locator('dt', { hasText: /^Age$/ }).count(), 0, 'age is in Contact, not the numbers');
      assert.equal(await panel.locator('dt', { hasText: /^Completed$/ }).count(), 0);

      // Consent: the next booking's, grey days ahead (red is for the day itself); nothing
      // to show with nothing booked.
      if (upcoming) {
        await panel.getByText('Not signed yet', { exact: true }).waitFor();
        assert.equal(await page.locator('.studio-client-row').getByText('Not signed yet', { exact: true }).count(), 1);
      } else {
        await panel.getByText('Last visit', { exact: true }).waitFor();
        assert.equal(await page.getByText('Not signed yet', { exact: true }).count(), 0, 'no consent chip with nothing booked');
      }
      assert.equal(await page.getByText('Not consented', { exact: true }).count(), 0, 'not red days ahead');

      // Email: no campaign box in the panel; the button opens it.
      assert.equal(await panel.getByText('Send an email').count(), 0);
      assert.equal(await panel.getByLabel('Email campaign').count(), 0);
      if (shots) await page.screenshot({ path: `${shots}/client-panel-${width}.png` });
      await panel.getByRole('button', { name: 'Email', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Email Mia' });
      await dialog.getByLabel('Email campaign').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS client panel ${width}px (${upcoming ? 'booking to come' : 'nothing booked'})`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
