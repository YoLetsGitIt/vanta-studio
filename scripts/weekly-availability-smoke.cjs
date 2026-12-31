// Build the studio (out/) and serve it locally before running:
//   python3 -m http.server 3029 --directory out
// Every remote request is intercepted; no real accounts or bookings are used.
const assert = require('node:assert/strict');
// Date of birth is three dropdowns (day, month, year).
const fillDob = async (page, iso) => { const [y, m, d] = iso.split('-'); const g = page.getByRole('group', { name: 'Date of birth' }).first(); await g.getByLabel('Day of birth').selectOption(String(+d)); await g.getByLabel('Month of birth').selectOption(String(+m)); await g.getByLabel('Year of birth').selectOption(y); };
const { chromium } = require(process.env.VANTA_PLAYWRIGHT_PATH || 'playwright');
const studioBase = process.env.VANTA_STUDIO_TEST_URL || 'http://127.0.0.1:3029';
const shots = process.env.VANTA_SCREENSHOT_DIR;
const user = { id: '22222222-2222-4222-8222-222222222222', email: 'client@example.test', role: 'authenticated', aud: 'authenticated', user_metadata: { full_name: 'Local Client', studio_whats_new_seen: '9999-12-31', studio_tour_seen: '2026-01-01T00:00:00Z', studio_artist_guide_seen: '2026-01-01T00:00:00Z' } };
const auth = { access_token: 'local-test-token', refresh_token: 'local-refresh-token', expires_at: 2000000000, expires_in: 3600, token_type: 'bearer', user };
const studio = { id: 'test-studio', name: 'Local Studio', timezone: 'Australia/Melbourne', subscription_status: 'active', artists: [] };
const savedWindows = [
  { day_of_week: 2, start_time: '10:00', end_time: '17:00' },
  { day_of_week: 6, start_time: '09:00', end_time: '12:30' },
];

// Studio opening hours served to the booking form; empty means none set (8am–9pm grid).
let studioHours = [];

async function mockContext(browser, width, availability) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  await context.addInitScript(session => {
    localStorage.setItem('sb-aznxvdnpvbcofaqxgmtu-auth-token', JSON.stringify(session));
    localStorage.setItem('vanta-client-auth', JSON.stringify(session)); // the booking form's own sign-in
    localStorage.setItem(`vanta-studio-tour:${session.user.id}`, 'complete');
  }, auth);
  const writes = [];
  let fields = { body_location: { enabled: false, required: false }, design_details: { enabled: false, required: false }, ...(availability ? { availability_windows: availability } : {}) };
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin === new URL(studioBase).origin) return route.continue();
    if (path.endsWith('/form-config') && req.method() === 'PUT') {
      fields = { ...fields, ...req.postDataJSON().fields };
      writes.push({ path, body: req.postDataJSON() });
      return route.fulfill({ json: { fields } });
    }
    if (req.method() === 'POST' || req.method() === 'PATCH' || req.method() === 'PUT') {
      writes.push({ path, body: req.postDataJSON() });
      return route.fulfill({ json: { id: 'local-booking', status: 'pending' } });
    }
    if (path.endsWith('/public')) return route.fulfill({ json: studio });
    if (path.endsWith('/form-config')) return route.fulfill({ json: { fields } });
    if (path.endsWith('/consent-templates')) return route.fulfill({ json: { templates: [] } });
    if (path.endsWith('/hours')) return route.fulfill({ json: { hours: studioHours } });
    if (path === '/users/me') return route.fulfill({ json: { name: 'Local Client', phone: '0400123456', dob: '1990-01-01' } });
    if (path === '/auth/v1/user') return route.fulfill({ json: user });
    if (path === '/studio/me') return route.fulfill({ json: { status: 'approved', studio_id: studio.id, studio } });
    return route.fulfill({ json: {} });
  });
  return { context, writes };
}

