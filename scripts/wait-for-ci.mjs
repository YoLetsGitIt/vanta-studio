// Waits for GitHub's tests on a commit and exits 0 only if they passed.
//   node scripts/wait-for-ci.mjs <workflow file> [commit]
// Reads GitHub with a read-only token from GITHUB_TOKEN (fine-grained: this repo,
// "Actions: Read"). Without one it stops the release and says how to set it up; set
// SKIP_CI_CHECK=1 to release anyway (only when GitHub itself is down).
import { execSync } from 'node:child_process';

const out = cmd => execSync(cmd, { encoding: 'utf8' }).trim();
const [workflow, shaArg] = process.argv.slice(2);
if (!workflow) { console.error('usage: wait-for-ci.mjs <workflow file> [commit]'); process.exit(2); }
const sha = out(`git rev-parse ${shaArg || 'HEAD'}`); // GitHub matches full commit ids only
const remote = out('git remote get-url origin');
const repo = remote.replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '');

if (process.env.SKIP_CI_CHECK === '1') {
  console.log('⚠ SKIP_CI_CHECK=1: releasing without waiting for the tests.');
  process.exit(0);
}
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error(`✗ Can't check the tests: GITHUB_TOKEN isn't set.
  Create a fine-grained token at https://github.com/settings/personal-access-tokens
  (repository access: ${repo}; permissions: Actions → Read), then add
  export GITHUB_TOKEN=… to ~/.zshrc and open a new terminal.`);
  process.exit(1);
}

const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/runs?head_sha=${sha}&per_page=5`;
const deadline = Date.now() + 40 * 60 * 1000;
let said = '';
const say = text => { if (text !== said) { console.log(text); said = text; } };

while (Date.now() < deadline) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    console.error(`✗ GitHub answered ${res.status} for ${repo}: ${(await res.text()).slice(0, 200)}`);
    process.exit(1);
  }
  const run = (await res.json()).workflow_runs?.[0];
  if (!run) say(`… waiting for the tests to start on ${sha.slice(0, 8)}`);
  else if (run.status !== 'completed') say(`… tests ${run.status} on ${sha.slice(0, 8)}: ${run.html_url}`);
  else if (run.conclusion === 'success') { console.log(`✓ Tests passed on ${sha.slice(0, 8)}`); process.exit(0); }
  else {
    console.error(`✗ Tests ${run.conclusion} on ${sha.slice(0, 8)}: ${run.html_url}\n  Not publishing. Fix them, push, and release again.`);
    process.exit(1);
  }
  await new Promise(r => setTimeout(r, 15000));
}
console.error('✗ The tests took over 40 minutes. Not publishing.');
process.exit(1);
