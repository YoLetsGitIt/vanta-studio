#!/usr/bin/env node
// One-step release of studio.vanta.tattoo:
//   npm run release -- "What changed"
//
// 1. Commits your changes with that message.
// 2. Catches up with anything newer on GitHub (stops if it can't merge cleanly).
// 3. Checks the live site was last deployed from code you have, so you can't
//    overwrite someone else's deploy by accident.
// 4. Builds, pushes to main, and publishes to GitHub Pages in add-only mode
//    (-a), which keeps the live pages that aren't in this code (signup, demos).
// 5. Waits until the live site serves the new build.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { builtPages, stalePages } from './release-check.mjs';

const SITE = 'https://studio.vanta.tattoo';

const run = (cmd, opts = {}) => execSync(cmd, { stdio: 'inherit', ...opts });
const out = cmd => execSync(cmd, { encoding: 'utf8' }).trim();
const step = text => console.log(`\n▸ ${text}`);
function fail(text) {
  console.error(`\n✗ ${text}`);
  process.exit(1);
}
async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

const message = process.argv.slice(2).join(' ').trim();

// ── Where are we ────────────────────────────────────────────────────────────
try { out('git rev-parse --is-inside-work-tree'); } catch { fail('Run this from the vanta-studio folder.'); }
if (out('git rev-parse --abbrev-ref HEAD') === 'staging') fail('You are on the staging branch. Merge staging into main and release from main; staging is tested with `npm run dev:staging`.');
if (!existsSync('.env.local')) fail('.env.local is missing. Copy it from the main vanta-studio folder first; the build needs it.');

// ── 1. Commit ───────────────────────────────────────────────────────────────
// node_modules can be a symlink in a worktree, which .gitignore's "node_modules/" doesn't cover.
const changes = out("git status --porcelain -- . ':!node_modules'");
if (changes) {
  if (!message) fail('You have changes. Say what changed:  npm run release -- "Wider booking panel"');
  step('Committing your changes');
  console.log(changes);
  run("git add -A -- . ':!node_modules'");
  run(`git commit -q -m ${JSON.stringify(message)}`);
}

// ── 2. Catch up with GitHub ─────────────────────────────────────────────────
step('Checking GitHub for newer changes');
run('git fetch -q origin main gh-pages');
const behind = Number(out('git rev-list --count HEAD..origin/main'));
if (behind > 0) {
  console.log(`  ${behind} newer commit(s) on GitHub; adding them under yours.`);
  try { run('git rebase -q origin/main'); }
  catch {
    try { run('git rebase --abort', { stdio: 'ignore' }); } catch { /* nothing to abort */ }
    fail('Your changes clash with newer changes on GitHub. Nothing was published. Ask Claude to merge them.');
  }
}

// ── 3. Is the live site from code we have? ──────────────────────────────────
const lastDeploy = out('git log -1 --format=%s origin/gh-pages');
const deployedSha = lastDeploy.match(/[Dd]eploy ([0-9a-f]{7,40})/)?.[1]; // also "Redeploy <sha>" nudges
const known = deployedSha && (() => { try { run(`git merge-base --is-ancestor ${deployedSha} HEAD`, { stdio: 'ignore' }); return true; } catch { return false; } })();
if (!known) {
  console.log(`\n⚠ The live site's last deploy was: "${lastDeploy}"`);
  console.log('  That build is not part of your code, so publishing may undo someone else\'s work.');
  if (!(await confirm('Publish anyway?'))) fail('Stopped. Nothing was published.');
}
if (deployedSha && out('git rev-parse HEAD').startsWith(deployedSha) && !changes) {
  console.log('\n✓ Nothing new: the live site already runs this code.');
  process.exit(0);
}

