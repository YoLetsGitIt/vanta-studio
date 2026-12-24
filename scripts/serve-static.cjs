// Serves the static export (out/) for the browser tests: clean URLs (/a → a.html or
// a/index.html), no dependencies. node scripts/serve-static.cjs out 3019
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2] || 'out'), port = Number(process.argv[3] || 3019);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp4': 'video/mp4' };
http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  const hit = [file, `${file}.html`, path.join(file, 'index.html')].find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
  if (!hit) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': types[path.extname(hit)] || 'application/octet-stream' });
  fs.createReadStream(hit).pipe(res);
}).listen(port, () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
