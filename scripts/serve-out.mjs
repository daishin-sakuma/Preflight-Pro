// Serves the static export (out/) the way the deployment does: clean URLs
// (/licenses -> licenses.html) and the response headers from vercel.json, so
// the Content-Security-Policy can be exercised locally.
//   npm run build && npm start            (PORT=3000 by default)
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out');
const port = Number(process.env.PORT) || 3000;

if (!existsSync(join(outDir, 'index.html'))) {
  console.error('out/index.html not found — run `npm run build` first.');
  process.exit(1);
}

// vercel.json header rules; only the catch-all source used by this project
// ("/(.*)") is understood here
const rules = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers ?? [];
const globalHeaders = rules
  .filter((r) => r.source === '/(.*)')
  .flatMap((r) => r.headers.map((h) => [h.key, h.value]));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.map': 'application/json',
};

const resolveFile = (urlPath) => {
  let rel;
  try { rel = normalize(decodeURIComponent(urlPath)); } catch { return null; }
  const abs = join(outDir, rel);
  if (abs !== outDir && !abs.startsWith(outDir + sep)) return null;   // stay inside out/
  const candidates = [abs, `${abs}.html`, join(abs, 'index.html')];
  return candidates.find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
};

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  let file = resolveFile(path);
  let status = 200;
  if (!file) { file = join(outDir, '404.html'); status = 404; }
  for (const [k, v] of globalHeaders) res.setHeader(k, v);
  if (!existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
  res.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(port, () => {
  console.log(`Serving out/ at http://localhost:${port}`);
});
