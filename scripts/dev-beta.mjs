#!/usr/bin/env node
// Run Studio locally against the beta backend and beta Supabase:
//   npm run dev:beta
//
// Settings come from .env.beta.local (copy .env.beta.example). They override
// .env.local, which keeps pointing at production for normal `npm run dev`.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const fail = text => { console.error(`✗ ${text}`); process.exit(1); };

function readEnv(file) {
  if (!existsSync(file)) return {};
  const env = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

if (!existsSync('.env.beta.local')) fail('.env.beta.local is missing. Copy .env.beta.example and fill in the beta values.');
const beta = readEnv('.env.beta.local');
const prod = readEnv('.env.local');

const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_BACKEND_URL'];
const missing = required.filter(k => !beta[k]);
if (missing.length) fail(`.env.beta.local is missing ${missing.join(', ')}.`);

// Never let "beta" quietly talk to production.
for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_BACKEND_URL']) {
  if (prod[key] && beta[key].replace(/\/$/, '') === prod[key].replace(/\/$/, '')) {
    fail(`${key} in .env.beta.local is the production value. Use the beta one.`);
  }
}

console.log(`▸ Beta Studio on http://localhost:3001\n  backend  ${beta.NEXT_PUBLIC_BACKEND_URL}\n  supabase ${beta.NEXT_PUBLIC_SUPABASE_URL}\n`);
const child = spawn('npx', ['next', 'dev', '--port', '3001'], {
  stdio: 'inherit',
  env: { ...process.env, ...beta },
});
child.on('exit', code => process.exit(code ?? 0));