// ── 3b. What's new ──────────────────────────────────────────────────────────
// Studios see a "What's new" dialog for each release note in lib/whatsNew.js. A release
// with nothing for studios to notice can go without one, but say so.
if (known) {
  let noted = true;
  try { run(`git diff --quiet ${deployedSha} HEAD -- lib/whatsNew.js`, { stdio: 'ignore' }); noted = false; } catch { /* changed */ }
  if (!noted) {
    console.log('\n⚠ No new "What\'s new" note in lib/whatsNew.js since the last deploy, so studios won\'t be told about this release.');
    if (!(await confirm('Publish without one?'))) fail('Stopped. Add an entry to RELEASES in lib/whatsNew.js and release again.');
  }
}

// Each note carries Vanta Studio's version ("Version 1.2 · 11 December 2026"): the newest
// must have one, and no two notes may share one.
{
  const versions = [...readFileSync('lib/whatsNew.js', 'utf8').matchAll(/^\s*version:\s*'([^']+)'/gm)].map(m => m[1]);
  const topHasVersion = /RELEASES = \[\s*\{\s*id:\s*'[^']+',\s*version:/.test(readFileSync('lib/whatsNew.js', 'utf8'));
  if (!topHasVersion) fail('The newest entry in lib/whatsNew.js needs a version (the next one after the last, e.g. 1.2).');
  const dup = versions.find((v, i) => versions.indexOf(v) !== i);
  if (dup) fail(`Version ${dup} is used twice in lib/whatsNew.js. Give the newest entry the next version.`);
}

// ── 4. Build, push, publish ─────────────────────────────────────────────────
step('Building');
run('npx next build');
run('node scripts/prepare-static-routes.mjs');
writeFileSync('out/.nojekyll', '');

const sha = out('git rev-parse --short HEAD');
const subject = out('git log -1 --format=%s');
step('Pushing to GitHub (main)');
run('git push -q origin HEAD:main');

// Publish only what GitHub's tests passed (.github/workflows/tests.yml runs on every
// push to main): unit tests, the build and the browser tests.
step('Waiting for the tests on GitHub');
try { run(`node scripts/wait-for-ci.mjs tests.yml ${out('git rev-parse HEAD')}`); }
catch { fail('Not published: the tests didn’t pass (main is pushed; the live site is unchanged).'); }

step('Publishing to studio.vanta.tattoo');
run(`npx gh-pages -d out -t -a -m ${JSON.stringify(`Deploy ${sha}: ${subject}`)}`);

// ── 5. Wait for it to go live ───────────────────────────────────────────────
// Every published page is checked, with every script and stylesheet it loads (see
// release-check.mjs): a page that didn't change, or a change inside a shared chunk,
// would otherwise pass while GitHub Pages still serves the old build. GitHub Pages
// sometimes stalls; if pages are still stale after 2 minutes, publish a small marker
// file to make it rebuild (this has unstuck it every time so far).
step('Waiting for the live site to update');
const pages = builtPages('out');
const assetCount = new Set(pages.flatMap(p => p.assets)).size;
let nudged = false;
let stale = [];
for (let i = 0; i < 24; i++) {
  stale = await stalePages(SITE, pages);
  if (!stale.length) {
    console.log(`\n✓ Live: ${sha} "${subject}" (all ${pages.length} pages and ${assetCount} scripts and stylesheets checked). Hard-refresh (Cmd + Shift + R) to see it.`);
    process.exit(0);
  }
  if (i === 8 && !nudged) {
    console.log(`  Still old after 2 minutes (${stale.map(p => p.url).join(', ')}). Nudging GitHub Pages to rebuild…`);
    writeFileSync('out/deploy-marker.txt', `redeploy ${sha} ${new Date().toISOString()}\n`);
    run(`npx gh-pages -d out -t -a -m ${JSON.stringify(`Redeploy ${sha} (Pages build stalled)`)}`);
    nudged = true;
  }
  await new Promise(r => setTimeout(r, 15000));
}
console.log('\n⚠ Published, but these pages still show the old build after 6 minutes:');
for (const { url, missing } of stale) console.log(`  ${url}  (waiting for ${missing.slice(0, 2).join(', ')}${missing.length > 2 ? ` and ${missing.length - 2} more` : ''})`);
console.log('  Wait a few minutes and hard-refresh, or ask Claude to check the deploy.');
process.exit(1);
