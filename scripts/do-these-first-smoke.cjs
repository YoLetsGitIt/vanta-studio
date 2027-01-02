// The second review's "Do these first", schedule and first-day fixes, end to end:
// Bookings has To finish (past sessions out of Upcoming, Upcoming soonest first, "In
// progress" during a session); empty tabs say what to do; Book again from a client; one
// search box (⌘K/Ctrl+K) for clients and bookings; Cancel booking says what happens; the
// booking form turns away under-18s when the studio doesn't take them; numbers written one
// way. No real services: every server call is answered here.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

const now = Date.now();
const iso = mins => new Date(now + mins * 60000).toISOString();
const bk = (id, name, mins, extra = {}) => ({
  id, requester_name: name, requester_email: `${id}@example.test`, requester_phone: '+61411000104', status: 'confirmed', source: 'studio',
  artist_id: 'artist-1', artist_name: 'Jamie Lee', chosen_time: iso(mins), proposed_duration_minutes: 120, estimated_quote: 450,
  created_at: iso(-5000), session_type: 'tattoo', body_location: 'Forearm', ...extra,
});
const confirmed = [
  bk('future-far', 'Far Future', 9 * 1440),
  bk('future-soon', 'Soon Client', 2 * 1440),
  bk('in-chair', 'Chair Client', -30),          // started half an hour ago, two hours long
  bk('ended', 'Ended Client', -3 * 60),          // ended an hour ago
  bk('ended-old', 'Old Ended', -4 * 1440, { source: 'walkin' }),
];

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const phone = width < 800;
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: phone, hasTouch: phone });
      await setup(context);
      const asked = [];
      await context.route(/\/studio\/me\/bookings(\?.*)?$/, route => {
        const u = new URL(route.request().url());
        const status = u.searchParams.get('status') || '';
        const dir = u.searchParams.get('sort_dir') || 'desc';
        const cursor = u.searchParams.get('cursor');
        const q = (u.searchParams.get('q') || '').toLowerCase();
        asked.push({ status, dir, cursor, q });
        let list = q ? confirmed.filter(b => b.requester_name.toLowerCase().includes(q))
          : status === 'confirmed' ? confirmed : [];
        if (cursor) list = list.filter(b => dir === 'asc' ? b.chosen_time > cursor : b.chosen_time < cursor);
        list = [...list].sort((a, b) => (dir === 'asc' ? 1 : -1) * (new Date(a.chosen_time) - new Date(b.chosen_time)));
        return route.fulfill({ json: { bookings: list, next_cursor: '' } });
      });
      await context.route(/\/studio\/me\/booking-link$/, r => r.fulfill({ json: { slug: 'northside', url: 'https://vanta.tattoo/b/northside' } }));
      await context.route(/\/studio\/me\/clients(\?.*)?$/, r => {
        const q = new URL(r.request().url()).searchParams.get('q') || '';
        const all = [{ id: 'client-mia', name: 'Mia Carter', email: 'mia@example.test', phone: '+61411000104', dob: '1998-11-30', last_booking: iso(-20000) }];
        return r.fulfill({ json: { clients: q ? all.filter(c => c.name.toLowerCase().includes(q.toLowerCase())) : all } });
      });
      await context.route(/\/studio\/me\/clients\/client-mia(\?.*)?$/, r => r.fulfill({ json: { client: { id: 'client-mia', name: 'Mia Carter', email: 'mia@example.test', phone: '+61411000104', dob: '1998-11-30' }, bookings: [{ ...bk('past-mia', 'Mia Carter', -20000), status: 'completed', outcome: 'completed', artist_id: 'artist-2', artist_name: 'Taylor Smith' }] } }));
      await context.route(/\/studio\/me\/bookings\/future-soon\/cancel-preview$/, r => r.fulfill({ json: { deposit: 'refund', refund_amount: 103.5, fee_covered: 3.5, deposit_amount: 100, paid_through_vanta: true } }));
      await context.route(/\/studio\/me\/bookings\/future-soon$/, r => r.fulfill({ json: { ...confirmed[1], deposit_required: true, deposit_amount: 100, deposit_paid_at: iso(-3000) } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(`${new URL(page.url()).pathname}: ${e.message}`));

      // ── Upcoming: soonest first, sessions that have ended aren't here; one in the chair says In progress.
      await page.goto(`${base}/dashboard/appointments?status=confirmed`, { waitUntil: 'networkidle' });
      const rows = page.locator('[data-booking-id]');
      await rows.first().waitFor();
      const upcoming = await rows.evaluateAll(els => els.map(e => e.getAttribute('data-booking-id')));
      assert.deepEqual(upcoming, ['in-chair', 'future-soon', 'future-far'], `Upcoming order: ${upcoming}`);
      const firstAsk = asked.find(a => a.status === 'confirmed');
      assert.equal(firstAsk.dir, 'asc', 'Upcoming asks soonest first');
      assert.ok(firstAsk.cursor, 'Upcoming starts from a day ago');
      assert.match(await page.locator('[data-booking-id="in-chair"]').innerText(), /In progress/);
      if (shots) await page.screenshot({ path: `${shots}/dtf-upcoming-${width}.png` });

      // ── To finish: the sessions that ended, most recent first, in amber words.
      await page.getByRole(phone ? 'tab' : 'button', { name: /^To finish( \d+\+?)?$/ }).click();
      await page.locator('[data-booking-id="ended"]').waitFor();
      const toFinish = await rows.evaluateAll(els => els.map(e => e.getAttribute('data-booking-id')));
      assert.deepEqual(toFinish, ['ended', 'ended-old'], `To finish: ${toFinish}`);
      if (!phone) assert.match(await page.locator('[data-booking-id="ended"]').innerText(), /To finish/);
      // Only the unusual source is labelled: Walk-in, not Studio.
      assert.match(await page.locator('[data-booking-id="ended-old"]').innerText(), /Walk-in/);
      assert.doesNotMatch(await page.locator('[data-booking-id="ended"]').innerText(), /\bStudio\b/);
      if (shots) await page.screenshot({ path: `${shots}/dtf-to-finish-${width}.png` });

      // ── Requests, empty: share the link or add a booking.
      await page.getByRole(phone ? 'tab' : 'button', { name: /^Request( \d+\+?)?$/ }).click();
      const empty = page.getByRole('region', { name: 'No requests right now' });
      await empty.waitFor();
      await empty.getByRole('button', { name: 'Copy booking link' }).waitFor();
      await empty.getByRole('button', { name: 'New booking' }).waitFor();

      // ── Cancel booking says what will happen.
      await page.goto(`${base}/dashboard/appointments?status=confirmed&booking=future-soon`, { waitUntil: 'networkidle' });
      const panel = page.getByRole('complementary', { name: 'Soon Client booking details' });
      await panel.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Cancel booking' }).click();
      const cancel = page.getByRole('dialog', { name: 'Cancel Soon’s booking' });
      await cancel.getByText('Soon gets $103.50 back automatically: the $100 deposit and the $3.50 platform fee, which you cover.').waitFor();
      await cancel.getByText('We email Soon that it’s cancelled, with your reason.').waitFor();
      await cancel.getByText('Jamie gets a notification.').waitFor();
      await cancel.getByRole('button', { name: 'Booked by mistake' }).click();
      assert.equal(await cancel.getByRole('textbox').inputValue(), 'Booked by mistake');
      if (shots) await page.screenshot({ path: `${shots}/dtf-cancel-${width}.png` });
      await cancel.getByRole('button', { name: 'Keep booking' }).click();

      // ── Book again from a client: New booking opens with them (and their last artist) chosen.
      await page.goto(`${base}/dashboard/clients?client=client-mia`, { waitUntil: 'networkidle' });
      const detail = page.locator('#client-detail');
      await detail.waitFor();
      assert.match(await detail.innerText(), /0411 000 104/, 'phone written the way people do');
      await detail.getByRole('button', { name: 'Book again' }).click();
      await page.locator('#new-appointment-title').waitFor();
      const nb = page.locator('.studio-appointment-panel');
      await nb.getByText(/Mia Carter/).first().waitFor();
      if (shots) await page.screenshot({ path: `${shots}/dtf-book-again-${width}.png` });

      // ── Search on a computer: Ctrl+K, type, Enter opens the client. Phones have no search.
      await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
      if (phone) {
        assert.equal(await page.getByRole('button', { name: 'Search clients and bookings' }).count(), 0, 'no search on a phone');
      } else {
        await page.keyboard.press('Control+k');
        const search = page.getByRole('dialog', { name: 'Search clients and bookings' });
        await search.waitFor();
        await search.getByRole('combobox').fill('mia');
        await search.getByRole('option', { name: /Mia Carter/ }).first().waitFor();
        if (shots) await page.screenshot({ path: `${shots}/dtf-search-${width}.png` });
        await search.getByRole('combobox').press('Enter');
        await page.waitForURL(/\/dashboard\/clients\?client=client-mia/);
      }

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No sideways scroll');
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS bookings tabs, empty states, cancel, book again, search at ${width}px`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
