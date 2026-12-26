// The calendar tells the whole truth (no-shows say No-show; days with nothing have no "0";
// a booking with room keeps its time even on a busy day; the Day filter reads "Working
// today"), under-18 clients are turned away on the booking link and consent form when the
// studio doesn't take them, Reports writes whole dollars and has a first-day state, Help
// has a way to reach Vanta, and the under-18 switch says what off means.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

const day = (offset, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d.toISOString(); };
const monday = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const inWeek = (dow, h) => { const d = new Date(monday); d.setDate(d.getDate() + dow); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const entry = (id, name, at, extra = {}) => ({ bookingId: id, artistId: 'artist-1', artistName: 'Jamie Lee', clientName: name, chosenTime: at, durationMins: 120, source: 'studio', status: 'confirmed', ...extra });

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    // ── Week view (computer).
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await setup(context);
      const entries = [
        entry('noshow', 'Ethan Clark', inWeek(1, 10), { status: 'completed', outcome: 'no_show' }),
        entry('done', 'Oliver Brown', inWeek(1, 13), { status: 'completed', outcome: 'completed' }),
        // Wednesday: one alone in the morning, two at once in the afternoon (plus a third).
        entry('alone', 'Mia Carter', inWeek(2, 10)),
        entry('a', 'Liam OBrien', inWeek(2, 14)),
        entry('b', 'Zoe King', inWeek(2, 14), { artistId: 'artist-2', artistName: 'Riley Chen' }),
        entry('c', 'Emma Wilson', inWeek(2, 14), { artistId: 'artist-3', artistName: 'Taylor Smith' }),
      ];
      await context.route(/\/studio\/me\/schedule(\?.*)?$/, r => r.fulfill({ json: { entries } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/schedule?view=week`, { waitUntil: 'networkidle' });
      const noshow = page.locator('[data-booking-id="noshow"]');
      await noshow.waitFor();
      assert.match(await noshow.getAttribute('aria-label'), /No-show/, 'a no-show says No-show');
      assert.doesNotMatch(await noshow.getAttribute('aria-label'), /Done/);
      assert.match(await page.locator('[data-booking-id="done"]').getAttribute('aria-label'), /Done/);
      // No "0" on days with nothing booked.
      const counts = await page.locator('[class*="dayCount"]').allInnerTexts();
      assert.ok(counts.every(c => c.trim() !== '0'), `day counts: ${counts}`);
      // The booking with room keeps its time on a busy day.
      const alone = page.locator('[data-booking-id="alone"]');
      const time = alone.locator('[class*="time"]').first();
      assert.equal(await time.isVisible(), true, 'a booking with room keeps its time');
      if (shots) await page.screenshot({ path: `${shots}/truth-week.png` });
      // Day view: the filter reads "Working today".
      await page.goto(`${base}/dashboard/schedule?view=day`, { waitUntil: 'networkidle' });
      const filter = page.getByLabel('Artists shown');
      if (await filter.count()) assert.doesNotMatch(await filter.innerText(), /Working today only/);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS calendar: no-show, no 0, readable blocks, Working today');
    }

    // ── Booking link and consent form turn away under-18s when the studio doesn't take them.
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await context.route('**/*', async route => {
        const req = route.request(); const url = new URL(req.url());
        if (url.origin === new URL(base).origin) return route.continue();
        if (req.resourceType() === 'script') return route.fulfill({ contentType: 'application/javascript', body: '' });
        if (url.pathname === '/auth/v1/user') return route.fulfill({ status: 401, json: {} });
        if (/\/studios\/[^/]+\/public$/.test(url.pathname)) return route.fulfill({ json: { id: 'studio-1', name: 'Northside Tattoo', artists: [{ artistId: 'artist-1', name: 'Jamie Lee' }], accepts_minors: false } });
        if (/\/consent-templates/.test(url.pathname)) return route.fulfill({ json: { templates: [{ id: 'tpl', name: 'Tattoo consent', fields: [], requires_signature: true, requires_minor_guardian: false }] } });
        return route.fulfill({ json: { fields: {}, hours: [], templates: [] } });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      const fillDob = async years => {
        const d = new Date(); d.setFullYear(d.getFullYear() - years);
        await page.getByLabel('Day of birth').selectOption(String(d.getDate()));
        await page.getByLabel('Month of birth').selectOption({ index: d.getMonth() + 1 });
        await page.getByLabel('Year of birth').selectOption(String(d.getFullYear()));
      };
      for (const path of ['/studio-booking?s=studio-1', '/consent?s=studio-1']) {
        await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
        const guest = page.getByRole('button', { name: 'Continue as guest' });
        if (await guest.count()) await guest.click();
        await page.getByLabel('Day of birth').waitFor();
        await fillDob(16);
        const alert = page.getByRole('alert').filter({ hasText: /under 18/ }).first();
        await alert.waitFor();
        assert.match(await alert.innerText(), /Northside Tattoo/);
        if (shots) await page.screenshot({ path: `${shots}/truth-minor-${path.includes('consent') ? 'consent' : 'booking'}-${width}.png` });
        await fillDob(30);
        await page.waitForTimeout(200);
        assert.equal(await page.getByRole('alert').filter({ hasText: /under 18/ }).count(), 0, 'adults aren’t turned away');
      }
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS under-18 turned away on the booking link and consent form at ${width}px`);
    }

    // ── Reports: whole dollars; a studio with no bookings yet sees what Reports will show.
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await setup(context);
      let bookingsEver = true;
      await context.route(/\/studio\/me\/revenue\?/, r => {
        const total = bookingsEver ? 38 : 0;
        return r.fulfill({ json: { appointments: { total, completed: total ? 28 : 0, confirmed: 7, pending: 2, cancelled: 1, no_shows: 1, avg_value: total ? 442.86 : 0, revenue: total ? 12400 : 0, by_source: total ? [{ source: 'studio', count: 28 }] : [] }, customers: { new_clients: 0, returning_clients: 0, top_clients: [] }, summary: {}, weekly: [], daily: [], by_artist: [] } });
      });
      const page = await context.newPage();
      await page.goto(`${base}/dashboard/reports`, { waitUntil: 'networkidle' });
      await page.getByText('$12,400', { exact: true }).waitFor();
      await page.getByText('$443', { exact: true }).waitFor();
      assert.equal(await page.getByText('$12,400.00').count(), 0);
      await page.getByRole('heading', { name: 'Where bookings came from' }).waitFor();
      bookingsEver = false;
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('region', { name: 'Reports fill in as you take bookings' }).waitFor();
      if (shots) await page.screenshot({ path: `${shots}/truth-reports-empty.png` });

      // Help: a way to reach Vanta, and "finish the session".
      await page.goto(`${base}/dashboard/help`, { waitUntil: 'networkidle' });
      const email = page.getByRole('link', { name: 'Email us' });
      assert.match(await email.getAttribute('href'), /^mailto:support@vanta\.tattoo/);
      assert.equal(await page.getByText(/mark it complete/i).count(), 0);

      // Settings: the under-18 switch says what each side means.
      await page.goto(`${base}/dashboard/settings?tab=consent`, { waitUntil: 'networkidle' });
      const minors = page.getByRole('switch', { name: 'Accept clients under 18' });
      await minors.waitFor({ timeout: 15000 });
      if (await minors.getAttribute('aria-checked') === 'true') {
        await page.getByText(/On: under-18 clients .* can book/).waitFor();
        await minors.click();
      }
      await page.getByText(/Off: clients under 18 can’t book or sign/).waitFor();
      await context.close();
      console.log('PASS Reports whole dollars and first day, Help email, under-18 switch wording');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
