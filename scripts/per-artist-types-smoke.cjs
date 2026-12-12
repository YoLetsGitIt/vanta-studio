// Appointment types: Settings shows the studio's types (one price, ticked per artist),
// then each artist folded with their own types; only an artist who works only here can
// be changed (others set theirs in the Vanta app). A long list gets a search.
// New appointment only offers the chosen artist's types. A pretend backend follows the server's rules; nothing real is called.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';

function fakeTypes(context) {
  let n = 0;
  const types = [
    { id: 'shared-1', name: 'Consultation', duration_minutes: 30, color: '#06b6d4', price: 0, price_basis: null, deposit: null, archived: false, artist_id: null, not_offered_by: [] },
    { id: 'jamie-1', name: 'Small tattoo', duration_minutes: 120, color: '#3b82f6', price: 300, price_basis: null, deposit: 50, archived: false, artist_id: 'artist-1', artist_owned: true, not_offered_by: [] },
    { id: 'sam-1', name: 'Full day', duration_minutes: 480, color: '#8b5cf6', price: 1400, price_basis: null, deposit: 200, archived: false, artist_id: 'artist-0', artist_owned: true, not_offered_by: [] },
  ];
  const writes = [];
  const slow = { next: false }; // the next list answers late, with what it read before
  context.route(/\/studio\/me\/appointment-type/, async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), body = req.postDataJSON?.() ?? null;
    if (method !== 'GET') writes.push({ method, path: url.pathname, body });
    const m = url.pathname.match(/appointment-types(?:\/([^/]+))?(?:\/artists\/([^/]+))?$/);
    if (m?.[2]) {
      const t = types.find(x => x.id === m[1]);
      t.not_offered_by = body.offered ? t.not_offered_by.filter(a => a !== m[2]) : [...t.not_offered_by, m[2]];
      return route.fulfill({ json: { offered: body.offered } });
    }
    if (method === 'PATCH') { const t = types.find(x => x.id === m[1]); Object.assign(t, body); return route.fulfill({ json: t }); }
    if (method === 'POST') { const t = { id: `new-${++n}`, archived: false, not_offered_by: [], ...body }; types.push(t); return route.fulfill({ status: 201, json: t }); }
    if (method === 'DELETE') { types.find(t => t.id === m[1]).archived = true; return route.fulfill({ status: 204 }); }
    // Sam works only at this studio, so the studio sets Sam's types.
    const json = JSON.parse(JSON.stringify({ types, studio_sets_for: ['artist-0'] }));
    if (slow.next) { slow.next = false; await new Promise(r => setTimeout(r, 1500)); }
    return route.fulfill({ json }).catch(() => {});
  });
  return { slow, types, writes };
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    for (const [width, height] of [[1440, 1000], [390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await setup(context);
      const fake = fakeTypes(context);
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
      await page.locator('[data-tour-settings-tab="types"]').first().click();
      const studio = page.getByRole('group', { name: 'All tattooers' });
      await studio.waitFor();
      const chipNames = g => g.locator('[class*="chipName"]').allTextContents();
      // Everything at a glance: the studio's types, then each artist's as chips.
      assert.deepEqual(await chipNames(studio), ['Consultation'], `${width}: studio chips`);
      assert.equal(await page.getByRole('list', { name: 'Piercers' }).count(), 0, `${width}: no piercers, no Piercers section`);
      const jamie = page.getByRole('group', { name: 'Jamie Lee’s types' });
      const sam = page.getByRole('group', { name: 'Sam Anderson’s types' });
      assert.deepEqual(await chipNames(jamie), ['Small tattoo']);
      assert.deepEqual(await chipNames(sam), ['Full day']);
      assert.equal(await jamie.getByRole('button').count(), 0, `${width}: Jamie sets his own (no edit, no add)`);
      assert.ok(await page.getByRole('button', { name: 'Open Jamie Lee’s menu' }).getByText('Set in the Vanta app').isVisible());
      assert.equal(await page.getByRole('searchbox').count(), 0, `${width}: no search for a short list`);

      // Tap a chip to change it; + adds one.
      await sam.getByRole('button', { name: /^Full day/ }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByText('Sam Anderson’s, also in the Vanta app').waitFor();
      assert.equal(await dialog.getByRole('radio', { name: /rate/i }).count(), 0, `${width}: no rates for an artist's own`);
      await dialog.getByLabel('Price ($)').fill('1500');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      let w = fake.writes.at(-1);
      assert.deepEqual([w.method, w.path.split('/').pop(), w.body.artist_id, w.body.price, w.body.audience], ['PATCH', 'sam-1', 'artist-0', 1500, undefined], `${width}: Sam's own saved`);
      await sam.getByRole('button', { name: 'Add a type for Sam Anderson' }).click();
      dialog = page.getByRole('dialog');
      assert.equal(await dialog.getByLabel('For').inputValue(), 'artist-0', `${width}: for Sam`);
      await dialog.getByLabel('Name').fill('Flash piece');
      await dialog.getByLabel('Price ($)').fill('200');
      await dialog.getByRole('button', { name: 'Add type' }).click();
      await dialog.waitFor({ state: 'detached' });
      w = fake.writes.at(-1);
      assert.deepEqual([w.method, w.body.artist_id, w.body.price], ['POST', 'artist-0', 200], `${width}: added for Sam`);
      await sam.getByRole('button', { name: /^Flash piece/ }).waitFor();

      // A studio type: untick Jamie.
      await studio.getByRole('button', { name: /^Consultation/ }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByRole('checkbox', { name: 'Jamie Lee' }).uncheck();
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.ok(fake.types[0].not_offered_by.includes('artist-1'), `${width}: consultation off for Jamie`);
      assert.equal(fake.writes.at(-2).body.artist_id, null, `${width}: stays the studio's`);
      await studio.getByRole('button', { name: 'Add a type for all tattooers' }).click();
      dialog = page.getByRole('dialog');
      assert.deepEqual(await dialog.getByLabel('For').locator('option').allTextContents(), ['All tattooers', 'All piercers', 'Sam Anderson'], `${width}: For: the groups and only artists the studio sets`);
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      // Sam's menu, as clients see it, changed in place.
      await page.getByRole('button', { name: 'Open Sam Anderson’s menu' }).click();
      const menu = page.getByRole('list', { name: 'Sam Anderson’s types' });
      await menu.getByRole('button', { name: 'Change Full day' }).click();
      let form = page.getByRole('form', { name: 'Change Full day' });
      await form.getByLabel('Price ($)').fill('1600');
      await form.getByRole('button', { name: 'Save' }).click();
      await form.waitFor({ state: 'detached' });
      w = fake.writes.at(-1);
      assert.deepEqual([w.method, w.path.split('/').pop(), w.body.price, w.body.artist_id], ['PATCH', 'sam-1', 1600, 'artist-0'], `${width}: changed in place`);
      await page.getByRole('button', { name: '+ Add a type for Sam' }).click();
      form = page.getByRole('form', { name: 'New type' });
      await form.getByLabel('Name').fill('Touch-up');
      await form.getByLabel('Price ($)').fill('90');
      await form.getByRole('button', { name: 'Add' }).click();
      await form.waitFor({ state: 'detached' });
      w = fake.writes.at(-1);
      assert.deepEqual([w.method, w.body.name, w.body.price, w.body.artist_id], ['POST', 'Touch-up', 90, 'artist-0'], `${width}: added in place`);
      await menu.getByRole('button', { name: 'Change Touch-up' }).waitFor();
      await page.getByRole('switch', { name: 'Sam offers Consultation' }).click();
      await page.waitForTimeout(200);
      assert.ok(fake.types[0].not_offered_by.includes('artist-0'), `${width}: consultation off for Sam from his menu`);
      await page.getByRole('button', { name: 'All artists' }).click();
      // Jamie's menu is shown, not changed.
      await page.getByRole('button', { name: 'Open Jamie Lee’s menu' }).click();
      await page.getByText(/Jamie also works at another studio/).waitFor();
      assert.equal(await page.getByRole('list', { name: 'Jamie Lee’s types' }).getByRole('button').count(), 0, `${width}: Jamie's menu read-only`);
      await page.getByRole('button', { name: 'All artists' }).click();

      // A long list gets a search.
      for (let i = 0; i < 9; i++) fake.types.push({ id: `extra-${i}`, name: `Sam extra ${i}`, duration_minutes: 60, color: '#10b981', price: 100, archived: false, artist_id: 'artist-0', artist_owned: true, not_offered_by: [] });
      await page.reload({ waitUntil: 'networkidle' }); // stays on the types tab
      const search = page.getByRole('searchbox', { name: 'Find a type' });
      await search.fill('full');
      assert.deepEqual(await chipNames(page.getByRole('group', { name: 'Sam Anderson’s types' })), ['Full day'], `${width}: search finds Sam's`);
      assert.equal(await page.getByRole('group', { name: 'All tattooers' }).count(), 0, `${width}: rows with no match hide`);
      assert.equal(await page.getByRole('group', { name: 'Jamie Lee’s types' }).count(), 0);
      await search.fill('zzz');
      await page.getByText('No types match “zzz”.').waitFor();

      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}: no sideways scroll`);
      assert.deepEqual(errors, []);
      console.log(`PASS appointment types settings ${width}px`);
      await context.close();
    }

    // New appointment: only the chosen artist's types.
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await setup(context);
    const fake = fakeTypes(context);
    fake.types[0].not_offered_by = ['artist-0']; // Sam doesn't do consultations
    const page = await context.newPage();
    await page.goto(`${base}/dashboard/schedule`, { waitUntil: 'networkidle' });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { bookingType: 'studio' } })));
    const panel = page.getByRole('dialog', { name: 'New booking', exact: true });
    await panel.waitFor();
    const chips = panel.locator('[aria-labelledby="new-appointment-preset"] [role="radio"]');
    const offered = () => chips.evaluateAll(els => els.map(e => e.querySelector('span').textContent));
    assert.deepEqual(await offered(), ['Consultation'], 'no artist: shared only');
    await panel.locator('#new-appointment-artist').selectOption('artist-1', { force: true });
    assert.deepEqual(await offered(), ['Consultation', 'Small tattoo'], 'Jamie: shared and his own');
    await panel.locator('#new-appointment-artist').selectOption('artist-0', { force: true });
    assert.deepEqual(await offered(), ['Full day'], 'Sam: his own, not the consultation he turned off');
    await chips.filter({ hasText: 'Full day' }).evaluate(el => el.click()); // its step is folded
    await panel.locator('#new-appointment-artist').selectOption('artist-1', { force: true });
    assert.equal(await panel.locator('[aria-labelledby="new-appointment-preset"] [aria-checked="true"]').count(), 0, "switching to Jamie unpicks Sam's type");
    // A piercing leaves out tattoo-only types, and a tattoo piercing-only ones.
    fake.types.push({ ...fake.types[1], id: 'tat', name: 'Touch-up', artist_id: null, audience: 'tattoo', not_for: [] }, { ...fake.types[1], id: 'prc', name: 'Jewellery change', artist_id: null, audience: 'piercing', not_for: ['artist-0'] });
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('vanta:open-new-appointment', { detail: { bookingType: 'studio' } })));
    await panel.waitFor();
    await panel.locator('#new-appointment-artist').selectOption('artist-1', { force: true });
    assert.deepEqual(await offered(), ['Consultation', 'Small tattoo', 'Touch-up', 'Jewellery change'], 'Jamie does both');
    await panel.locator('#new-appointment-artist').selectOption('artist-0', { force: true });
    assert.deepEqual(await offered(), ['Full day', 'Touch-up'], 'Sam only tattoos');
    await panel.locator('#new-appointment-artist').selectOption('artist-1', { force: true });
    for (const [kind, gone, kept] of [['Piercing', 'Touch-up', 'Jewellery change'], ['Tattoo', 'Jewellery change', 'Touch-up']]) {
      await panel.getByRole('radio', { name: kind, exact: true, includeHidden: true }).first().evaluate(el => el.click());
      await page.waitForTimeout(100);
      const names = await offered();
      assert.ok(!names.includes(gone) && names.includes(kept), `${kind}: ${names}`);
      // A piercing with no length picked yet starts at 30 minutes.
      if (kind === 'Piercing') assert.equal(await panel.locator('#new-appointment-duration').inputValue(), '30', 'piercing defaults to 30 min');
    }
    // Settings: a piercers-only studio type isn't offered by Sam; unticking one artist turns it off for them.
    await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
    await page.locator('[data-tour-settings-tab="types"]').first().click();
    const list = page.getByRole('group', { name: 'All tattooers' });
    await list.waitFor();
    // A piercers' type shows under Piercers even with no piercers yet.
    const piercing = page.getByRole('group', { name: 'All piercers' });
    // (Consultation was saved for everyone before, so it shows in both "All" rows.)
    assert.deepEqual(await piercing.locator('[class*="chipName"]').allTextContents(), ['Consultation', 'Jewellery change']);
    assert.ok(!(await list.locator('[class*="chipName"]').allTextContents()).includes('Jewellery change'), "not under tattooers");
    await piercing.getByRole('button', { name: /^Jewellery change/ }).click();
    await page.getByRole('dialog').getByText('No piercers at your studio yet. New ones get it.').waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await list.getByRole('button', { name: 'Add a type for all tattooers' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Name').fill('Downsize');
    await dlg.getByRole('checkbox', { name: 'Sam Anderson' }).uncheck();
    await dlg.getByRole('button', { name: 'Add type' }).click();
    await dlg.waitFor({ state: 'hidden' });
    const made = fake.writes.find(w => w.body?.name === 'Downsize');
    assert.deepEqual([made.body.artist_id, made.body.audience], [null, 'tattoo']);
    assert.ok(fake.writes.some(w => w.method === 'PUT' && w.path.endsWith('/artists/artist-0') && w.body.offered === false), 'Sam unticked');
    // Removing shows straight away, even when an earlier reload answers late.
    fake.slow.next = true;
    await piercing.getByRole('button', { name: /^Jewellery change/ }).click();
    await dlg.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('dialog', { name: 'Remove Jewellery change?' }).getByRole('button', { name: 'Remove' }).click();
    await page.waitForTimeout(400);
    assert.equal(await page.locator('[class*="chipName"]', { hasText: 'Jewellery change' }).count(), 0, 'removed at once');
    await page.waitForTimeout(2000);
    assert.equal(await page.locator('[class*="chipName"]', { hasText: 'Jewellery change' }).count(), 0, "a late reload doesn't bring it back");
    console.log('PASS New appointment offers the chosen artist\'s types');
    await context.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
