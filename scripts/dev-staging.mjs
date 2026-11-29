#!/usr/bin/env node
// Run Studio locally against the staging backend (Supabase is shared with production):
//   npm run dev:staging
//
// Settings come from .env.staging.local (copy .env.staging.example). They override
// .env.local. Staging shares production's Supabase project; only the backend differs.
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

if (!existsSync('.env.staging.local')) fail('.env.staging.local is missing. Copy .env.staging.example and fill in the staging values.');
const staging = readEnv('.env.staging.local');
const prod = readEnv('.env.local');

const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_BACKEND_URL'];
const missing = required.filter(k => !staging[k]);
if (missing.length) fail(`.env.staging.local is missing ${missing.join(', ')}.`);

// Staging must run against the staging backend, or it isn't testing staging code.
const strip = url => url.replace(/\/$/, '');
if (prod.NEXT_PUBLIC_BACKEND_URL && strip(staging.NEXT_PUBLIC_BACKEND_URL) === strip(prod.NEXT_PUBLIC_BACKEND_URL)) {
  fail('NEXT_PUBLIC_BACKEND_URL in .env.staging.local is the production backend. Use the staging one.');
}

console.log(`▸ Staging Studio on http://localhost:3001\n  backend  ${staging.NEXT_PUBLIC_BACKEND_URL}\n  supabase ${staging.NEXT_PUBLIC_SUPABASE_URL}\n`);
const child = spawn('npx', ['next', 'dev', '--port', '3001'], {
  stdio: 'inherit',
  env: { ...process.env, ...staging },
});
child.on('exit', code => process.exit(code ?? 0));
