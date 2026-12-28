// Kontaktni list modela: node tools/modeli/pregled.mjs <izlaz.jpg> "glb=zgrade.glb&cols=4&views=35,18;215,18" [stranica]
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { chromium } = createRequire(join(root, 'web/package.json'))('@playwright/test');
const [out, query = '', page = 'tools/modeli/pregled.html'] = process.argv.slice(2);
const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json' };
const server = createServer((req, res) => {
  const f = normalize(join(root, decodeURIComponent(req.url.split('?')[0])));
  if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': mime[f.split('.').pop()] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await browser.newPage({ viewport: { width: 800, height: 600 } });
  p.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
  p.on('pageerror', (e) => console.error(String(e)));
  await p.goto(`http://localhost:${server.address().port}/${page}?${query}`);
  await p.waitForFunction(() => document.title === 'gotovo', null, { timeout: 180000 });
  await p.locator('#out').screenshot({ path: out, type: 'jpeg', quality: 82 });
} finally { await browser.close(); server.close(); }
