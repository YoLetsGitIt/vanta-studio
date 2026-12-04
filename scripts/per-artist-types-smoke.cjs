// Per-artist appointment types: Settings shows each artist's own types (their one list,
// set in the Vanta app, so shown but not edited here, unless the artist works only at
// this studio: then the studio adds and edits them too) and the shared ones (with a switch
// for whether that artist offers each), and New appointment only offers the chosen
// artist's types. A pretend backend follows the server's rules; nothing real is called.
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
      const picker = page.getByRole('radiogroup', { name: 'Whose appointment types' });
      await picker.waitFor();
      // Starts on the first artist (alphabetical): Jamie's own, then the shared one.
      assert.equal(await picker.getByRole('radio', { name: /Jamie Lee/, checked: true }).count(), 1, `${width}: starts on Jamie`);
      assert.ok(await page.getByText('Small tattoo', { exact: true }).isVisible(), `${width}: Jamie's own type shows`);
      assert.equal(await page.getByText('Full day', { exact: true }).count(), 0, `${width}: Sam's type isn't under Jamie`);

      // Jamie's own come from the Vanta app: shown, with no way to add or change them here.
      assert.ok(await page.getByText('Jamie sets these in the Vanta app').isVisible(), `${width}: says where they're set`);
      assert.equal(await page.getByRole('button', { name: /Add type/ }).count(), 0, `${width}: no adding for Jamie`);
      assert.equal(await page.getByRole('button', { name: /Small tattoo/ }).count(), 0, `${width}: Jamie's type isn't editable`);
      await page.getByText('Small tattoo', { exact: true }).click();
      assert.equal(await page.getByRole('dialog').count(), 0, `${width}: tapping it opens nothing`);

      // Jamie doesn't do consultations.
      await page.getByRole('switch', { name: 'Jamie offers Consultation' }).click();
      await page.waitForTimeout(200);
      assert.ok(fake.types[0].not_offered_by.includes('artist-1'), `${width}: consultation turned off for Jamie`);
      await picker.getByRole('radio', { name: /^Shared/ }).click();
      assert.ok(await page.getByText('Not offered by Jamie').isVisible(), `${width}: Shared says who doesn't offer it`);

      // The old "Artists can edit their own types" switch is gone, and nothing was written but the switch.
      assert.equal(await page.getByRole('switch', { name: 'Artists can edit their own types' }).count(), 0, `${width}: no edit switch`);
      assert.deepEqual(fake.writes.map(w => w.method), ['PUT'], `${width}: only the consultation switch saved`);

      // Sam works only here: the studio edits and adds Sam's types (set price or quoted, no rates).
      const sam = picker.getByRole('radio', { name: /Sam/ });
      await sam.click();
      await page.getByText(/Works only at your studio, so you can set these/).waitFor();
      await page.getByRole('button', { name: /Full day/ }).click();
      let dialog = page.getByRole('dialog');
      await dialog.waitFor();
      assert.equal(await dialog.getByLabel('For').count(), 0, `${width}: no "For" on an artist's type`);
      assert.equal(await dialog.getByRole('radio', { name: /rate/i }).count(), 0, `${width}: no rate pricing on an artist's type`);
      await dialog.getByLabel('Price ($)').fill('1500');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      const patch = fake.writes.at(-1);
      assert.equal(patch.method, 'PATCH', `${width}: saved with PATCH`);
      assert.equal(patch.path.endsWith('/sam-1'), true);
      assert.equal(patch.body.artist_id, 'artist-0', `${width}: stays Sam's`);
      assert.equal(patch.body.price, 1500);
      assert.equal(patch.body.audience, undefined, `${width}: no audience on an artist's type`);
      await page.getByRole('button', { name: /Add a type for Sam/ }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel('Name').fill('Flash piece');
      await dialog.getByLabel('Price ($)').fill('250');
      await dialog.getByRole('button', { name: 'Add type' }).click();
      await dialog.waitFor({ state: 'detached' });
      const post = fake.writes.at(-1);
      assert.equal(post.method, 'POST');
      assert.equal(post.body.artist_id, 'artist-0', `${width}: added for Sam`);
      assert.equal(post.body.price, 250);
      await page.getByRole('button', { name: /Flash piece/ }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}: no sideways scroll`);
      assert.deepEqual(errors, []);
      console.log(`PASS per-artist types settings ${width}px`);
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
    // Settings: shared types by who they're for, and only those that are for the artist.
    await page.goto(`${base}/dashboard/settings`, { waitUntil: 'networkidle' });
    await page.locator('[data-tour-settings-tab="types"]').first().click();
    const who = page.getByRole('radiogroup', { name: 'Whose appointment types' });
    await who.getByRole('radio', { name: /Sam/ }).click();
    assert.equal(await page.getByRole('switch', { name: 'Sam offers Touch-up' }).count(), 1);
    assert.equal(await page.getByRole('switch', { name: 'Sam offers Jewellery change' }).count(), 0, "a piercers' type isn't Sam's to turn off");
    await who.getByRole('radio', { name: /^Shared/ }).click();
    assert.ok(await page.getByRole('list', { name: 'All piercers' }).getByText('Jewellery change').isVisible());
    await page.getByRole('button', { name: 'Add shared type' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('For').selectOption('piercing');
    await dlg.getByLabel('Name').fill('Downsize');
    await dlg.getByRole('button', { name: 'Add type' }).click();
    await dlg.waitFor({ state: 'hidden' });
    const made = fake.writes.find(w => w.body?.name === 'Downsize').body;
    assert.deepEqual([made.artist_id, made.audience], [null, 'piercing']);
    // Removing shows straight away, even when an earlier reload answers late.
    fake.slow.next = true;
    const old = page.getByRole('list', { name: 'All piercers' });
    await who.getByRole('radio', { name: /Jamie/ }).click();
    await page.getByRole('switch', { name: 'Jamie offers Touch-up' }).click(); // starts the slow reload
    await who.getByRole('radio', { name: /^Shared/ }).click();
    await old.getByRole('button', { name: /Jewellery change/ }).click();
    await dlg.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('dialog', { name: 'Remove Jewellery change?' }).getByRole('button', { name: 'Remove' }).click();
    await page.waitForTimeout(400);
    assert.equal(await old.getByText('Jewellery change').count(), 0, 'removed at once');
    await page.waitForTimeout(2000);
    assert.equal(await old.getByText('Jewellery change').count(), 0, "a late reload doesn't bring it back");
    console.log('PASS New appointment offers the chosen artist\'s types');
    await context.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
