// Pages, metadata and discovery files: every public page renders with an
// absolute canonical URL and valid structured data, robots/sitemap/feed list
// the right things, and the home page's static navigation matches the shared
// definition.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'internet-speed-seo-'));
Object.assign(process.env, {
  DB_FILE: path.join(tmp, 'seo.db'),
  HASH_SALT: 'test-salt',
  GEO_PROVIDER: 'none',
  SITE_URL: 'https://speed.test/',
});

const express = (await import('express')).default;
const db = await import('../server/db.js');
const home = (await import('../server/routes/home.js')).default;
const discovery = (await import('../server/routes/discovery.js')).default;
const news = (await import('../server/routes/news.js')).default;
const pagesModule = await import('../server/routes/pages.js');
const { NAV_GROUPS } = await import('../server/site-nav.js');

let server;
let base;

before(async () => {
  db.createPost({ slug: 'hello-world', title: 'Hello <world>', summary: 'First post', body: 'Body', published: 1, pinned: 0, author: 'test' });
  db.createPost({ slug: 'draft-post', title: 'Draft', summary: '', body: 'Body', published: 0, pinned: 0, author: 'test' });

  const app = express();
  app.use(discovery);
  app.use(home);
  app.use(news);
  app.use(pagesModule.default);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  db.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const get = (p) => fetch(base + p, { redirect: 'manual' });

function jsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) =>
    JSON.parse(m[1])
  );
}

const PUBLIC_PAGES = ['/', ...pagesModule.PAGES.map((p) => p.path), '/news', '/news/hello-world'];

test('every public page has one absolute canonical, social tags and parseable JSON-LD', async () => {
  for (const p of PUBLIC_PAGES) {
    const res = await get(p);
    assert.equal(res.status, 200, p);
    const html = await res.text();

    const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
    assert.equal(canon.length, 1, `${p} canonical count`);
    assert.equal(canon[0], `https://speed.test${p}`, `${p} canonical`);

    assert.equal((html.match(/<title>/g) || []).length, 1, `${p} title`);
    // Posts use whatever summary the author wrote; site pages need a real one.
    const min = p.startsWith('/news/') ? 1 : 50;
    assert.match(html, new RegExp(`<meta name="description" content="[^"]{${min},}">`), `${p} description`);
    assert.match(html, /<meta property="og:image" content="https:\/\/speed\.test\/assets\/og-image\.png\?v=[0-9a-f]{8}">/, p);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/, p);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${p} should have exactly one h1`);

    const blocks = jsonLd(html);
    assert.ok(blocks.length >= 1, `${p} JSON-LD`);
    for (const b of blocks) assert.equal(b['@context'], 'https://schema.org');
  }
});

test('home page carries WebSite and WebApplication data and no stale hand-written tags', async () => {
  const html = await (await get('/')).text();
  const types = jsonLd(html).flatMap((b) => (b['@graph'] || [b]).map((n) => n['@type']));
  assert.ok(types.includes('WebSite'));
  assert.ok(types.includes('WebApplication'));
  assert.ok(!types.includes('FAQPage'), 'FAQ data belongs on the page that shows the questions');
  assert.equal((html.match(/property="og:title"/g) || []).length, 1);
});

test('guide FAQ structured data matches the visible questions', async () => {
  const html = await (await get('/guide')).text();
  const faq = jsonLd(html)[0]['@graph'].find((n) => n['@type'] === 'FAQPage');
  const visible = (html.match(/<details[^>]*data-group="faq"/g) || []).length;
  assert.ok(visible > 5);
  assert.equal(faq.mainEntity.length, visible);
  assert.ok(faq.mainEntity.every((q) => q.name && q.acceptedAnswer.text && !/<[a-z]/i.test(q.acceptedAnswer.text)));
});

test('news posts are escaped and marked up as articles with breadcrumbs', async () => {
  const html = await (await get('/news/hello-world')).text();
  assert.match(html, /<h1[^>]*>Hello &lt;world&gt;<\/h1>/);
  const graph = jsonLd(html)[0]['@graph'];
  assert.ok(graph.find((n) => n['@type'] === 'BlogPosting'));
  const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList');
  assert.deepEqual(crumbs.itemListElement.map((i) => i.item), [
    'https://speed.test/',
    'https://speed.test/news',
    'https://speed.test/news/hello-world',
  ]);
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.ok(!raw.includes('</'), 'JSON-LD must not contain a closing tag sequence');
});

test('a missing post is a noindexed 404', async () => {
  const res = await get('/news/nope');
  assert.equal(res.status, 404);
  assert.match(await res.text(), /<meta name="robots" content="noindex, follow">/);
});

test('robots.txt points at the sitemap and keeps private areas out', async () => {
  const txt = await (await get('/robots.txt')).text();
  assert.match(txt, /^Sitemap: https:\/\/speed\.test\/sitemap\.xml$/m);
  for (const p of ['/api/', '/admin', '/signin/']) assert.match(txt, new RegExp(`^Disallow: ${p}$`, 'm'));
});

test('sitemap lists every public page and only published posts', async () => {
  const res = await get('/sitemap.xml');
  assert.match(res.headers.get('content-type'), /xml/);
  const xml = await res.text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const p of PUBLIC_PAGES) assert.ok(locs.includes(`https://speed.test${p}`), `${p} missing from sitemap`);
  assert.ok(!locs.some((l) => l.includes('draft-post')));
  assert.equal(new Set(locs).size, locs.length, 'no duplicate URLs');
});

test('RSS feed is served (not taken for a post slug) and lists published posts', async () => {
  const res = await get('/news/feed.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /rss\+xml/);
  const xml = await res.text();
  assert.match(xml, /<title>Hello &lt;world&gt;<\/title>/);
  assert.ok(!xml.includes('draft-post'));
});

test('old static addresses redirect permanently to the clean URLs', async () => {
  for (const [from, to] of [
    ['/pages/about.html', '/about'],
    ['/pages/guide.html', '/guide'],
    ['/legal/terms.html', '/legal/terms'],
    ['/index.html', '/'],
  ]) {
    const res = await get(from);
    assert.equal(res.status, 301, from);
    assert.equal(new URL(res.headers.get('location'), base).pathname, to, from);
  }
});

test('the home page gets the shared header and footer, with section links in place', async () => {
  const html = await (await get('/')).text();
  assert.ok(!html.includes('<!--site:'), 'every marker is filled');
  const navBlock = html.match(/<div class="nav-links">([\s\S]*?)<\/div>/)[1];
  const labels = [...navBlock.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1].trim());
  assert.deepEqual(labels, NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label)));
  assert.match(navBlock, /href="#latency"/);
  for (const [, id] of html.matchAll(/href="#([a-z-]+)"/g)) assert.ok(html.includes(`id="${id}"`), `#${id} exists`);
});

test('the glossary page defines every term it shows', async () => {
  const html = await (await get('/glossary')).text();
  const set = jsonLd(html)[0]['@graph'].find((n) => n['@type'] === 'DefinedTermSet');
  const shown = (html.match(/class="glossary-term"/g) || []).length;
  assert.equal(set.hasDefinedTerm.length, shown);
  for (const t of set.hasDefinedTerm) assert.ok(html.includes(`id="${t.url.split('#')[1]}"`), t.name);
});
