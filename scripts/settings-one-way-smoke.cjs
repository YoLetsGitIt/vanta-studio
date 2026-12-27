// Settings saves one way: a card shows "Unsaved changes · Discard · Save" only once it has
// changes (Profile, Hours, Form colours, Cancelling and moving…), never an idle Save or
// "Saves as you go". Seven tabs: Walk-ins and the client rules (deposit refund, moving a
// booking) live in Bookings & walk-ins, and old links (?tab=walkins, ?tab=policies) land
// there. Stations "Retire from a date"; the mailbox sentence is plain; a new studio code
// is asked in Studio's own dialog, not the browser's.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await setup(context);
    const writes = [];
    await context.route(/\/studio\/me\/(profile|hours|form-style)$/, r => {
      if (r.request().method() !== 'GET') writes.push({ path: new URL(r.request().url()).pathname, body: r.request().postDataJSON() });
      return r.fulfill({ json: { ok: true } });
    });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    let browserDialogs = 0; page.on('dialog', d => { browserDialogs++; d.dismiss(); });
    const bar = scope => scope.getByRole('group', { name: 'Unsaved changes' });

    // Seven tabs.
    await page.goto(`${base}/dashboard/settings?tab=studio`, { waitUntil: 'networkidle' });
    const tabs = (await page.getByRole('tab').allInnerTexts()).map(t => t.trim());
    assert.deepEqual(tabs, ['Studio', 'Booking types', 'Bookings & walk-ins', 'Consent form', 'Communication', 'Payments', 'Account']);
    assert.equal(await page.getByText('Saves as you go').count(), 0, 'no idle autosave label');

    // Profile: no Save until you type; Discard puts it back; Save sends it.
    const profile = page.locator('form', { has: page.getByLabel('Studio name') });
    assert.equal(await bar(profile).count(), 0, 'no Save before a change');
    const studioName = page.getByLabel('Studio name');
    const was = await studioName.inputValue();
    await studioName.fill(`${was} Co`);
    await bar(profile).waitFor();
    await bar(profile).getByRole('button', { name: 'Discard' }).click();
    assert.equal(await studioName.inputValue(), was, 'Discard puts it back');
    assert.equal(await bar(profile).count(), 0);
    await studioName.fill(`${was} Co`);
    await bar(profile).getByRole('button', { name: 'Save' }).click();
    await bar(profile).waitFor({ state: 'hidden' });
    assert.equal(writes.at(-1)?.path, '/studio/me/profile');
    assert.equal(writes.at(-1)?.body?.name, `${was} Co`);

    // Hours: the same bar.
    const hours = page.locator('section', { has: page.getByRole('heading', { name: 'Hours' }) });
    assert.equal(await bar(hours).count(), 0);
    await hours.getByRole('checkbox').first().click();
    await bar(hours).getByRole('button', { name: 'Save' }).click();
    await bar(hours).waitFor({ state: 'hidden' });
    assert.equal(writes.at(-1)?.path, '/studio/me/hours');

    // Form colours: Save once they change (not saved behind your back).
    const before = writes.length;
    await page.getByLabel('Form highlight hex colour').first().fill('#336699');
    await page.waitForTimeout(900);
    assert.equal(writes.length, before, 'colours wait for Save');
    const colours = page.locator('section', { has: page.getByRole('heading', { name: 'Logo and colours' }) });
    await bar(colours).getByRole('button', { name: 'Save' }).click();
    await bar(colours).waitFor({ state: 'hidden' });
    assert.deepEqual(writes.at(-1), { path: '/studio/me/form-style', body: { bg_color: '#ffffff', accent_color: '#336699' } });

    // Stations retire from a date.
    assert.ok(await page.getByRole('button', { name: 'Retire from a date' }).count() > 0);
    assert.equal(await page.getByRole('button', { name: 'Set last day' }).count(), 0);
    if (shots) await page.screenshot({ path: `${shots}/settings-studio.png`, fullPage: true });

    // An old Walk-ins link opens Bookings & walk-ins at the walk-in section.
    await page.goto(`${base}/dashboard/settings?tab=walkins`, { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('tab', { name: 'Bookings & walk-ins' }).getAttribute('aria-selected'), 'true');
    const walkins = page.locator('#walkins');
    await walkins.waitFor();
    await page.waitForFunction(() => { const r = document.getElementById('walkins')?.getBoundingClientRect(); return r && r.top >= -4 && r.top < innerHeight / 2; });
    // Cancelling and moving is here now, with its own bar.
    const cancelling = page.locator('[data-settings-section="cancelling"]');
    await cancelling.getByLabel('Deposit refund').waitFor();
    await cancelling.getByLabel('Clients can move a booking').selectOption('168');
    await bar(cancelling).getByRole('button', { name: 'Save' }).click();
    await bar(cancelling).waitFor({ state: 'hidden' });
    assert.equal(writes.at(-1)?.body?.reschedule_notice_hours, 168);
    // An old ?tab=policies link lands on it too.
    await page.goto(`${base}/dashboard/settings?tab=policies`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => { const r = document.getElementById('cancelling')?.getBoundingClientRect(); return r && r.top >= -4 && r.top < innerHeight / 2; });

    // Payments: money only, and the kept-deposit share sits with Commission.
    await page.goto(`${base}/dashboard/settings?tab=payments`, { waitUntil: 'networkidle' });
    assert.equal(await page.getByLabel('Deposit refund').count(), 0, 'the client rules moved');
    const commission = page.locator('#commission');
    await commission.getByRole('switch', { name: 'Pay artist on forfeited deposits' }).waitFor();

    // Communication: the plain mailbox sentence.
    await page.goto(`${base}/dashboard/settings?tab=messages`, { waitUntil: 'networkidle' });
    await page.getByText(/You’ll see that each email was sent, but not whether it was delivered, opened or clicked\./).first().waitFor();
    assert.equal(await page.getByText(/submission status/).count(), 0);

    // A new studio code is asked in Studio's dialog.
    await page.goto(`${base}/dashboard/artists`, { waitUntil: 'networkidle' });
    await page.route(/\/studio\/me\/artist-invite/, r => r.fulfill({ json: { code: 'K7P-M3Q', invites: [] } }));
    await page.getByRole('button', { name: 'Invite artists' }).click();
    await page.getByText('K7P-M3Q').first().waitFor();
    const newCode = page.getByRole('button', { name: 'Get a new code' });
    await newCode.click();
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog', { name: 'Get a new studio code?' })).first();
    await confirm.getByText('The current code will stop working.', { exact: false }).waitFor();
    if (shots) await page.screenshot({ path: `${shots}/new-code-confirm.png` });
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(browserDialogs, 0, 'no browser pop-ups');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS Settings: one way to save, seven tabs, moved sections and old links, small words');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