async function openForm(page) {
  await page.goto(`${studioBase}/studio-booking.html?s=test-studio`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: studio.name, exact: true }).waitFor({ timeout: 15000 }).catch(async e => { console.log((await page.locator('body').innerText()).slice(0, 400)); throw e; });
  await page.waitForTimeout(500);
  if (!(await page.getByLabel('Year of birth').first().inputValue())) await fillDob(page, '1990-01-01');
  const tel = page.locator('input[type="tel"]');
  if (!(await tel.inputValue())) await tel.fill('0400123456');
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {}) });
  try {
    // Off (and missing from an older backend's config): no availability section.
    {
      const { context, writes } = await mockContext(browser, 390, null);
      const page = await context.newPage();
      await openForm(page);
      assert.equal(await page.getByText('Your availability', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!", exact: true }).waitFor();
      assert.deepEqual(writes.find(w => w.path.endsWith('/client-booking')).body.availability_windows, []);
      console.log('PASS availability hidden when the studio has not turned it on');
      await context.close();
    }

    // The grid follows the studio's opening hours: Mon–Fri 10–6, Sat 12–4, Sunday closed.
    {
      studioHours = [1, 2, 3, 4, 5].map(d => ({ day_of_week: d, open_time: '10:00', close_time: '18:00', is_closed: false }))
        .concat([{ day_of_week: 6, open_time: '12:00', close_time: '16:00', is_closed: false }, { day_of_week: 0, open_time: '09:00', close_time: '17:00', is_closed: true }]);
      const { context, writes } = await mockContext(browser, 390, { enabled: true, required: true });
      const page = await context.newPage();
      await openForm(page);
      await page.getByText('Your availability', { exact: true }).waitFor();
      const labels = await page.locator('[data-day="Monday"]').locator('xpath=..').locator('span').allInnerTexts();
      assert.equal(labels.filter(Boolean)[0], '10am', 'Grid starts at opening time');
      assert(!labels.includes('8am') && !labels.includes('7pm'), 'No hours outside opening times');
      assert.equal(await page.locator('[data-day="Sunday"]').getAttribute('data-closed'), 'true');
      const drag = async (day, fromSlot, toSlot) => {
        const box = await page.locator(`[data-day="${day}"]`).boundingBox();
        const x = box.x + box.width / 2;
        await page.mouse.move(x, box.y + fromSlot * 15 + 7);
        await page.mouse.down();
        await page.mouse.move(x, box.y + toSlot * 15 + 7, { steps: 6 });
        await page.mouse.up();
      };
      await page.locator('[data-day="Saturday"]').scrollIntoViewIfNeeded();
      await drag('Sunday', 0, 6);       // closed: nothing added
      await drag('Saturday', 0, 15);    // 10am–6pm drag clipped to 12–4
      await page.getByRole('list', { name: 'Your selected times' }).waitFor();
      const picked = await page.getByRole('list', { name: 'Your selected times' }).innerText();
      assert(/Saturday · 12pm – 4pm/.test(picked) && !/Sunday/.test(picked), `Clipped to opening hours: ${picked}`);
      if (shots) await page.locator('[data-day="Monday"]').locator('xpath=../..').screenshot({ path: `${shots}/availability-hours.png` });
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!", exact: true }).waitFor();
      assert.deepEqual(writes.find(w => w.path.endsWith('/client-booking')).body.availability_windows, [{ day_of_week: 6, start_time: '12:00', end_time: '16:00' }]);
      console.log('PASS availability grid follows studio opening hours');
      studioHours = [];
      await context.close();
    }

    for (const width of [390, 1280]) {
      const { context, writes } = await mockContext(browser, width, { enabled: true, required: true });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await openForm(page);
      await page.getByText('Your availability', { exact: true }).waitFor();

      // Required: submit stays disabled with a clear message.
      assert.ok(await page.locator('#booking-blocker').isVisible(), 'Still needed shown instead of sending');
      await page.getByText('Please add at least one time you’re available.').waitFor();
      assert.equal(writes.filter(w => w.path.endsWith('/client-booking')).length, 0);

      // Drag down Tuesday 10:00 → 17:00 and Saturday 9:00 → 12:30 (grid starts 8am, 15px per half hour).
      async function drag(day, fromSlot, toSlot) {
        const box = await page.locator(`[data-day="${day}"]`).boundingBox();
        const x = box.x + box.width / 2;
        await page.mouse.move(x, box.y + fromSlot * 15 + 7);
        await page.mouse.down();
        await page.mouse.move(x, box.y + ((fromSlot + toSlot) / 2) * 15 + 7, { steps: 4 });
        await page.mouse.move(x, box.y + toSlot * 15 + 7, { steps: 4 });
        await page.mouse.up();
      }
      await page.locator('[data-day="Tuesday"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await drag('Tuesday', 4, 17);
      await drag('Saturday', 2, 8);
      await page.getByText('10am – 5pm').waitFor();
      await page.getByText('9am – 12:30pm').waitFor();
      // Tapping a block removes it; dragging it back restores it.
      const sat = await page.locator('[data-day="Saturday"]').boundingBox();
      await page.mouse.click(sat.x + sat.width / 2, sat.y + 5 * 15 + 7);
      assert.equal(await page.getByText('9am – 12:30pm').count(), 0);
      await drag('Saturday', 2, 8);
      // A touching range on the same day merges into one.
      await drag('Tuesday', 18, 19);
      await page.getByText('10am – 6pm').waitFor();
      await page.getByRole('button', { name: 'Remove Tuesday 10am – 6pm', exact: true }).click();
      await drag('Tuesday', 4, 17);

      // The hint explains press-and-drag; the earliest date goes out with the booking.
      await page.getByText(/Drag down a day/).first().waitFor();
      const earliest = new Date(Date.now() + 14 * 864e5).toLocaleDateString('en-CA');
      await page.getByLabel('Earliest date you can come in').fill(earliest);

      // Nothing overflows the card on a phone.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `page overflows by ${overflow}px at ${width}px`);
      if (shots) await page.getByText('Your availability', { exact: true }).locator('..').screenshot({ path: `${shots}/availability-${width}.png` });

      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!", exact: true }).waitFor();
      const sent = writes.find(w => w.path.endsWith('/client-booking')).body.availability_windows;
      assert.deepEqual(sent, savedWindows);
      assert.equal(writes.find(w => w.path.endsWith('/client-booking')).body.earliest_date, earliest);
      assert.equal(errors.length, 0, errors.join('\n'));
      console.log(`PASS required weekly availability submits at ${width}px`);
      await context.close();
    }

    // Settings: the toggle and required checkbox save like the other fields.
    {
      const { context, writes } = await mockContext(browser, 1280, { enabled: false, required: false });
      const page = await context.newPage();
      await page.goto(`${studioBase}/dashboard/settings.html?tab=bookings`, { waitUntil: 'networkidle' });
      const toggle = page.getByRole('switch', { name: 'Weekly availability field', exact: true });
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute('aria-checked'), 'false');
      await toggle.click();
      await page.getByRole('checkbox', { name: 'Weekly availability required', exact: true }).check();
      await page.waitForTimeout(300);
      const last = writes.filter(w => w.path === '/studio/me/form-config').pop().body.fields.availability_windows;
      assert.deepEqual(last, { enabled: true, required: true });
      await page.getByText('Your availability *', { exact: true }).waitFor();
      console.log('PASS settings toggle + required save and show in the preview');
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exit(1); });
