// New booking at the front desk: one client box (type a name, then "Add … as a new
// client"), no Tattoo/Piercing question when every artist tattoos, the artist's free
// times as buttons, and "Send deposit link" for the deposit. All server calls faked.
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
      const tomorrow = new Date(Date.now() + 86400e3);
      const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
      await context.route(/\/studio\/me\/artists(\?|$)/, r => r.fulfill({ json: { artists: [
        { artistId: 'artist-1', name: 'Sam Anderson', serviceType: 'tattoo' }, { artistId: 'artist-2', name: 'Jamie Lee', serviceType: 'tattoo' }] } }));
      await context.route(/\/artists\/artist-1\/work-schedule/, r => r.fulfill({ json: { schedule: [0, 1, 2, 3, 4, 5, 6].map(d => ({ day_of_week: d, start_time: '10:00:00', end_time: '16:00:00', studio_id: null })), overrides: [] } }));
      await context.route(/\/studio\/me\/artists\/artist-1\/busy/, r => r.fulfill({ json: { busy: [{ start: new Date(`${day}T12:00:00`).toISOString(), end: new Date(`${day}T14:00:00`).toISOString(), here: true, kind: 'booking' }] } }));
      await context.route(/\/stripe\/status/, r => r.fulfill({ json: { connected: true, charges_enabled: true, card_enabled: true } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      await page.evaluate(d => window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { date: d, time: '09:00' } })), day);
      await page.locator('#new-appointment-title').waitFor();

      // One box: typing offers the matches and "Add … as a new client", which fills the name in.
      assert.equal(await page.getByRole('button', { name: 'New client', exact: true }).count(), 0, 'No client tabs');
      await page.getByRole('searchbox', { name: 'Search existing clients' }).fill('Mia Carter');
      await page.getByRole('button', { name: 'Add “Mia Carter” as a new client' }).click();
      assert.equal(await page.locator('#new-appointment-first-name').inputValue(), 'Mia');
      assert.equal(await page.locator('#new-appointment-last-name').inputValue(), 'Carter');
      await page.locator('#new-appointment-email').fill('mia@example.test');

      // Every artist tattoos: no Tattoo / Piercing question.
      const openStep = async name => { const b = page.getByRole('button', { name: `Open ${name}` }); if (await b.count() && await b.getAttribute('aria-expanded') === 'false') await b.click(); };
      await openStep('Session');
      assert.equal(await page.getByRole('radio', { name: 'Piercing', exact: true }).count(), 0, 'No service question');
      await page.locator('#new-appointment-artist').selectOption('artist-1');

      // Free times as buttons: 10–4 with a booking 12–2, for an hour.
      await openStep('Schedule');
      await page.locator('#new-appointment-date').fill(day);
      await page.locator('#new-appointment-duration').selectOption('60');
      const free = page.getByRole('group', { name: /Free for 1 h\b/ });
      await free.waitFor();
      const times = await free.getByRole('button').allInnerTexts();
      assert.ok(times.some(t => /10(:00)?\s?am/i.test(t)) && !times.some(t => /12(:00)?\s?pm/i.test(t)), `free times: ${times}`);
      await free.getByRole('button', { name: /2(:00)?\s?pm/i }).first().click();
      assert.equal(await free.getByRole('button', { name: /2(:00)?\s?pm/i }).first().getAttribute('aria-pressed'), 'true');

      // The deposit says what happens.
      await openStep('Payment');
      await page.getByRole('radio', { name: 'Send deposit link' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No sideways scroll');

      // The computer sidebar is the calendar and Needs action, as before 25 December: no New
      // booking, Walk-in now or Search there (New booking is a free time on the schedule).
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      if (width >= 800) {
        const sidebar = page.locator('.studio-dashboard-sidebar');
        await sidebar.getByRole('link', { name: 'Schedule' }).first().waitFor();
        assert.equal(await sidebar.getByRole('button', { name: /^(New booking|Walk-in now|Search)/ }).count(), 0, 'sidebar has no desk buttons or search box');
        assert.deepEqual(errors, []);
        console.log(`PASS new booking at the desk ${width}px`);
        await context.close();
        continue;
      }

      // Walk-in now: on a phone, from the More sheet, started in one step, then a QR for the
      // client to sign the consent form on their phone. The client is found in the client
      // list, or added new.
      let walkInBody = null;
      await context.route(/\/studio\/me\/bookings\/walkin-now$/, r => { walkInBody = r.request().postDataJSON(); return r.fulfill({ status: 201, json: { id: 'w1', artist_id: 'artist-2', artist_name: 'Jamie Lee', consent_url: 'https://vanta.tattoo/consent?token=abc' } }); });
      await page.getByRole('button', { name: /More/ }).last().click();
      await page.getByRole('button', { name: 'Walk-in now' }).first().click();
      const dlg = page.getByRole('dialog', { name: 'Walk-in now' });
      // Someone new: typed into the client search, then added with what was typed as their name.
      await dlg.getByLabel('Client', { exact: true }).fill('Zoe Walk');
      await dlg.getByRole('button', { name: '+ Add “Zoe Walk” as a new client' }).click();
      assert.equal(await dlg.getByLabel('Client name').inputValue(), 'Zoe Walk');
      await dlg.getByLabel('Email').fill('zoe@example.test');
      await dlg.getByRole('combobox', { name: 'Phone country code' }).waitFor();
      await dlg.getByRole('button', { name: 'Start walk-in' }).click();
      const done = page.getByRole('dialog', { name: 'Walk-in started' });
      await done.getByText(/Zoe is in with Jamie Lee from now/).waitFor();
      await done.getByRole('img', { name: 'QR code for the consent form' }).waitFor();
      assert.deepEqual({ name: walkInBody.name, email: walkInBody.email, artist: walkInBody.artist_id }, { name: 'Zoe Walk', email: 'zoe@example.test', artist: '' });
      await done.getByRole('button', { name: 'Done' }).click();

      // A regular: found in the client list, and their details come with them.
      await page.getByRole('button', { name: /More/ }).last().click();
      await page.getByRole('button', { name: 'Walk-in now' }).first().click();
      await dlg.getByLabel('Client', { exact: true }).fill('alexandra');
      await dlg.getByRole('button', { name: /^Alexandra Montgomery-Williams/ }).click();
      await dlg.getByText('alexandra.montgomery@example.test · 0412 345 678').waitFor();
      assert.equal(await dlg.getByLabel('Email').count(), 0, 'their email is already on file');
      await dlg.getByRole('button', { name: 'Start walk-in' }).click();
      await done.getByText(/Alexandra is in with Jamie Lee from now/).waitFor();
      assert.deepEqual({ name: walkInBody.name, email: walkInBody.email, phone: walkInBody.phone }, { name: 'Alexandra Montgomery-Williams', email: 'alexandra.montgomery@example.test', phone: '+61412345678' });
      await done.getByRole('button', { name: 'Done' }).click();
      assert.deepEqual(errors, []);
      console.log(`PASS new booking at the desk ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
