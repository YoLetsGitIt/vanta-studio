// Reports: one page (Overview, Money, Payouts, Performance) in place of Analytics and
// Financial. Plain periods (This week … This year, Custom); every number says how it moved
// since the period before; tiles share one colour; Money waits behind the lock; no
// "coming soon" line. Artists shows each artist's week, whether they take bookings and,
// once Reports is unlocked, what they're owed.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3019';
const shots = process.env.STUDIO_QA_OUTPUT;

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const now = new Date();
const monthStart = iso(new Date(now.getFullYear(), now.getMonth(), 1));
const stats = (big) => ({
  appointments: { total: big ? 40 : 32, completed: big ? 30 : 30, confirmed: 7, pending: 2, cancelled: big ? 1 : 2, no_shows: big ? 2 : 1, avg_value: 440, revenue: big ? 12400 : 10000, by_source: [] },
  customers: { new_clients: 18, returning_clients: big ? 10 : 8, top_clients: [] },
  summary: { gross_sales: big ? 12400 : 10000, deposits_collected: 900, completed_sessions: 30 },
  daily: [], weekly: [], by_artist: [],
});

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      // setup() unlocks money for the session; this run starts locked.
      await context.addInitScript(() => { if (!sessionStorage.getItem('reports-test')) { sessionStorage.setItem('reports-test', '1'); sessionStorage.removeItem('financial_unlocked'); } });
      const asked = [];
      await context.route(/\/studio\/me\/revenue\?/, r => {
        const u = new URL(r.request().url());
        asked.push([u.searchParams.get('start_date'), u.searchParams.get('end_date')]);
        return r.fulfill({ json: stats(u.searchParams.get('start_date') === monthStart) });
      });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/reports`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Reports', level: 1 }).waitFor();

      // One nav entry.
      if (width > 800) {
        const nav = page.getByRole('navigation', { name: 'Studio navigation' });
        await nav.getByRole('link', { name: /Reports/ }).waitFor();
        assert.equal(await nav.getByRole('link', { name: /^Analytics|^Financial/ }).count(), 0);
      }

      // Plain periods; This month to start, compared with the same days last month.
      const periods = page.getByRole('group', { name: 'Period' });
      assert.deepEqual(await periods.getByRole('button').allInnerTexts(), ['This week', 'Last week', 'This month', 'Last month', 'This year', 'Custom']);
      assert.equal(await periods.getByRole('button', { name: 'This month' }).getAttribute('aria-pressed'), 'true');
      assert.ok(asked.some(([s]) => s === monthStart), 'this month asked for');
      await page.getByText('↑ 25% vs last month').first().waitFor(); // bookings 40 vs 32
      await page.getByText('Same as last month').first().waitFor();
      // No-shows up is bad news: red; cancellations down is good: green.
      const tone = name => page.evaluate(v => { const el = document.body.appendChild(document.createElement('span')); el.style.color = `var(${v})`; const c = getComputedStyle(el).color; el.remove(); return c; }, name);
      const kpis = page.locator('.studio-analytics-kpis').first();
      assert.equal(await kpis.getByText('↑ 100% vs last month').evaluate(e => getComputedStyle(e).color), await tone('--color-danger'), 'more no-shows is red');
      assert.equal(await kpis.getByText('↓ 50% vs last month').evaluate(e => getComputedStyle(e).color), await tone('--color-success'), 'fewer cancellations is green');

      // One tile colour: no tinted tiles.
      const tileBgs = await page.locator('.studio-analytics-kpis > div').evaluateAll(els => [...new Set(els.map(e => getComputedStyle(e).backgroundColor))]);
      assert.equal(tileBgs.length, 1, `${width}: one tile colour (${tileBgs.join(', ')})`);

      // Custom shows dates; others don't.
      assert.equal(await page.getByLabel('Start date').count(), 0);
      await periods.getByRole('button', { name: 'Custom' }).click();
      await page.getByLabel('Start date').waitFor();
      await periods.getByRole('button', { name: 'This month' }).click();
      if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/reports-overview-${width}.png` }); }

      // Money waits behind the lock; then no "coming soon" line.
      await page.getByRole('button', { name: 'Money', exact: true }).click();
      await page.getByLabel(/password/i).first().waitFor();
      await page.evaluate(() => sessionStorage.setItem('financial_unlocked', '1'));
      await page.goto(`${base}/dashboard/reports?tab=money`, { waitUntil: 'networkidle' });
      await page.getByText('↑ 24% vs last month').first().waitFor(); // gross 12,400 vs 10,000
      assert.equal(await page.getByText(/will appear here once they’re available/).count(), 0);

      // The old addresses open Reports.
      await page.goto(`${base}/dashboard/financial?tab=payouts`, { waitUntil: 'networkidle' });
      assert.equal(await page.getByRole('button', { name: /^Payouts/ }).first().getAttribute('aria-pressed'), 'true');
      await page.goto(`${base}/dashboard/analytics`, { waitUntil: 'networkidle' });
      assert.equal(await page.getByRole('button', { name: 'Overview', exact: true }).getAttribute('aria-pressed'), 'true');

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scroll');
      assert.deepEqual(errors, []);
      console.log(`PASS reports ${width}px`);
      await context.close();
    }

    // Artists: the week, taking bookings, and what they're owed (unlocked).
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await setup(context);
    const d = new Date(); const day = iso(d);
    await context.route(/\/studio\/me\/schedule\?/, r => r.fulfill({ json: { entries: [
      { bookingId: 'x1', artistId: 'artist-0', status: 'confirmed', chosenTime: `${day}T10:00:00`, durationMins: 120 },
      { bookingId: 'x2', artistId: 'artist-0', status: 'completed', chosenTime: `${day}T14:00:00`, durationMins: 90 },
      { bookingId: 'x3', artistId: 'artist-0', status: 'cancelled', chosenTime: `${day}T16:00:00`, durationMins: 60 },
    ] } }));
    await context.route(/\/studio\/me\/payouts$/, r => r.fulfill({ json: { payouts: [{ artist_id: 'artist-0', outstanding: 900 }] } }));
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}/dashboard/artists`, { waitUntil: 'networkidle' });
    const sam = page.getByLabel("Sam Anderson's week");
    await sam.getByText('2 sessions · 3 h 30 min').waitFor();
    await sam.getByText('Taking bookings').waitFor();
    await sam.getByText('$900 owed').waitFor();
    await page.getByLabel("Jamie Lee's week").getByText('Nothing booked').waitFor();
    if (shots) await page.screenshot({ path: `${shots}/artists-week.png` });
    assert.deepEqual(errors, []);
    console.log('PASS artists week');
    await context.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
