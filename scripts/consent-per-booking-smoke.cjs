// Consent is per booking: a request shows no consent yet; a confirmed booking shows its
// own form's state with the one thing to do (Send link, Resend, or open it here when the
// studio has clients sign in the studio); after the session, one quiet line (nothing to do).
// Links are made for the booking. Settings has the three ways to send it. All faked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      let mode = 'auto';
      const links = [], puts = [];
      const soon = new Date(Date.now() + 3 * 86400e3).toISOString(), past = new Date(Date.now() - 3 * 86400e3).toISOString();
      const base0 = { requester_name: 'Ava Chen', requester_email: 'ava@example.test', source: 'studio', artist_id: 'artist-1', artist_name: 'Mia', session_type: 'tattoo', created_at: past, proposed_duration_minutes: 60 };
      const bookings = {
        req: { ...base0, id: 'req', status: 'pending' },
        conf: { ...base0, id: 'conf', status: 'confirmed', chosen_time: soon, consent_request: null },
        sent: { ...base0, id: 'sent', status: 'confirmed', chosen_time: soon, consent_request: { sent_at: '2026-12-25T01:00:00Z', expires_at: soon, used_at: null } },
        done: { ...base0, id: 'done', status: 'completed', outcome: 'completed', chosen_time: past, final_price: 300 },
      };
      await context.route(/\/studio\/me\/bookings\/(req|conf|sent|done)$/, r => r.fulfill({ json: bookings[r.request().url().split('/').at(-1)] }));
      await context.route(/\/studio\/me\/bookings\/[^/]+\/consent-submissions/, r => r.fulfill({ json: { submissions: [], total: 0 } }));
      await context.route(/\/studio\/me\/consent-templates/, r => r.fulfill({ json: { templates: [{ id: 'tpl-1', name: 'Consent', type: 'consent', is_active: true, fields: [] }] } }));
      await context.route(/\/studio\/me\/consent-delivery$/, r => {
        if (r.request().method() === 'PUT') { mode = r.request().postDataJSON().mode; puts.push(mode); }
        return r.fulfill({ json: { mode } });
      });
      await context.route(/\/studio\/me\/clients\/consent-link$/, r => { links.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { token: 't', url: 'https://vanta.tattoo/consent?token=t', emailed: r.request().postDataJSON().send_email !== false } }); });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      const open = async id => {
        await page.goto(`${base}/dashboard/appointments?booking=${id}`, { waitUntil: 'networkidle' });
        const panel = page.locator('.studio-booking-detail');
        await panel.getByText('Ava Chen').first().waitFor();
        return panel;
      };

      // A request: no consent yet.
      let panel = await open('req');
      await page.waitForTimeout(300);
      assert.equal(await panel.getByText(/Not signed|Send consent link|Send link/).count(), 0, 'No consent on a request');

      // Confirmed, nothing sent: Not signed, send it for this booking.
      panel = await open('conf');
      await panel.getByText(/Not signed|No form signed yet/).first().waitFor();
      await panel.getByRole('button', { name: /Send (consent )?link/ }).first().click();
      for (let i = 0; i < 30 && !links.length; i++) await page.waitForTimeout(100);
      assert.equal(links.at(-1)?.booking_id, 'conf', 'The link is made for this booking');

      // A link already went out: says when, offers Resend.
      panel = await open('sent');
      await panel.getByText(/Sent 25 Dec|Form sent 25 Dec/).first().waitFor();
      await panel.getByRole('button', { name: /Resend|Send it again/ }).first().waitFor();

      // After the session: nothing to send.
      panel = await open('done');
      await panel.getByText(/No consent form was signed for this booking\.|None signed/).first().waitFor();
      assert.equal(await panel.getByText('No consent on file').count(), 0, 'no red heading after the session');
      assert.equal(await panel.getByRole('button', { name: /Send (consent )?link|Resend|Send it again/ }).count(), 0, 'No Send link after the session');

      // Clients sign in the studio: the form opens here, made for the booking, not emailed.
      await page.goto(`${base}/dashboard/settings?tab=consent`, { waitUntil: 'networkidle' });
      const group = page.getByRole('radiogroup', { name: 'Send the consent form' });
      await group.getByRole('radio', { name: /Automatically/ }).waitFor();
      assert.equal(await group.getByRole('radio', { name: /Automatically/ }).getAttribute('aria-checked'), 'true');
      await group.getByRole('radio', { name: /In the studio/ }).click();
      for (let i = 0; i < 30 && !puts.length; i++) await page.waitForTimeout(100);
      assert.deepEqual(puts, ['in_studio']);
      panel = await open('conf');
      await panel.getByText(/Signs in the studio/).first().waitFor();
      const popup = context.waitForEvent('page');
      await panel.getByRole('button', { name: /Open the form here/ }).first().click();
      const opened = await popup; await opened.close();
      assert.deepEqual({ booking: links.at(-1).booking_id, email: links.at(-1).send_email }, { booking: 'conf', email: false });

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS consent per booking at ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
