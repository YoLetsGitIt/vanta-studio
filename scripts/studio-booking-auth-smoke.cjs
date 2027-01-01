// Only local HTML is loaded. Identity, profile and booking endpoints are mocked.
const assert = require('node:assert/strict');
// Date of birth is three dropdowns (day, month, year).
const fillDob = async (page, iso) => { const [y, m, d] = iso.split('-'); const g = page.getByRole('group', { name: 'Date of birth' }).first(); await g.getByLabel('Day of birth').selectOption(String(+d)); await g.getByLabel('Month of birth').selectOption(String(+m)); await g.getByLabel('Year of birth').selectOption(y); };
// The booking form asks for first and last name separately.
const fillName = async (page, full) => { const [first, ...rest] = full.split(' '); await page.getByPlaceholder('First name', { exact: true }).fill(first); await page.getByPlaceholder('Last name', { exact: true }).fill(rest.join(' ')); };
const nameValue = async page => `${await page.getByPlaceholder('First name', { exact: true }).inputValue()} ${await page.getByPlaceholder('Last name', { exact: true }).inputValue()}`.trim();
const fs = require('node:fs');
const { chromium } = require(process.env.STUDIO_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3056';
const output = process.env.STUDIO_REVIEW_OUTPUT || require('node:path').join(require('node:os').tmpdir(), 'vanta-studio-booking-auth-review');
const storageKey = 'vanta-client-auth';
const user = { id: '22222222-2222-4222-8222-222222222222', email: 'client@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { full_name: 'Jamie Client', dob: '1990-01-01', phone: '+61400123456' } };
const session = { access_token: 'local-access-token', refresh_token: 'local-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const studio = { id: 'test-studio', name: 'Test Tattoo Studio', artists: [] };

async function open(browser, { width = 390, signedIn = false, confirmation = false, profileFailure = false, profileMissing = false, logoutFailure = false, metadata = user.user_metadata, profile = { name: 'Jamie Client', phone: '+61400123456' }, path = '/studio-booking', suffix = '', email = user.email } = {}) {
  const mockUser = { ...user, email, user_metadata: { ...metadata } };
  const mockSession = { ...session, user: mockUser };
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  if (signedIn) await context.addInitScript(({ storageKey, session }) => {
    if (!sessionStorage.getItem('test-session-seeded')) {
      localStorage.setItem(storageKey, JSON.stringify(session));
      sessionStorage.setItem('test-session-seeded', 'true');
    }
  }, { storageKey, session: mockSession });
  const calls = { guestBookings: [], bookings: [], profiles: [], signups: [], providers: [], profileUpdates: [], profileReads: 0, logouts: 0 };
  const errors = [];
  let hasProfile = !profileMissing;
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === new URL(base).origin && request.method() === 'GET') return route.continue();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname.endsWith('/public')) return route.fulfill({ json: studio, headers });
    if (url.pathname.endsWith('/form-config')) return route.fulfill({ json: { fields: {} }, headers });
    if (url.pathname.endsWith('/hours')) return route.fulfill({ json: { hours: [] }, headers });
    if (url.pathname.endsWith('/consent-templates')) return route.fulfill({ json: { templates: [] }, headers });
    if (url.pathname === '/auth/v1/token') return route.fulfill({ json: mockSession, headers });
    if (url.pathname === '/auth/v1/logout') {
      calls.logouts++;
      assert.equal(url.searchParams.get('scope'), 'local', 'Logging out only affects this browser');
      if (logoutFailure && calls.logouts === 1) return route.fulfill({ status: 400, json: { msg: 'Could not log out' }, headers });
      return route.fulfill({ status: 204, headers });
    }
    if (url.pathname === '/users' && request.method() === 'POST') {
      calls.signups.push({ body: request.postDataJSON() });
      return route.fulfill({ status: 201, json: { id: user.id }, headers });
    }
    if (url.pathname === '/auth/v1/signup') {
      calls.signups.push({ body: request.postDataJSON(), redirectTo: url.searchParams.get('redirect_to') });
      return route.fulfill({ json: confirmation ? mockUser : mockSession, headers });
    }
    if (url.pathname === '/auth/v1/user') {
      if (request.method() === 'PUT') {
        calls.profileUpdates.push(request.postDataJSON());
        Object.assign(mockUser.user_metadata, request.postDataJSON().data);
      }
      return route.fulfill({ json: mockUser, headers });
    }
    if (url.pathname === '/auth/users/me') {
      assert.equal(request.headers().authorization, 'Bearer local-access-token');
      if (request.method() === 'POST') { calls.profiles.push(request.postDataJSON()); hasProfile = true; }
      else calls.profileReads++;
      if (profileFailure && calls.profileReads === 1) return route.fulfill({ status: 503, json: { error: 'Account temporarily unavailable' }, headers });
      return route.fulfill({ status: hasProfile ? 200 : 404, json: hasProfile ? profile : {}, headers });
    }
    if (url.pathname.endsWith('/studio-booking') && request.method() === 'POST') {
      calls.guestBookings.push({ body: request.postDataJSON(), authorization: request.headers().authorization });
      return route.fulfill({ status: 201, json: { id: 'guest-booking' }, headers });
    }
    if (url.pathname.endsWith('/client-booking')) {
      assert.equal(request.headers().authorization, 'Bearer local-access-token');
      calls.bookings.push(request.postDataJSON());
      return route.fulfill({ status: 201, json: { id: 'test-booking' }, headers });
    }
    if (url.pathname === '/auth/v1/authorize') {
      calls.providers.push({ provider: url.searchParams.get('provider'), redirectTo: url.searchParams.get('redirect_to') });
      if (url.searchParams.get('provider') === 'apple') return route.fulfill({ status: 400, json: { error: 'Provider unavailable' }, headers });
      return route.fulfill({ headers, contentType: 'text/html', body: '<h1>Mock Google sign-in</h1>' });
    }
    throw new Error(`Unexpected external call: ${request.method()} ${url.pathname}`);
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}${path}?s=${studio.id}${suffix}`, { waitUntil: 'networkidle' });
  return { context, page, calls, errors };
}

// Email sits behind two links so "Continue as guest" leads: one tap to create an account…
async function showEmailForm(page) {
  const link = page.getByRole('button', { name: 'Create account', exact: true });
  if (await link.count()) await link.click();
}

// …and one tap to sign in.
async function signIn(page) {
  const direct = page.getByRole('button', { name: 'Sign in with email', exact: true });
  if (await direct.count()) await direct.click();
  else await page.getByRole('button', { name: 'Already have an account? Sign in' }).click();
  await page.getByRole('button', { name: 'Sign in & continue' }).waitFor();
  await page.getByPlaceholder('Email', { exact: true }).fill(user.email);
  await page.getByPlaceholder('Password', { exact: true }).fill('example-password');
  await page.getByRole('button', { name: 'Sign in & continue' }).click();
  await page.getByRole('button', { name: 'Request booking', exact: true }).waitFor();
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const results = [];
  try {
    for (const width of [320, 390, 1280]) {
      const { context, page, calls, errors } = await open(browser, { width });
      await page.getByRole('heading', { name: `Book with ${studio.name}` }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Request booking', exact: true }).count(), 0, 'Visitors choose guest or sign-in first');
      assert.equal(calls.bookings.length, 0);
      const guestBox = await page.getByRole('button', { name: 'Continue as guest' }).boundingBox();
      const appleBox = await page.getByRole('button', { name: 'Continue with Apple' }).boundingBox();
      assert(guestBox.y < appleBox.y && guestBox.height >= appleBox.height, 'Guest is the first and largest choice');
      assert.equal(await page.getByRole('button', { name: 'Continue with Google' }).count(), 1);
      assert.equal(await page.getByPlaceholder('Password').count(), 0, 'Email sign-up is tucked behind a link');
      await page.screenshot({ path: `${output}/gate-${width}.png`, fullPage: true });
      await showEmailForm(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      // Padding differs on purpose: the dropdowns leave room for their arrow.
      const dateStyle = await page.locator('select[autocomplete="bday-day"]').evaluate(input => {
        const name = document.querySelector('input[autocomplete="name"]');
        const own = getComputedStyle(input), other = getComputedStyle(name);
        return { sameHeight: input.offsetHeight === name.offsetHeight, sameFont: own.font === other.font, sameBorder: own.border === other.border };
      });
      assert(Object.values(dateStyle).every(Boolean), `Signup date field matches other controls at ${width}px: ${JSON.stringify(dateStyle)}`);
      await page.screenshot({ path: `${output}/signup-${width}.png`, fullPage: true });
      await signIn(page);
      assert(await page.getByText('Your details', { exact: true }).isVisible());
      assert.equal(await nameValue(page), 'Jamie Client');
      assert.deepEqual(await page.locator('select[autocomplete^="bday-"]').evaluateAll(s => s.map(x => x.value)), ['1', '1', '1990']);
      assert.equal(await page.getByPlaceholder('you@example.com').inputValue(), user.email);
      assert(await page.getByPlaceholder('you@example.com').evaluate(input => input.readOnly));
      assert.equal(await page.locator('input[type="tel"]').inputValue(), '400123456');
      assert.equal(await page.locator('select[autocomplete="bday-day"]').evaluate(input => input.offsetHeight === document.querySelector('input[autocomplete="given-name"]').offsetHeight), true, 'Prefilled date and name fields have matching heights');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: `${output}/booking-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Forearm', exact: true }).click();
      await page.locator('textarea').first().fill('Botanical forearm piece');
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!" }).waitFor();
      assert.equal(calls.bookings.length, 1);
      assert.equal(calls.bookings[0].email, user.email);
      assert.equal(calls.bookings[0].name, 'Jamie Client');
      assert.equal(calls.bookings[0].dob, '1990-01-01');
      assert.equal(calls.bookings[0].phone.replaceAll(' ', ''), '+61400123456');
      assert.equal(calls.bookings[0].sms_reminder_opt_in, true, 'The SMS reminder box starts ticked (e9e11d23)');
      assert.equal(calls.bookings[0].marketing_opt_in, false, 'Offers and updates are never pre-ticked');
      // Sent: the client is signed out of this device (a shared one starts fresh), and the
      // dashboard's own sign-in is never touched.
      await page.waitForFunction(() => !localStorage.getItem('vanta-client-auth'));
      assert(calls.logouts >= 1, 'signed out after sending');
      assert.equal(await page.getByRole('heading', { name: "You're on the list!" }).count(), 1, 'the done screen stays after signing out');
      assert.deepEqual(errors, []);
      results.push(`Anonymous gate, login, visible prefilled details, authenticated booking and sign-out after sending: ${width}px`);
      await context.close();
    }
    {
      const { context, page, calls } = await open(browser, { signedIn: true, logoutFailure: true });
      const before = page.url();
      await fillName(page, 'Draft Client');
      await page.getByRole('button', { name: 'Log out', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Could not log out' }).waitFor();
      assert.equal(await nameValue(page), 'Draft Client');
      await page.getByRole('button', { name: 'Log out', exact: true }).click();
      await page.getByRole('heading', { name: `Book with ${studio.name}`, exact: true }).waitFor();
      assert.equal(page.url(), before, 'Logging out retains the studio QR link');
      assert.equal(await page.getByRole('button', { name: 'Log out', exact: true }).count(), 0);
      assert.equal(calls.bookings.length, 0);
      await signIn(page);
      assert.equal(await nameValue(page), 'Jamie Client', 'Explicit logout clears the prior client draft');
      results.push('Logout error recovery, browser-only sign-out, studio URL retained and client draft cleared');
      await context.close();
    }
    {
      const { context, page, calls, errors } = await open(browser, { profileMissing: true });
      await showEmailForm(page);
      await page.getByPlaceholder('Full name').fill('Jamie Client');
      await fillDob(page, '1990-01-01');
      await page.getByPlaceholder('Phone number').fill('+61400123456');
      await page.getByPlaceholder('Email', { exact: true }).fill(user.email);
      await page.getByPlaceholder('Password').fill('example-password');
      await page.getByRole('button', { name: 'Create account & continue' }).click();
      await page.getByRole('alert').filter({ hasText: 'You must agree' }).waitFor();
      assert.equal(calls.signups.length, 0);
      await page.getByRole('checkbox', { name: /I agree/ }).check();
      await page.getByRole('button', { name: 'Create account & continue' }).click();
      await page.getByRole('button', { name: 'Request booking', exact: true }).waitFor();
      assert.equal(calls.signups.length, 1);
      assert.equal(calls.signups[0].body.email, user.email);
      assert.equal(calls.profileUpdates.at(-1).data.dob, '1990-01-01');
      assert(calls.profiles.length >= 1, 'New accounts receive a Vanta profile');
      assert.equal(await nameValue(page), 'Jamie Client', 'Signup details remain visible and prefilled');
      assert.deepEqual(await page.locator('select[autocomplete^="bday-"]').evaluateAll(s => s.map(x => x.value)), ['1', '1', '1990']);
      assert.equal(await page.locator('input[type="tel"]').inputValue(), '400123456');
      assert.equal(calls.bookings.length, 0, 'Account creation does not submit a booking');
      assert.deepEqual(errors, []);
      results.push('New account: terms, profile creation and return to the same studio');
      await context.close();
    }
    {
      const { context, page, calls } = await open(browser, { signedIn: true, profileFailure: true });
      await page.getByRole('alert').filter({ hasText: 'Account temporarily unavailable' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Request booking', exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await page.getByRole('button', { name: 'Request booking', exact: true }).waitFor();
      assert.equal(calls.bookings.length, 0);
      await fillName(page, 'Edited Jamie');
      await page.locator('textarea').first().fill('Keep my botanical design draft');
      await page.evaluate(storageKey => {
        localStorage.removeItem(storageKey);
        const channel = new BroadcastChannel(storageKey);
        channel.postMessage({ event: 'SIGNED_OUT', session: null });
        channel.close();
      }, storageKey);
      await page.getByRole('heading', { name: `Book with ${studio.name}` }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Request booking', exact: true }).count(), 0);
      await signIn(page);
      assert.equal(await nameValue(page), 'Edited Jamie', 'Same-account reauthentication preserves reviewed details');
      assert.equal(await page.locator('textarea').first().inputValue(), 'Keep my botanical design draft', 'Same-account reauthentication preserves form edits');
      results.push('Returning session, profile retry, sign-out and reauthentication');
      await context.close();
    }
    for (const details of [
      { label: 'Only missing date of birth', metadata: {}, profile: { name: 'Jamie Client', phone: '+61400123456' }, missing: ['Date of birth'], name: 'Jamie Client', phone: '+61400123456' },
      { label: 'All missing details', metadata: {}, profile: { name: 'User' }, missing: ['Full name', 'Date of birth', 'Phone'], name: 'Jamie Client', phone: '+61 400123456' },
      { label: 'Only missing name', metadata: { dob: '1990-01-01' }, profile: { name: 'User', phone: '+61400123456' }, missing: ['Full name'], name: 'Jamie Client', phone: '+61400123456' },
      { label: 'Only missing phone', metadata: { dob: '1990-01-01' }, profile: { name: 'Jamie Client' }, missing: ['Phone'], name: 'Jamie Client', phone: '+61 400123456' },
      { label: 'Metadata fallback', metadata: user.user_metadata, profile: { name: 'User', phone: '' }, missing: [], name: 'Jamie Client', phone: '+61400123456' },
      // A one-word account name fills the first name; every booking needs a last name too.
      { label: 'Single-word name and saved international phone', metadata: user.user_metadata, profile: { name: 'Prince', phone: '+93701234567' }, missing: [], lastNeeded: 'Nelson', name: 'Prince', phone: '+93701234567' },
    ]) {
      const { context, page, calls, errors } = await open(browser, { signedIn: true, ...details });
      await page.getByRole('button', { name: 'Request booking', exact: true }).waitFor();
      for (const label of ['First name', 'Last name', 'Date of birth', 'Phone']) {
        assert(await page.getByLabel(label, { exact: false }).first().isVisible(), `${details.label}: ${label} is visible`);
      }
      assert.equal(await nameValue(page), details.missing.includes('Full name') ? '' : details.name);
      assert.equal(await (await page.locator('select[autocomplete^="bday-"]').evaluateAll(s => s.map(x => x.value)).then(([d, m, y]) => d && m && y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '')), details.missing.includes('Date of birth') ? '' : '1990-01-01');
      // A saved number shows as its country and the local number (every country is listed).
      const saved = details.missing.includes('Phone') ? null : { '+61': 'AU', '+93': 'AF' }[details.phone.slice(0, 3)];
      assert.equal(await page.locator('input[type="tel"]').inputValue(), saved ? details.phone.slice(3) : '');
      if (saved) assert.equal(await page.getByRole('combobox', { name: 'Phone country code' }).inputValue(), saved);
      assert.equal(await page.locator('input[type="email"]').inputValue(), user.email);
      if (details.missing.includes('Full name')) await fillName(page, details.name);
      if (details.missing.includes('Date of birth')) await fillDob(page, '1990-01-01');
      if (details.missing.includes('Phone')) {
        await page.getByRole('combobox', { name: 'Phone country code' }).selectOption('AU');
        await page.locator('input[type="tel"]').first().fill('400123456');
      }
      if (details.missing.length) {
        await page.screenshot({ path: `${output}/${details.label.toLowerCase().replaceAll(' ', '-')}.png`, fullPage: true });
        assert(await page.getByText('Your details', { exact: true }).isVisible(), 'Missing fields remain visible after typing');
      }
      await page.getByRole('button', { name: 'Forearm', exact: true }).click();
      await page.locator('textarea').first().fill('Botanical piece');
      if (details.lastNeeded) {
        await page.getByRole('button', { name: 'Request booking', exact: true }).click();
        await page.getByText('Please provide your last name.').first().waitFor();
        assert.equal(calls.bookings.length, 0, 'Not sent without a last name');
        await page.getByPlaceholder('Last name', { exact: true }).fill(details.lastNeeded);
      }
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!" }).waitFor();
      await page.waitForLoadState('networkidle');
      assert.equal(calls.bookings.length, 1);
      assert.equal(calls.bookings[0].name, details.lastNeeded ? `${details.name} ${details.lastNeeded}` : details.name);
      assert.equal(calls.bookings[0].phone.replaceAll(' ', ''), details.phone.replaceAll(' ', ''));
      assert.equal(calls.bookings[0].dob, '1990-01-01');
      assert.equal(calls.bookings[0].email, user.email);
      if (details.missing.length) {
        assert.equal(calls.profileUpdates.at(-1).data.dob, '1990-01-01', 'New details are remembered on the account');
        await page.reload({ waitUntil: 'networkidle' });
        // Signed out once it was sent: the next visit signs in again and finds the details saved.
        await signIn(page);
        assert.equal(await nameValue(page), details.name, 'A later visit prefills the saved name');
        assert.equal(await (await page.locator('select[autocomplete^="bday-"]').evaluateAll(s => s.map(x => x.value)).then(([d, m, y]) => d && m && y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '')), '1990-01-01', 'A later visit prefills the saved date of birth');
        assert.equal(await page.locator('input[type="tel"]').inputValue(), '400123456', 'A later visit prefills the saved phone');
      }
      assert.deepEqual(errors, []);
      results.push(details.label);
      await context.close();
    }
    for (const width of [320, 390, 1280]) {
      const { context, page, calls, errors } = await open(browser, { width });
      await page.getByRole('button', { name: 'Continue as guest' }).click();
      await page.getByText('booking as a guest', { exact: false }).waitFor();
      // Browser Back returns to the sign-in choice, and Forward resumes as a guest.
      await page.goBack();
      await page.getByRole('heading', { name: `Book with ${studio.name}` }).waitFor();
      await page.goForward();
      await page.getByText('booking as a guest', { exact: false }).waitFor();
      const email = page.getByPlaceholder('you@example.com');
      assert.equal(await email.evaluate(input => input.readOnly), false, 'Guests type their email');
      await fillName(page, 'Guest Client');
      await fillDob(page, '1992-03-04');
      await page.getByRole('combobox', { name: 'Phone country code' }).selectOption('AU');
      await page.locator('input[type="tel"]').first().fill('400999888');
      await page.getByRole('button', { name: 'Forearm', exact: true }).click();
      await page.locator('textarea').first().fill('Fine line swallow');
      await email.fill('not-an-email');
      assert.equal(await page.locator('#booking-blocker').isVisible(), true, 'An invalid email shows Still needed');
      assert.equal(calls.guestBookings.length, 0, 'An invalid email is not submitted');
      await email.fill('guest@example.test');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: `${output}/guest-form-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!" }).waitFor();
      assert.equal(calls.guestBookings.length, 1);
      const sent = calls.guestBookings[0];
      assert.equal(sent.authorization, undefined, 'Guest bookings carry no account');
      assert.deepEqual([sent.body.name, sent.body.email, sent.body.dob, sent.body.phone.replaceAll(' ', '')], ['Guest Client', 'guest@example.test', '1992-03-04', '+61400999888']);
      assert.equal(calls.bookings.length + calls.signups.length + calls.profiles.length + calls.profileReads, 0, 'No account is created or read');
      assert.deepEqual(errors, []);
      results.push(`Guest booking without an account: ${width}px`);
      await context.close();
    }
    {
      const { context, page } = await open(browser);
      await page.getByRole('button', { name: 'Continue as guest' }).click();
      await page.getByRole('button', { name: 'Back to sign-in options' }).click();
      await page.getByRole('heading', { name: `Book with ${studio.name}` }).waitFor();
      results.push('On-page Back returns a guest to the sign-in choice');
      await context.close();
    }
    {
      const relay = 'w7bfs4pzd7@privaterelay.appleid.com';
      const { context, page, calls } = await open(browser, { signedIn: true, email: relay });
      await page.getByRole('button', { name: 'Request booking', exact: true }).waitFor();
      await page.getByText('Signed in with Apple · private email').waitFor();
      assert.equal(await page.getByText(`Signed in as ${relay}`).count(), 0, 'Relay address is not the headline');
      await page.getByText('Your private Apple email. Messages are forwarded to your inbox.').waitFor();
      assert.equal(await page.getByPlaceholder('you@example.com').inputValue(), relay, 'The forwarding address is still visible in the Email field');
      await page.screenshot({ path: `${output}/apple-relay.png` });
      await page.getByRole('button', { name: 'Forearm', exact: true }).click();
      await page.locator('textarea').first().fill('Botanical piece');
      await page.getByRole('button', { name: 'Request booking', exact: true }).click();
      await page.getByRole('heading', { name: "You're on the list!" }).waitFor();
      assert.equal(calls.bookings[0].email, relay, 'Booking still uses the forwarding address');
      results.push('Apple private relay shown as private email');
      await context.close();
    }
    for (const path of ['/studio-booking', '/studio-booking.html']) {
      const { context, page, calls } = await open(browser, { path });
      await page.getByRole('button', { name: 'Continue with Apple' }).click();
      await page.getByRole('alert').filter({ hasText: 'Apple sign-in is temporarily unavailable' }).waitFor();
      assert.equal(calls.providers[0].redirectTo, `${base}/studio-booking?s=${studio.id}`);
      await page.getByRole('button', { name: 'Continue with Google' }).click();
      await page.getByRole('heading', { name: 'Mock Google sign-in' }).waitFor();
      assert(calls.providers.every(call => call.redirectTo === `${base}/studio-booking?s=${studio.id}`));
      results.push(`Provider fallback and studio return URL: ${path}`);
      await context.close();
    }
    {
      const { context, page } = await open(browser, { suffix: '&error=access_denied&error_description=Cancelled' });
      await page.getByRole('alert').filter({ hasText: 'Sign-in was not completed' }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('s'), studio.id);
      assert.equal(new URL(page.url()).searchParams.has('error'), false);
      results.push('Cancelled social sign-in keeps the studio link');
      await context.close();
    }
    console.log(results.map(result => `PASS ${result}`).join('\n'));
    fs.writeFileSync(`${output}/results.json`, JSON.stringify(results, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
