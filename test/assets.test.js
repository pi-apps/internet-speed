// Every release has its own file addresses, so a browser or CDN can never pair a
// new page with a stylesheet or script from the last one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'internet-speed-assets-'));
Object.assign(process.env, { DB_FILE: path.join(tmp, 'assets.db'), HASH_SALT: 'test-salt', GEO_PROVIDER: 'none', NODE_ENV: 'production' });

const express = (await import('express')).default;
const { db } = await import('../server/db.js');
const { BUILD, buildFiles, publicDir, staticPage, versioned } = await import('../server/assets.js');
const { brandMark } = await import('../server/site-nav.js');
const home = (await import('../server/routes/home.js')).default;
const pages = (await import('../server/routes/pages.js')).default;

let server;
let base;

before(async () => {
  const app = express();
  app.use(home);
  app.use(pages);
  app.use('/v/:build', buildFiles);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const own = (html) => [...html.matchAll(/(?:href|src)="(\/(?!\/)[^"#]*\.(?:css|js|svg|png|webmanifest)[^"#]*)/g)].map((m) => m[1]);

test('every page points at this build and every file it names exists', async () => {
  const seen = new Set();
  for (const url of ['/', '/guide', '/leaderboard', '/legal/privacy']) {
    const html = await (await fetch(base + url)).text();
    const files = own(html);
    assert.ok(files.length > 8, url);
    for (const f of files) {
      assert.ok(f.startsWith(`/v/${BUILD}/`) || f.endsWith(`?v=${BUILD}`), `${url} uses an address without a version: ${f}`);
      seen.add(f);
    }
  }
  for (const f of own(staticPage('admin/index.html')).concat(own(staticPage('signin/callback.html')))) seen.add(f);
  for (const f of seen) {
    if (f.startsWith('/v/')) assert.equal((await fetch(base + f)).status, 200, f);
    else assert.ok(fs.existsSync(path.join(publicDir, f.split('?')[0])), f);
  }
});

test('files of this build are kept for good, those of another build are not stored', async () => {
  const now = await fetch(`${base}/v/${BUILD}/css/main.css`);
  assert.match(now.headers.get('cache-control'), /immutable/);
  const old = await fetch(`${base}/v/00000000/js/app.js`);
  assert.equal(old.status, 200);
  assert.match(old.headers.get('cache-control'), /no-store/);
});

test('a missing file is not stored, and only the asset folders are served', async () => {
  for (const f of ['css/none.css', 'index.html', 'admin/index.html', '%2e%2e/package.json']) {
    const r = await fetch(`${base}/v/${BUILD}/${f}`);
    assert.equal(r.status, 404, f);
    assert.match(r.headers.get('cache-control'), /no-store/, f);
  }
});

test('addresses on other sites are left alone', () => {
  const html = '<a href="https://example.com/js/x.js"></a><link href="/js/x.js">';
  assert.equal(versioned(html), `<a href="https://example.com/js/x.js"></a><link href="/v/${BUILD}/js/x.js">`);
});

test('each copy of the logo has its own gradient id', () => {
  const id = (svg) => svg.match(/id="([^"]+)"/)[1];
  const [a, b] = [brandMark(), brandMark()];
  assert.notEqual(id(a), id(b));
  assert.ok(a.includes(`url(#${id(a)})`));
});
