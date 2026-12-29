// Booking details on a phone: the appointment, then one list of rows (price, deposit,
// consent, allergies, and Type: tattoo or piercing and the booking type, with the details under it); "Deposit: None", the source pill and long
// explanations are left out; notes, timeline, marketing and other bookings wait behind
// "More details", which opens and closes them; No show and Cancel wait behind More, on phones and computers, under one next step. Desktop keeps the details in view. Booking details have no
// SMS reminder switch, and email marketing is shown read only. All requests mocked.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup, booking } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
// 37 minutes ago, but never before today's midnight (a walk-in from yesterday reads differently).
const midnight = new Date(); midnight.setHours(0, 1, 0, 0);
const start = new Date(Math.max(Date.now() - 37 * 60000, midnight.getTime()));
const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
const walkin = { ...booking, session_type: 'small', source: 'walkin', chosen_time: local(start), length_open: true, duration_minutes: null, estimated_quote: null };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE || undefined });
  try {
    for (const phone of [true, false]) {
      const context = await browser.newContext({ viewport: phone ? { width: 402, height: 874 } : { width: 1440, height: 900 }, isMobile: phone, hasTouch: phone });
      await setup(context);
      await context.route('**/studio/me/bookings/booking-1', r => r.fulfill({ json: walkin }));
      await context.route(/\/studio\/me\/appointment-types(\?|$)/, r => r.fulfill({ json: { types: [{ id: 'tu', name: 'Touch-up', duration_minutes: 60, color: '#64748b', price: null, price_basis: null, deposit: null, archived: false, artist_id: null, not_offered_by: [] }] } }));
      await context.route('**/studio/me/clients', r => r.fulfill({ json: { clients: [{ id: 'client-1', name: booking.requester_name, email: booking.requester_email, email_marketing_opt_in: true, sms_marketing_opt_in: false, email_unsubscribed: false }] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + '/dashboard/appointments?booking=booking-1', { waitUntil: 'networkidle' });
      const panel = page.locator('.studio-booking-detail');
      await panel.getByText(/min so far/).first().waitFor();
      const visible = async text => (await panel.getByText(text).first().isVisible().catch(() => false));
      const more = panel.getByRole('button', { name: 'More details' });
      if (phone) {
        assert.equal(await visible(/min so far/), true, 'how long so far');
        assert.equal(await visible(/Its length is recorded/), false, 'no explanation');
        assert.equal(await visible(booking.requester_email), true, 'the email shows with the phone');
        assert.equal(await visible('Walk-in'), false, 'no source pill');
        assert.equal(await visible('None'), false, 'no "Deposit: None"');
        assert.equal(await visible('Timeline'), false, 'timeline waits behind More details');
        assert.equal(await visible('Marketing'), false, 'marketing waits behind More details');
        await panel.locator('.studio-bdp-row', { hasText: 'Price' }).waitFor();
        // What the session is shows without opening More details.
        const sessionText = await panel.locator('.studio-bdp-row--type').innerText();
        assert.match(sessionText, /Tattoo/); assert.match(sessionText, /Upper arm/);
        assert.equal(await panel.getByText(/Small/).count(), 0, "the old session_type size isn't shown");
        assert.equal(await panel.locator('.studio-detail-section', { hasText: 'Payment' }).count(), 0, 'no Payment card');
        // The booking type is the Type row's answer (not beside the status), with the session under it.
        const sessionRow = panel.locator('.studio-bdp-row--type');
        await sessionRow.getByLabel('Booking type').waitFor({ state: 'attached' });
        // One line: the kind, then the type; size, placement and colour under it.
        assert.match(await sessionRow.innerText(), /Type[\s\S]*Tattoo[\s\S]*Booking type[\s\S]*Upper arm/);
        assert.equal(await sessionRow.locator('.studio-type-chip').evaluate(el => getComputedStyle(el).borderTopWidth), '0px', 'no bordered chip');
        assert.equal(await panel.locator('.studio-bdp-header').getByLabel('Booking type').count(), 0, 'no type chip in the header');
        // The main step, with No show and Cancel behind •••.
        assert.equal(await panel.getByRole('button', { name: /No-show/ }).count(), 0);
        await page.getByRole('button', { name: 'More actions' }).click();
        const sheet = page.getByRole('menu', { name: 'More actions' });
        await sheet.getByRole('menuitem', { name: 'No-show' }).waitFor();
        await sheet.getByRole('menuitem', { name: 'Cancel booking' }).waitFor();
        await page.keyboard.press('Escape');
        await sheet.waitFor({ state: 'hidden' });
        await panel.getByRole('button', { name: /Finish session/ }).waitFor();
        await more.click();
        await panel.getByText('Timeline').first().waitFor();
        await panel.getByText('Marketing').first().waitFor();
        await panel.getByRole('button', { name: 'Fewer details' }).click();
        await panel.getByText('Timeline').first().waitFor({ state: 'hidden' });
        // Everything else still on the first screen fits without sideways scroll.
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      } else {
        assert.equal(await more.isVisible().catch(() => false), false, 'no More details on desktop');
        assert.equal(await visible('Timeline'), true);
        assert.equal(await visible(/Its length is recorded/), true);
        // One next step, said in a sentence; No show and Cancel wait under More, as on phones.
        await panel.getByRole('button', { name: /Finish session/ }).waitFor();
        // An open-ended walk-in that started 37 minutes ago is still going, not over.
        await page.locator('.studio-bdp-next', { hasText: 'walk-in is still going' }).waitFor();
        assert.equal(await panel.getByRole('button', { name: /No-show/ }).count(), 0);
        await page.getByRole('button', { name: 'More actions' }).click();
        const menu = page.getByRole('menu', { name: 'More actions' });
        await menu.getByRole('menuitem', { name: 'No-show' }).waitFor();
        await menu.getByRole('menuitem', { name: 'Cancel booking' }).waitFor();
        await page.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });
      }
      if (phone) await more.click();
      assert.equal(await panel.getByText('SMS reminder').count(), 0, 'no SMS reminder');
      assert.equal(await panel.getByRole('switch').count(), 0, 'no switches in booking details');
      await panel.getByText('Email marketing').waitFor();
      assert.equal(await panel.getByText('On', { exact: true }).first().isVisible(), true, 'email marketing On or Off');
      assert.deepEqual(errors, []);
      console.log(`PASS booking details ${phone ? 'phone' : 'desktop'}`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
