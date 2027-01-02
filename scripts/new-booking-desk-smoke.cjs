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

      // Adding a new client says so, with Search existing clients beside it (no arrow link),
      // and there's no SMS tickbox: reminders are on by default.
      await page.getByText('New client', { exact: true }).waitFor();
      assert.equal(await page.getByRole('checkbox', { name: /SMS reminder/ }).count(), 0, 'No SMS tickbox');
      assert.equal(await page.getByText(/permission to send one SMS/).count(), 0, 'No SMS permission line');
      await page.getByRole('button', { name: 'Search existing clients', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Search existing clients' }).fill('Mia Carter');
      await page.getByRole('button', { name: 'Add “Mia Carter” as a new client' }).click();
      assert.equal(await page.locator('#new-appointment-email').inputValue(), '', 'Searching again starts the new client afresh');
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

      // As before 25 December: the computer sidebar has no New booking, Walk-in now or search
      // box (New booking is a free time on the schedule). On a phone the top bar has + New and
      // no search, and More has Needs action and the menu, with no desk buttons.
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      if (width >= 800) {
        const sidebar = page.locator('.studio-dashboard-sidebar');
        await sidebar.getByRole('link', { name: 'Schedule' }).first().waitFor();
        assert.equal(await sidebar.getByRole('button', { name: /^(New booking|Walk-in now|Search)/ }).count(), 0, 'sidebar has no desk buttons or search box');
      } else {
        const header = page.locator('.studio-mobile-header');
        await header.getByRole('button', { name: 'New booking', exact: true }).waitFor();
        assert.equal(await header.getByRole('button', { name: /Search/ }).count(), 0, 'no search in the phone top bar');
        await page.getByRole('button', { name: /More/ }).last().click();
        const more = page.getByRole('dialog', { name: 'More', exact: true });
        await more.getByRole('link', { name: 'Artists' }).first().waitFor();
        assert.equal(await more.getByRole('button', { name: /^(New booking|Walk-in now)$/ }).count(), 0, 'no desk buttons in More');
      }
      assert.equal(await page.getByRole('button', { name: 'Walk-in now' }).count(), 0, 'no Walk-in now anywhere');
      assert.deepEqual(errors, []);
      console.log(`PASS new booking at the desk ${width}px`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
