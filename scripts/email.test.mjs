import test from 'node:test';
import assert from 'node:assert/strict';
import { validEmail, emailProblem, EMAIL_ERROR } from '../lib/email.mjs';

// Same cases as the backend's TestValidEmail, so the forms and the server agree.
const good = ['jane@example.com', 'Jane.Doe+ink@sub.example.com.au', 'a@b.co', 'x_y-z@my-studio.tattoo', '1@2.io', '  jane@example.com  '];
const bad = ['', 'jane', 'jane@', '@example.com', 'jane@gmail', 'jane@gmail.', 'jane@.com', 'jane@example..com',
  'jane@-example.com', 'jane@example-.com', 'jane@example.c', 'jane@example.c0m', 'jane doe@example.com',
  'jane@exa mple.com', 'Jane <jane@example.com>', 'jane@@example.com', 'jane@example.com.', 'jane..doe@example.com',
  '.jane@example.com', 'jane@exam_ple.com'];

test('valid addresses pass', () => { for (const e of good) assert.equal(validEmail(e), true, e); });
test('invalid addresses fail', () => { for (const e of bad) assert.equal(validEmail(e), false, e); });
test('emailProblem: blank is fine unless required', () => {
  assert.equal(emailProblem(''), '');
  assert.equal(emailProblem('', { required: true }), 'Enter your email address.');
  assert.equal(emailProblem('jane@gmail'), EMAIL_ERROR);
  assert.equal(emailProblem('jane@gmail.com'), '');
});
