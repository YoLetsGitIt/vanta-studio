// The theme follows the account: choosing one saves it there, another browser picks it up,
// a choice made offline is saved later, an earlier browser-only choice is kept, one person's
// theme isn't given to the next, and viewing a studio as the founder never changes anything.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3036';
const A = '22222222-2222-4222-8222-222222222222', B = '33333333-3333-4333-8333-333333333333';
let browser;

// account: what the server has. session: what this browser's stored session says.
async function open({ id = A, account = {}, session = account, local, record, viewAs = false, offline = false, delay = 0, tab = false }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await setup(context);
  await context.addInitScript(([id, session, local, record, viewAs]) => {
    if (window !== window.top || sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const seen = { studio_whats_new_seen: '9999-12-31', studio_tour_seen: 'x', studio_artist_guide_seen: 'x' };
    localStorage.setItem('seed-user', JSON.stringify({ id, email: 'studio@example.test', user_metadata: { ...seen, ...session } }));
    if (local) localStorage.setItem('vanta-theme', local);
    if (record) localStorage.setItem('vanta-theme-account', JSON.stringify(record));
    if (viewAs) sessionStorage.setItem('vanta-view-as', 'vview.' + btoa(JSON.stringify({ sub: id, exp: 4102444800, studio: 'Northside' })) + '.x');
  }, [id, session, local, record, viewAs]);
  await context.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('sb-aznxvdnpvbcofaqxgmtu-auth-token', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: 2000000000, user: JSON.parse(localStorage.getItem('seed-user')) }));
  });
  const state = { account: { ...account }, offline, saves: [] };
  await context.route('**/auth/v1/user', async route => {
    if (state.offline) return route.abort();
    if (delay) await new Promise(r => setTimeout(r, delay));
    if (route.request().method() === 'PUT') { const { data } = route.request().postDataJSON(); state.saves.push(data.studio_theme); Object.assign(state.account, data); }
    return route.fulfill({ json: { id, email: 'studio@example.test', user_metadata: state.account } });
  });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const go = async () => {
    await page.goto(`${base}/dashboard/${tab ? 'settings' : 'schedule'}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(delay + 400);
    if (tab) await page.locator('[data-tour-settings-tab="account"]').first().click();
  };
  await go();
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const record_ = () => page.evaluate(() => JSON.parse(localStorage.getItem('vanta-theme-account')));
  const pick = name => page.getByRole('button', { name: new RegExp(`^${name}`, 'i') }).or(page.getByRole('radio', { name: new RegExp(`^${name}`, 'i') })).first().click();
  return { page, theme, record: record_, pick, state, go, done: async () => { assert.deepEqual(errors, []); await context.close(); } };
}

(async () => {
  browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE });
  try {
    let s = await open({ tab: true, local: 'dark', record: { id: A, unsaved: false }, account: { studio_theme: 'dark' } });
    await s.pick('Light'); await s.page.waitForTimeout(400);
    assert.equal(await s.theme(), 'light'); assert.deepEqual(s.state.saves, ['light']);
    assert.deepEqual(await s.record(), { id: A, unsaved: false });
    await s.go(); assert.equal(await s.theme(), 'light', 'still light after a reload'); await s.done();

    s = await open({ account: { studio_theme: 'nature' } });
    assert.equal(await s.theme(), 'nature', 'a new browser gets the account theme'); assert.deepEqual(s.state.saves, []); await s.done();

    s = await open({ local: 'dark', record: { id: A, unsaved: false }, account: { studio_theme: 'light' }, session: { studio_theme: 'dark' } });
    assert.equal(await s.theme(), 'light', 'changed on another device'); await s.done();

    s = await open({ tab: true, offline: true, local: 'dark', record: { id: A, unsaved: false }, account: { studio_theme: 'dark' } });
    await s.pick('Light'); await s.page.waitForTimeout(400);
    assert.equal((await s.record()).unsaved, true);
    s.state.offline = false; await s.go();
    assert.equal(await s.theme(), 'light', 'an offline choice wins'); assert.deepEqual(s.state.saves, ['light']);
    assert.equal((await s.record()).unsaved, false); await s.done();

    s = await open({ local: 'light' });
    assert.equal(await s.theme(), 'light'); assert.deepEqual(s.state.saves, ['light'], 'an earlier browser-only choice is kept'); await s.done();

    s = await open({ id: B, local: 'light', record: { id: A, unsaved: false } });
    assert.equal(await s.theme(), 'dark', "someone else's theme isn't given to the next person"); assert.deepEqual(s.state.saves, []); await s.done();

    s = await open({ id: B, local: 'light', record: { id: A, unsaved: true }, account: { studio_theme: 'nature' } });
    assert.equal(await s.theme(), 'nature'); assert.deepEqual(s.state.saves, [], "nor saved onto their account"); await s.done();

    s = await open({ tab: true, delay: 1500, local: 'dark', record: { id: A, unsaved: false }, account: { studio_theme: 'dark' } });
    await s.page.reload({ waitUntil: 'domcontentloaded' });
    await s.page.locator('[data-tour-settings-tab="account"]').first().click();
    await s.pick('Light'); await s.page.waitForTimeout(3500);
    assert.equal(await s.theme(), 'light', 'a slow answer does not undo a newer choice'); await s.done();

    s = await open({ tab: true, viewAs: true, local: 'dark', record: { id: B, unsaved: false }, account: { studio_theme: 'nature' } });
    assert.equal(await s.theme(), 'dark', 'viewing as a studio keeps your own');
    await s.pick('Light'); await s.page.waitForTimeout(400);
    assert.deepEqual(s.state.saves, []); assert.deepEqual(await s.record(), { id: B, unsaved: false }); await s.done();
    console.log('PASS the theme follows the account');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
