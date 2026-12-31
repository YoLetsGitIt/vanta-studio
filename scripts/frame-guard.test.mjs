import test from 'node:test';
import assert from 'node:assert/strict';
import { STAFF_PATH, getFrameGuardScript, framedByAnotherSite } from '../lib/frameGuard.js';

const staff = new RegExp(STAFF_PATH);

test('sign-in and dashboard pages are staff pages', () => {
  for (const p of ['/', '/index.html', '/signin', '/signin.html', '/signup', '/reset-password', '/view',
    '/dashboard', '/dashboard/', '/dashboard/schedule', '/dashboard/schedule.html', '/dashboard/clients/', '/design-system']) {
    assert.ok(staff.test(p), p);
  }
});

test('client pages stay embeddable', () => {
  for (const p of ['/studio-booking', '/studio-booking.html', '/consent', '/consent/', '/walkin', '/availability',
    '/sms-reminder', '/unsubscribe', '/features', '/dashboardx', '/signin-help']) {
    assert.ok(!staff.test(p), p);
  }
});

function fakeWindow({ pathname, framed, sameOrigin }) {
  const attrs = {};
  const appended = [];
  const self = { location: { origin: 'https://studio.vanta.tattoo', pathname } };
  self.self = self;
  if (!framed) self.top = self;
  else if (sameOrigin) self.top = { location: { origin: 'https://studio.vanta.tattoo' } };
  else self.top = { get location() { throw new Error('cross-origin'); } };
  const document = {
    documentElement: { setAttribute: (k, v) => { attrs[k] = v; } },
    head: { appendChild: (el) => appended.push(el) },
    createElement: () => ({ textContent: '' }),
  };
  return { win: self, document, attrs, appended };
}

function runHeadScript(opts) {
  const f = fakeWindow(opts);
  new Function('window', 'location', 'document', getFrameGuardScript())(f.win, f.win.location, f.document);
  return f;
}

test('the head script hides a staff page another site frames', () => {
  const f = runHeadScript({ pathname: '/dashboard/schedule', framed: true });
  assert.ok('data-framed' in f.attrs);
  assert.match(f.appended[0].textContent, /display:none/);
});

test('the head script leaves client pages, own frames and normal tabs alone', () => {
  assert.ok(!('data-framed' in runHeadScript({ pathname: '/consent', framed: true }).attrs));
  assert.ok(!('data-framed' in runHeadScript({ pathname: '/dashboard', framed: true, sameOrigin: true }).attrs));
  assert.ok(!('data-framed' in runHeadScript({ pathname: '/dashboard', framed: false }).attrs));
});

test('framedByAnotherSite', () => {
  assert.equal(framedByAnotherSite(fakeWindow({ pathname: '/', framed: false }).win), false);
  assert.equal(framedByAnotherSite(fakeWindow({ pathname: '/', framed: true, sameOrigin: true }).win), false);
  assert.equal(framedByAnotherSite(fakeWindow({ pathname: '/', framed: true }).win), true);
});
