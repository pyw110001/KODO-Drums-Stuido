/** Opt-in LAN preview for one local Studio API. No credentials are saved to disk. */
import { randomBytes, randomInt } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));
const gate = readFileSync(new URL('./lan-access.html', import.meta.url), 'utf8');
const isPrivate = ip => isIPv4(ip) && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip);
const apiRoutes = /^\/api\/(projects|themes|assets|renders|health|import|upload|trash)(\/|$)/;

export function selectNetwork(address, interfaces = networkInterfaces()) {
  const candidates = Object.values(interfaces).flat().filter(n =>
    n && n.family === 'IPv4' && !n.internal && isPrivate(n.address) && isIPv4(n.netmask));
  const selected = address ? candidates.find(n => n.address === address)
    : candidates.length === 1 ? candidates[0] : undefined;
  if (!selected) {
    throw new Error('Choose a private IPv4 address with pnpm studio:lan <IPv4>. Available: ' +
      (candidates.map(n => n.address).join(', ') || 'none'));
  }
  const mask = selected.netmask.split('.').map(Number);
  const local = selected.address.split('.').map(Number);
  return {
    host: selected.address,
    accepts: ip => isPrivate(ip) && ip.split('.').every((octet, i) => (Number(octet) & mask[i]) === (local[i] & mask[i])),
  };
}

// Only the temporary build uses relative chunks. Keep the link in the URL on
// refresh and when Studio switches projects. The API only sees canonical paths.
export async function serveStudio({ host, accepts, port, apiPort, outDir }) {
  const authority = host + ':' + port;
  const origin = 'http://' + authority;
  const entry = '/s/' + randomBytes(16).toString('hex');
  const pin = String(randomInt(10000000, 100000000));
  const html = readFileSync(join(outDir, 'index.html'), 'utf8')
    .replace('<html ', '<html data-studio-mount="' + entry + '" ')
    .replace(/(src|href)="\.\//g, '$1="' + entry + '/');
  const attempts = new Map();

  function handle(req, res, next) {
    const ip = req.socket.remoteAddress;
    const read = req.method === 'GET' || req.method === 'HEAD';
    const send = (status, body = '', type = 'text/plain') => {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body);
    };
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.headers.host !== authority || !accepts(ip)) return send(403);
    const path = req.url.split('?')[0];
    if (!path.startsWith('/') || path.includes('//') || path.includes('\\') ||
        /%(2e|2f|5c|00)/i.test(path) || path.split('/').includes('..')) return send(400);

    function login(status = 200, message = '') {
      // Preserve the same-origin form POST even in mobile webviews.
      res.setHeader('Referrer-Policy', 'same-origin');
      send(status, gate.replace('__ERROR__', message), 'text/html');
    }
    if (read && (path === '/' || path === '/index.html')) return login();
    if (path === '/favicon.ico') return send(204);
    if (req.headers.origin && req.headers.origin !== origin) return send(403);
    if (path === '/enter' && req.method === 'POST') {
      if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] ?? '')) return send(415);
      const now = Date.now();
      const recent = (attempts.get(ip) ?? []).filter(t => now - t < 60000);
      if (recent.length >= 6) return login(429, '尝试次数过多，请在一分钟后再试。');
      attempts.set(ip, [...recent, now]);
      let data = '', size = 0;
      req.on('data', chunk => {
        size += chunk.length;
        if (size <= 128) data += chunk;
      });
      req.on('end', () => {
        if (size > 128 || new URLSearchParams(data).get('code') !== pin) {
          return login(401, '访问码不正确，请重新输入。');
        }
        attempts.delete(ip);
        res.writeHead(303, { Location: entry + '/', 'Cache-Control': 'no-store' });
        res.end();
      });
      return;
    }
    if (read && (path === entry || path === entry + '/')) return send(200, html, 'text/html');
    if (!path.startsWith(entry + '/')) {
      if (read && /^\/s\/[^/]+\/?$/.test(path)) return login(200, '链接已失效，请输入本次启动的访问码。');
      return send(403);
    }
    const route = path.slice(entry.length);
    if (route.startsWith('/api/')) {
      // AI settings contain private keys. Never proxy the settings endpoint.
      if (!apiRoutes.test(route)) return send(403, '请在本机管理 AI 设置。');
      if (!read && req.headers.origin !== origin) return send(403);
      res.setHeader('Cache-Control', 'no-store');
    } else if (!read || !/^\/((assets|models|previews|sprites)\/|kodo\.svg$)/.test(route)) {
      return send(404);
    }
    delete req.headers.cookie;
    delete req.headers.authorization;
    delete req.headers.referer;
    req.url = req.url.slice(entry.length);
    next();
  }

  const server = await preview({
    configFile: false, envFile: false, root: web, publicDir: false, appType: 'mpa',
    build: { outDir },
    plugins: [{ name: 'studio-lan', configurePreviewServer(s) { s.middlewares.use(handle); } }],
    preview: {
      host, port, strictPort: true, open: false, cors: false,
      proxy: { '/api': { target: 'http://127.0.0.1:' + apiPort, changeOrigin: true, ws: false } },
    },
  });
  return { server, origin, link: origin + entry + '/', pin };
}

async function main() {
  const network = selectNetwork(process.argv[2]);
  const port = Number(process.env.KODO_LAN_PORT || 5174);
  const apiPort = Number(process.env.KODO_SERVER_PORT || 3080);
  if (![port, apiPort].every(p => Number.isInteger(p) && p > 0 && p <= 65535)) throw new Error('Invalid port');
  const api = await fetch('http://127.0.0.1:' + apiPort + '/api/health', {
    signal: AbortSignal.timeout(10000), redirect: 'error',
  }).then(r => r.json()).catch(() => null);
  if (api?.service !== '@kodo/server' || !api.ok) throw new Error('Start the local API first with pnpm dev:server');

  const outDir = mkdtempSync(join(tmpdir(), 'kodo-studio-lan-'));
  process.once('exit', () => rmSync(outDir, { recursive: true, force: true }));
  await build({ root: web, base: './', build: { outDir, emptyOutDir: false } });
  const { server, origin, link, pin } = await serveStudio({ ...network, apiPort, port, outDir });
  console.log('\nKODŌ Studio · 仅限可信局域网，持有链接或访问码的人可编辑工程。');
  console.log('直达链接  ' + link + '\n手动输入  ' + origin + '/    访问码  ' + pin);
  console.log('Ctrl+C 停止共享，本次链接和访问码随之失效。\n');
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => { server.httpServer.close(); server.httpServer.closeAllConnections(); });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
