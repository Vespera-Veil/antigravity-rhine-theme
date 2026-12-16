/**
 * Local zero-dependency preview server for agy-rhine-theme (v1.1.0).
 * Serves preview/index.html, src/*, assets/*, config.json, and GET /api/packs on 127.0.0.1.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 4188;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

const IMG_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function scanDirImages(dirPath, urlPrefix, outObj) {
  let count = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    for (const name of fs.readdirSync(dirPath)) {
      const ext = path.extname(name).toLowerCase();
      if (!IMG_EXTS.has(ext)) continue;
      const full = path.join(dirPath, name);
      if (fs.statSync(full).size <= 0) continue;
      const stem = path.basename(name, ext);
      outObj[stem] = urlPrefix + name;
      count++;
    }
  } catch (_) {}
  return count;
}

export function scanPackAssets(rootDir = ROOT) {
  const packsRoot = path.join(rootDir, 'assets', 'packs');
  const akRoot = path.join(packsRoot, 'arknights');
  const pack = {
    bgs: {},
    customBgs: [],
    factions: {},
    td: {},
    items: {},
    sprites: {},
    count: 0,
  };

  pack.count += scanDirImages(path.join(akRoot, 'bg'), 'arknights/bg/', pack.bgs);
  pack.count += scanDirImages(path.join(akRoot, 'factions'), 'arknights/factions/', pack.factions);
  pack.count += scanDirImages(path.join(akRoot, 'td'), 'arknights/td/', pack.td);
  pack.count += scanDirImages(path.join(akRoot, 'items'), 'arknights/items/', pack.items);
  pack.count += scanDirImages(path.join(akRoot, 'sprites'), 'arknights/sprites/', pack.sprites);

  try {
    const customDir = path.join(packsRoot, 'custom');
    if (fs.existsSync(customDir)) {
      for (const name of fs.readdirSync(customDir)) {
        const ext = path.extname(name).toLowerCase();
        if (!IMG_EXTS.has(ext)) continue;
        const full = path.join(customDir, name);
        if (fs.statSync(full).size > 0) {
          pack.customBgs.push('custom/' + name);
          pack.count++;
        }
      }
    }
  } catch (_) {}

  return pack;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/api/packs') {
    const body = JSON.stringify({
      packBaseUrl: '/assets/packs/',
      pack: scanPackAssets(ROOT),
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  const rel = urlPath === '/' ? 'preview/index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(full).pipe(res);
});

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  server.listen(PORT, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${PORT}/`;
    console.log(`[agy-rhine-theme] Preview server running at ${url}`);
    console.log('Press Ctrl+C to stop.');
    if (process.argv.includes('--open') && process.platform === 'win32') {
      exec(`start "" "${url}"`);
    }
  });
}
