import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

// Each build gets an id, baked into the pages and written to /version.json. An open tab
// compares the two (components/UpdateNotice.js) and offers a reload after a deploy, so
// nobody keeps using last week's Studio in a tab they never closed.
let sha = 'local';
try { sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git checkout */ }
const build = `${sha}-${Date.now().toString(36)}`;
try { writeFileSync(new URL('./public/version.json', import.meta.url), `${JSON.stringify({ build })}\n`); } catch { /* read-only checkout: no update notice */ }

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  env: { NEXT_PUBLIC_STUDIO_BUILD: build },
};

export default nextConfig;
