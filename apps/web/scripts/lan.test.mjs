import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { selectNetwork, serveStudio } from './lan.mjs';

test('LAN launcher selects one private adapter and checks its actual subnet', () => {
  const nic = { family: 'IPv4', address: '10.43.8.130', netmask: '255.255.255.128' };
  const adapters = { ethernet: [nic], wifi: [{ ...nic, address: '172.20.0.2' }] };
  assert.throws(() => selectNetwork(undefined, adapters));
  assert.throws(() => selectNetwork('0.0.0.0', adapters));
  assert.throws(() => selectNetwork(undefined, { test: [{ ...nic, address: '203.0.113.1' }] }));
  const { host, accepts } = selectNetwork(nic.address, adapters);
  assert.equal(host, nic.address);
  assert.ok(accepts('10.43.8.132'));
  assert.ok(!accepts('10.43.8.127'));
  assert.ok(!accepts('172.20.0.2'));
  assert.ok(!accepts('127.0.0.1'));
});

test('Studio link works without cookies and keeps settings and local paths private', async t => {
  const host = '127.0.0.1';
  const outDir = mkdtempSync(join(tmpdir(), 'kodo-lan-test-'));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  writeFileSync(join(outDir, 'index.html'), '<html lang="zh"><script src="./assets/client.js"></script></html>');
  mkdirSync(join(outDir, 'assets'));
  writeFileSync(join(outDir, 'assets/client.js'), '/* Studio */');

  // Never use the user's API, database or network interface in a test.
  const received = [];
  const api = createServer((req, res) => {
    received.push({ path: req.url, method: req.method, cookie: req.headers.cookie, referrer: req.headers.referer });
    res.end('ok');
  });
  api.listen(0, host);
  await once(api, 'listening');
  t.after(() => api.close());
  const probe = createServer().listen(0, host);
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const { server, origin, link, pin } = await serveStudio({
    host, port, apiPort: api.address().port, accepts: addr => addr === host, outDir,
  });
  t.after(() => server.close());
  const entry = new URL(link).pathname;
  const form = await fetch(origin);
  assert.equal(form.status, 200);
  const content = await form.text();
  assert.ok(content.includes('name="code"') && !content.includes(pin) && !content.includes(entry));
  const login = code => fetch(origin + '/enter', {
    method: 'POST', headers: { origin }, body: new URLSearchParams({ code }), redirect: 'manual',
  });
  const ok = await login(pin);
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), entry);
  for (const url of [link, link.slice(0, -1), link + '?project=demo#stage']) {
    const landing = await fetch(url, { redirect: 'manual' });
    assert.equal(landing.status, 200);
    assert.equal(landing.headers.get('set-cookie'), null);
    assert.equal(landing.headers.get('referrer-policy'), 'no-referrer');
    const page = await landing.text();
    assert.ok(page.includes('data-studio-mount="' + entry.slice(0, -1) + '"'));
    assert.ok(page.includes('src="' + entry + 'assets/client.js"'));
  }
  assert.equal(await (await fetch(link + 'assets/client.js')).text(), '/* Studio */');
  for (const url of [origin + '/api/projects', origin + '/assets/client.js', link + 'api/settings/ai']) {
    assert.equal((await fetch(url)).status, 403);
  }
  const edit = from => fetch(link + 'api/projects/example', {
    method: 'PUT', headers: { origin: from, referer: link, cookie: 'test=value' }, body: '{}',
  });
  assert.equal((await edit('https://example.org')).status, 403);
  assert.equal(received.length, 0);
  assert.equal((await edit(origin)).status, 200);
  assert.equal((await fetch(link + 'api/projects?view=summary')).status, 200);
  assert.deepEqual(received, [
    { method: 'PUT', path: '/api/projects/example', cookie: undefined, referrer: undefined },
    { method: 'GET', path: '/api/projects?view=summary', cookie: undefined, referrer: undefined },
  ]);
  for (let i = 0; i < 6; i++) assert.equal((await login('00000000')).status, 401);
  assert.equal((await login('00000000')).status, 429);
});
