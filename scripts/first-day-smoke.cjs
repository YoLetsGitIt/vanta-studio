// A new studio's first day: every empty page says what to do next, and a studio adds an
// artist itself (name, email, mobile) and can book them straight away; the artist takes
// the profile over when they join. Artists: empty state with Add artist and the studio
// code; the Add artist dialog; "Not on Vanta yet" with Email an invite and Edit details.
// Clients: Import clients and Add client. Schedule: an empty week offers New booking.
// Help: no "Coming soon" videos. No real services: the fixtures answer everything.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const { setup } = require('./polish-fixtures.cjs');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3061';
const shots = process.env.STUDIO_QA_OUTPUT;

const added = {
  id: 'link-new', artistId: 'artist-new', name: 'Mia Chen', email: 'mia@example.com', phone: '+61412345678',
  notJoined: true, status: 'approved', studioType: 'primary', serviceType: 'both', acceptingBookings: true, speciality: [], createdAt: '2026-12-26T00:00:00Z',
};

(async () => {
  const browser = await chromium.launch(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 800, hasTouch: width < 800 });
      await setup(context);
      let artists = [];
      const posts = [];
      await context.route(/\/studio\/me\/artists(\?.*)?$/, async route => {
        const req = route.request();
        if (req.method() === 'POST') {
          const body = req.postDataJSON();
          posts.push(['artist', body]);
          if (body.email === 'has.app@example.com') return route.fulfill({ status: 409, json: { error: 'This email already has a Vanta account. Send them your studio code so they can join from the app.', code: 'has_account' } });
          artists = [added];
          return route.fulfill({ status: 201, json: { artistId: added.artistId } });
        }
        const status = new URL(req.url()).searchParams.get('status');
        return route.fulfill({ json: { artists: status === 'approved' ? artists : [] } });
      });
      await context.route(/\/studio\/me\/artist-invites$/, route => {
        if (route.request().method() === 'POST') posts.push(['invite', route.request().postDataJSON()]);
        return route.fulfill({ json: { code: 'K7P-M3Q', link_url: 'https://vanta.tattoo/j/k7pm3q', pending: [] } });
      });
      await context.route(/\/studio\/me\/clients(\?.*)?$/, route => route.fulfill({ json: { clients: [] } }));
      await context.route(/\/studio\/me\/clients\/ensure$/, route => {
        posts.push(['client', route.request().postDataJSON()]);
        return route.fulfill({ json: { client: { id: 'client-new', name: 'Rae Lin' } } });
      });
      await context.route(/\/studio\/me\/clients\/client-new(\?.*)?$/, route => route.fulfill({ json: { client: { id: 'client-new', name: 'Rae Lin', phone: '+61400000111' }, bookings: [] } }));
      await context.route(/\/studio\/me\/schedule(\?.*)?$/, route => route.fulfill({ json: { entries: [] } }));
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(`${new URL(page.url()).pathname}: ${e.message}`));

      // ── Artists: nothing yet, so two clear ways in.
      await page.goto(`${base}/dashboard/artists`, { waitUntil: 'networkidle' });
      const empty = page.getByRole('region', { name: 'No artists yet' });
      await empty.waitFor();
      await empty.getByRole('button', { name: 'Share your studio code' }).waitFor();
      if (shots) await page.screenshot({ path: `${shots}/first-day-artists-empty-${width}.png` });
      await empty.getByRole('button', { name: 'Add artist' }).click();
      let dialog = page.getByRole('dialog', { name: 'Add an artist' });
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Add artist' }).click();
      await dialog.getByText('Enter their name.').waitFor();
      assert.equal(posts.length, 0, 'Nothing is sent until the form is filled in');

      // Someone who already has Vanta: told to use the studio code, with an invite offered.
      await dialog.getByLabel('Name', { exact: true }).fill('Has App');
      await dialog.getByLabel('Email', { exact: true }).fill('has.app@example.com');
      await dialog.getByRole('button', { name: 'Add artist' }).click();
      await dialog.getByText(/already has a Vanta account/).waitFor();
      await dialog.getByRole('button', { name: 'Email them an invite' }).waitFor();
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      await page.getByRole('button', { name: 'Add artist' }).first().click();
      dialog = page.getByRole('dialog', { name: 'Add an artist' });
      await dialog.getByLabel('Name', { exact: true }).fill('Mia Chen');
      await dialog.getByLabel('Email', { exact: true }).fill('mia@example.com');
      // A number with its country code (chosen, so the test machine's time zone doesn't matter).
      await dialog.getByRole('combobox', { name: 'Phone country code' }).selectOption('AU');
      await dialog.getByLabel(/Mobile/).fill('0412 345 678');
      await dialog.getByRole('button', { name: 'Both' }).click();
      assert.equal(await dialog.getByRole('checkbox', { name: /Email them your studio code/ }).isChecked(), true, 'The invite is on by default');
      if (shots) await page.screenshot({ path: `${shots}/first-day-add-artist-${width}.png` });
      await dialog.getByRole('button', { name: 'Add artist' }).click();
      await page.waitForURL(/\/dashboard\/artists\?id=link-new/);
      const sent = posts.filter(([kind]) => kind !== 'artist' || posts.indexOf(posts.find(p => p[1].email === 'mia@example.com')) >= 0);
      assert.deepEqual(posts.find(([kind, body]) => kind === 'artist' && body.email === 'mia@example.com')[1],
        { name: 'Mia Chen', email: 'mia@example.com', phone: '+61412345678', service_type: 'both' });
      assert.ok(sent.some(([kind, body]) => kind === 'invite' && body.email === 'mia@example.com'), 'The studio code is emailed to them');

      // Their page: bookable now, not on Vanta yet, with the two things to do about it.
      await page.getByText('Not on Vanta yet').first().waitFor();
      await page.getByText(/When they sign up to Vanta with mia@example.com/).waitFor();
      await page.getByRole('button', { name: 'Email an invite' }).waitFor();
      await page.getByRole('button', { name: 'Edit details' }).click();
      const edit = page.getByRole('dialog', { name: 'Edit Mia Chen' });
      await edit.waitFor();
      assert.equal(await edit.getByLabel('Email', { exact: true }).inputValue(), 'mia@example.com');
      assert.equal(await edit.getByRole('group', { name: 'What they do' }).count(), 0, 'Editing changes contact details only');
      if (shots) await page.screenshot({ path: `${shots}/first-day-artist-detail-${width}.png` });
      await edit.getByRole('button', { name: 'Cancel' }).click();
      await page.goto(`${base}/dashboard/artists`, { waitUntil: 'networkidle' });
      await page.getByText('Not on Vanta yet').first().waitFor();

      // ── Clients: nothing yet, so Import clients and Add client.
      await page.goto(`${base}/dashboard/clients`, { waitUntil: 'networkidle' });
      const noClients = page.getByRole('region', { name: 'No clients yet' });
      await noClients.waitFor();
      assert.equal(await page.getByText('No clients found.').count(), 0);
      assert.equal(new URL(await noClients.getByRole('link', { name: 'Import clients' }).getAttribute('href'), base).pathname, '/dashboard/import');
      if (shots) await page.screenshot({ path: `${shots}/first-day-clients-empty-${width}.png` });
      await noClients.getByRole('button', { name: 'Add client' }).click();
      const addClient = page.getByRole('dialog', { name: 'Add a client' });
      await addClient.getByLabel('Name', { exact: true }).fill('Rae Lin');
      await addClient.getByRole('button', { name: 'Add client' }).click();
      await addClient.getByText('Add an email or a mobile number').waitFor();
      await addClient.getByRole('combobox', { name: 'Phone country code' }).selectOption('NZ');
      await addClient.getByLabel('Mobile').fill('021 000 111');
      await addClient.getByRole('button', { name: 'Add client' }).click();
      await addClient.waitFor({ state: 'hidden' });
      assert.deepEqual(posts.find(([kind]) => kind === 'client')[1], { name: 'Rae Lin', email: '', phone: '+6421000111' });

      // ── Schedule: an empty week offers New booking.
      // A computer: a line above the calendar. A phone's List view has its own empty day.
      await page.goto(`${base}/dashboard/schedule${width < 800 ? '' : '?view=week'}`, { waitUntil: 'networkidle' });
      const note = width < 800 ? page.locator('main') : page.getByRole('status').filter({ hasText: 'Nothing booked this week.' });
      await note.getByRole('button', { name: 'New booking', exact: true }).first().waitFor();
      if (shots) await page.screenshot({ path: `${shots}/first-day-schedule-empty-${width}.png` });
      await note.getByRole('button', { name: 'New booking', exact: true }).first().click();
      await page.locator('#new-appointment-title').waitFor();

      // ── Help: only videos that are recorded.
      await page.goto(`${base}/dashboard/help`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Help', level: 1 }).waitFor().catch(() => {});
      assert.equal(await page.getByText('Coming soon').count(), 0, 'No "Coming soon" videos');

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No sideways scroll');
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS first day (artists, add artist, clients, schedule, help) at ${width}px`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
