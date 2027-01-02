// Clients: consent is per booking, so each row's chip is the next booking's consent (sent by
// the server as consent_booking): green once signed, red only on the day, amber once a form
// is out, grey before that, and no chip when nothing is booked or no form is due yet (a form
// from a past visit doesn't count). The client panel agrees, and its "Send consent link"
// sends the form for that booking. Studios whose clients sign at the desk see "Signs in
// studio" until the day. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;
const day = (n, hour = 11) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
const shortDay = value => new Date(value).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: new Date(value).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const template = { id: 'tmpl-1', name: 'Tattoo consent', updated_at: '2026-01-01T00:00:00Z', fields: [] };
const next = (id, n, extra = {}) => ({ id, status: 'confirmed', source: 'studio', chosen_time: day(n), signed: false, sent_at: null, ...extra });
const person = (id, name, consent, extra = {}) => ({ id, name, email: `${id}@example.test`, booking_count: 2, session_count: 1, next_booking: consent?.chosen_time ?? null, last_visit: day(-30), consent_booking: consent, ...extra });
const clients = [
  person('harper', 'Harper Quinn', next('h-next', 6)),
  person('mia', 'Mia Chen', null), // signed for a past visit, nothing booked
  person('noah', 'Noah Park', next('n-today', 0)),
  person('olive', 'Olive Reyes', next('o-next', 3, { signed: true })),
  person('piper', 'Piper Lane', next('p-next', 2, { sent_at: day(-1) })),
  person('quinn', 'Quinn Ito', next('q-next', 4, { status: 'awaiting_payment' })), // deposit first
];
const CHIPS = ['Consented', 'Not consented', 'Form sent', 'Not signed yet', 'Signs in studio'];
const harperBookings = [
  { id: 'h-next', requester_name: 'Harper Quinn', requester_email: 'harper@example.test', artist_id: 'artist-0', artist_name: 'Sam Anderson', status: 'confirmed', source: 'studio', chosen_time: day(6), created_at: day(-3), session_type: 'tattoo' },
  { id: 'h-past', requester_name: 'Harper Quinn', requester_email: 'harper@example.test', artist_id: 'artist-0', artist_name: 'Sam Anderson', status: 'completed', outcome: 'completed', final_price: 300, source: 'studio', chosen_time: day(-30), created_at: day(-40), session_type: 'tattoo' },
];
const pastForm = { id: 'sub-h', booking_id: 'h-past', template_id: 'tmpl-1', template_name: 'Tattoo consent', signer_name: 'Harper Quinn', submitted_at: day(-30), answers: { __agreed__: 'true' } };

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const [width, delivery] of [[1440, 'auto'], [390, 'auto'], [1440, 'in_studio']]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      const sent = [];
      await context.route('**/studio/me/consent-templates', r => r.fulfill({ json: { templates: [template] } }));
      await context.route('**/studio/me/consent-delivery', r => r.fulfill({ json: { mode: delivery } }));
      await context.route(/\/studio\/me\/clients(\?|$)/, r => r.fulfill({ json: { clients } }));
      await context.route(/\/studio\/me\/clients\/harper(\?|$)/, r => r.fulfill({ json: { client: { id: 'harper', name: 'Harper Quinn', email: 'harper@example.test' }, bookings: harperBookings } }));
      await context.route('**/studio/me/clients/consent-submissions?**', r => {
        const url = new URL(r.request().url());
        return r.fulfill({ json: { submissions: url.searchParams.get('email') === 'harper@example.test' ? [pastForm] : [] } });
      });
      await context.route('**/studio/me/clients/consent-link', r => {
        sent.push(r.request().postDataJSON());
        return r.fulfill({ json: { url: 'https://vanta.tattoo/consent?token=t', emailed: true } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      const row = name => page.locator('.studio-client-row', { hasText: name });
      await row('Harper Quinn').waitFor();
      const chipsOf = async name => {
        const found = [];
        for (const chip of CHIPS) if (await row(name).getByText(chip, { exact: true }).count()) found.push(chip);
        return found;
      };
      const later = delivery === 'in_studio' ? 'Signs in studio' : 'Not signed yet';
      assert.deepEqual(await chipsOf('Harper Quinn'), [later], 'six days ahead: grey, not red');
      assert.deepEqual(await chipsOf('Mia Chen'), [], 'a form from a past visit is no chip');
      assert.deepEqual(await chipsOf('Noah Park'), ['Not consented'], 'red on the day');
      assert.deepEqual(await chipsOf('Olive Reyes'), ['Consented']);
      assert.deepEqual(await chipsOf('Piper Lane'), ['Form sent']);
      assert.deepEqual(await chipsOf('Quinn Ito'), [], 'no form due before the deposit');
      // The next booking and last visit come with the list now.
      await row('Harper Quinn').getByText(`Next: ${shortDay(day(6))}`).waitFor();
      await row('Mia Chen').getByText(`Last visit ${shortDay(day(-30))}`).waitFor();

      // Harper's panel agrees with the row, and the link goes out for the next booking.
      await row('Harper Quinn').click();
      const panel = page.locator('#client-detail');
      await panel.getByRole('button', { name: /Tattoo consent/ }).first().waitFor(); // the past form, still listed
      await panel.getByText(later, { exact: true }).waitFor();
      await panel.getByText(`Harper hasn’t signed a consent form for ${shortDay(day(6))} yet.`).waitFor();
      assert.equal(await panel.getByText('Consented', { exact: true }).count(), 0, 'the past form does not count');
      if (shots) await page.screenshot({ path: `${shots}/client-list-consent-${width}-${delivery}.png` });
      await panel.getByRole('button', { name: 'Send consent link' }).click();
      await panel.getByText('Form sent', { exact: true }).waitFor();
      assert.equal(sent.length, 1);
      assert.equal(sent[0].booking_id, 'h-next', 'the form is for the next booking');
      assert.equal(sent[0].email, 'harper@example.test');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS client list consent ${width}px (${delivery})`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
