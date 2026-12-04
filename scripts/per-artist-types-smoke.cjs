// Appointment types: Settings shows one list, each type once with who offers it. Shared
// types are ticked per artist; same-named types on artists' own lists are one row, and
// only an artist who works only here can be changed (others set theirs in the Vanta app).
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
      // Sam also does a small tattoo, at his own price: one row with Jamie's.
      fake.types.push({ id: 'sam-2', name: 'small tattoo', duration_minutes: 120, color: '#3b82f6', price: 250, price_basis: null, deposit: null, archived: false, artist_id: 'artist-0', artist_owned: true, not_offered_by: [] });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
      await page.locator('[data-tour-settings-tab="types"]').first().click();
      const list = page.getByRole('list', { name: 'Shared' });
      await list.waitFor();
      // Shared first: the studio's own and what more than one artist offers, each once.
      const rowNames = l => l.locator(':scope > li').evaluateAll(lis => lis.map(li => li.querySelector('button span span span').textContent));
      assert.deepEqual(await rowNames(list), ['Consultation', 'Small tattoo'], `${width}: shared group`);
      // Then each artist's own, folded under their name: only Sam has one of his own.
      const samFold = page.getByRole('button', { name: 'Sam Anderson, 1 of their own' });
      assert.equal(await samFold.getAttribute('aria-expanded'), 'false', `${width}: folded`);
      assert.equal(await page.getByRole('button', { name: /^Jamie Lee, / }).count(), 0, `${width}: no fold for Jamie, who has none of his own`);
      await samFold.click();
      const samList = page.getByRole('list', { name: 'Sam Anderson’s own types' });
      assert.deepEqual(await rowNames(samList), ['Full day'], `${width}: Sam's own`);
      assert.equal(await samList.getByRole('img').count(), 0, `${width}: no faces in an artist's own group`);
      const small = list.getByRole('button', { name: /^Small tattoo/ });
      assert.ok(await small.getByRole('img', { name: 'Offered by Jamie Lee, Sam Anderson' }).isVisible(), `${width}: small tattoo shows both`);
      assert.ok(await small.getByText('2 h · from $250').isVisible(), `${width}: lowest price when they differ`);
      assert.equal(await page.getByRole('radiogroup', { name: 'Whose appointment types' }).count(), 0, `${width}: no artist tabs`);
      // Filter to one artist.
      const flat = page.getByRole('list', { name: 'Appointment types' });
      await page.getByLabel('Show types offered by').selectOption('artist-0');
      assert.deepEqual(await rowNames(flat), ['Consultation', 'Small tattoo', 'Full day'], `${width}: Sam's`);
      await page.getByLabel('Show types offered by').selectOption('artist-1');
      assert.deepEqual(await rowNames(flat), ['Consultation', 'Small tattoo'], `${width}: Jamie's`);
      await page.getByLabel('Show types offered by').selectOption('all');
      assert.equal(await page.getByRole('searchbox').count(), 0, `${width}: no search for a short list`);

      // A shared type: untick Jamie.
      await list.getByRole('button', { name: /^Consultation/ }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByText('Same for everyone who offers it.').waitFor();
      await dialog.getByRole('checkbox', { name: 'Jamie Lee' }).uncheck();
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.ok(fake.types[0].not_offered_by.includes('artist-1'), `${width}: consultation off for Jamie`);
      assert.equal(fake.writes.at(-2).body.artist_id, null, `${width}: stays shared`);

      // Each artist's own: Jamie sets his in the app (shown), Sam's the studio sets.
      await small.click();
      dialog = page.getByRole('dialog');
      await dialog.getByText('Each artist has their own price.').waitFor();
      assert.ok(await dialog.getByText('Sets their own in the Vanta app · $300').isVisible(), `${width}: Jamie's shown, not editable`);
      assert.equal(await dialog.getByRole('checkbox', { name: 'Jamie Lee' }).count(), 0);
      assert.equal(await dialog.getByLabel('Sam Anderson’s price').inputValue(), '250');
      await dialog.getByLabel('Sam Anderson’s price').fill('280');
      await dialog.getByLabel('Name').fill('Small tattoo');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      const patch = fake.writes.at(-1);
      assert.deepEqual([patch.method, patch.path.split('/').pop(), patch.body.artist_id, patch.body.price, patch.body.name], ['PATCH', 'sam-2', 'artist-0', 280, 'Small tattoo'], `${width}: Sam's own saved`);
      assert.equal(fake.writes.filter(w => w.path.endsWith('/jamie-1')).length, 0, `${width}: Jamie's untouched`);

      // New, each artist's own: only Sam can be ticked.
      await page.getByRole('button', { name: 'Add type' }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel('Name').fill('Flash piece');
      await dialog.getByRole('radio', { name: 'Each artist’s own' }).click();
      await dialog.getByRole('checkbox', { name: 'Sam Anderson' }).check();
      await dialog.getByLabel('Sam Anderson’s price').fill('200');
      await dialog.getByRole('button', { name: 'Add type' }).click();
      await dialog.waitFor({ state: 'detached' });
      const post = fake.writes.at(-1);
      assert.deepEqual([post.method, post.body.artist_id, post.body.price, post.body.audience], ['POST', 'artist-0', 200, undefined], `${width}: added to Sam's list`);
      await samList.getByRole('button', { name: /^Flash piece/ }).waitFor(); // Sam's group stays open

      // A long list gets a search, which opens the groups to show what matches.
      for (let i = 0; i < 9; i++) fake.types.push({ id: `extra-${i}`, name: `Sam extra ${i}`, duration_minutes: 60, color: '#10b981', price: 100, archived: false, artist_id: 'artist-0', artist_owned: true, not_offered_by: [] });
      await page.reload({ waitUntil: 'networkidle' }); // stays on the types tab
      const search = page.getByRole('searchbox', { name: 'Find a type' });
      await search.fill('full');
      assert.deepEqual(await rowNames(page.getByRole('list', { name: 'Sam Anderson’s own types' })), ['Full day'], `${width}: search opens Sam's group`);
      assert.equal(await page.getByRole('list', { name: 'Shared' }).count(), 0, `${width}: groups with no match hide`);
      await search.fill('zzz');
      await page.getByText('No types match “zzz”.').waitFor();

      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}: no sideways scroll`);
      assert.deepEqual(errors, []);
      console.log(`PASS appointment types list ${width}px`);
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
    const panel = page.getByRole('dialog', { name: 'New Appointment', exact: true });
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
    }
    // Settings: a piercers-only shared type isn't offered by Sam; ticking only piercers saves it for piercers.
    await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
    await page.locator('[data-tour-settings-tab="types"]').first().click();
    const list = page.getByRole('list', { name: 'Shared' });
    await list.waitFor();
    assert.ok(await list.getByRole('button', { name: /^Jewellery change/ }).getByRole('img', { name: 'Offered by Jamie Lee, Taylor Smith' }).isVisible(), 'not for Sam');
    await page.getByRole('button', { name: 'Add type' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Name').fill('Downsize');
    await dlg.getByRole('checkbox', { name: 'Sam Anderson' }).uncheck();
    await dlg.getByRole('button', { name: 'Add type' }).click();
    await dlg.waitFor({ state: 'hidden' });
    const made = fake.writes.find(w => w.body?.name === 'Downsize');
    assert.deepEqual([made.body.artist_id, made.body.audience], [null, 'everyone']);
    assert.ok(fake.writes.some(w => w.method === 'PUT' && w.path.endsWith('/artists/artist-0') && w.body.offered === false), 'Sam unticked');
    // Removing shows straight away, even when an earlier reload answers late.
    fake.slow.next = true;
    await list.getByRole('button', { name: /^Consultation/ }).click();
    await dlg.getByRole('checkbox', { name: 'Taylor Smith' }).uncheck();
    await dlg.getByRole('button', { name: 'Save' }).click(); // its reload is the slow one
    await dlg.waitFor({ state: 'hidden' });
    await list.getByRole('button', { name: /^Jewellery change/ }).click();
    await dlg.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('dialog', { name: 'Remove Jewellery change?' }).getByRole('button', { name: 'Remove' }).click();
    await page.waitForTimeout(400);
    assert.equal(await list.getByText('Jewellery change').count(), 0, 'removed at once');
    await page.waitForTimeout(2000);
    assert.equal(await list.getByText('Jewellery change').count(), 0, "a late reload doesn't bring it back");
    console.log('PASS New appointment offers the chosen artist\'s types');
    await context.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
