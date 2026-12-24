// Files search engines and feed readers ask for: robots.txt, sitemap.xml and
// the news RSS feed. All URLs are absolute, built from SITE_URL.
import { Router } from 'express';
import site from '../../config/site.config.js';
import { publishedPosts } from '../db.js';
import { absUrl } from '../seo.js';
import { esc } from '../util/markup.js';
import { PAGES, pageModified } from './pages.js';
import { homeModified } from './home.js';

const router = Router();

const day = (ms) => new Date(ms).toISOString().slice(0, 10);

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /signin/',
      'Disallow: /pi-test.html',
      '',
      `Sitemap: ${absUrl('/sitemap.xml')}`,
      '',
    ].join('\n')
  );
});

export function sitemapEntries() {
  const entries = [{ loc: absUrl('/'), lastmod: homeModified(), changefreq: 'daily', priority: 1.0 }];

  for (const page of PAGES) {
    entries.push({
      loc: absUrl(page.path),
      lastmod: pageModified(page),
      changefreq: page.changefreq,
      priority: page.priority,
    });
  }

  const posts = publishedPosts(1000, 0);
  entries.push({
    loc: absUrl('/news'),
    lastmod: posts.length ? Math.max(...posts.map((p) => p.updated_at)) : null,
    changefreq: 'weekly',
    priority: 0.6,
  });
  for (const post of posts) {
    entries.push({
      loc: absUrl(`/news/${encodeURIComponent(post.slug)}`),
      lastmod: post.updated_at,
      changefreq: 'monthly',
      priority: post.pinned ? 0.6 : 0.5,
    });
  }
  return entries;
}

router.get('/sitemap.xml', (req, res) => {
  const body = sitemapEntries()
    .map(
      (e) => `  <url>
    <loc>${esc(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${day(e.lastmod)}</lastmod>` : ''}
    <changefreq>${e.changefreq}</changefreq>
    <priority>${Number(e.priority).toFixed(1)}</priority>
  </url>`
    )
    .join('\n');

  res.type('application/xml').set('Cache-Control', 'public, max-age=3600');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`);
});

router.get('/news/feed.xml', (req, res) => {
  const posts = publishedPosts(20, 0);
  const items = posts
    .map(
      (p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${esc(absUrl(`/news/${encodeURIComponent(p.slug)}`))}</link>
      <guid isPermaLink="true">${esc(absUrl(`/news/${encodeURIComponent(p.slug)}`))}</guid>
      <pubDate>${new Date(p.created_at).toUTCString()}</pubDate>${p.summary ? `\n      <description>${esc(p.summary)}</description>` : ''}
    </item>`
    )
    .join('\n');

  res.type('application/rss+xml').set('Cache-Control', 'public, max-age=600');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.brand.name)} — News</title>
    <link>${esc(absUrl('/news'))}</link>
    <atom:link href="${esc(absUrl('/news/feed.xml'))}" rel="self" type="application/rss+xml"/>
    <description>${esc(`Updates and announcements from ${site.brand.name}.`)}</description>
    <language>en</language>
${posts.length ? `    <lastBuildDate>${new Date(Math.max(...posts.map((p) => p.updated_at))).toUTCString()}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`);
});

export default router;
