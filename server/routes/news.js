import { Router } from 'express';
import site from '../../config/site.config.js';
import { publishedPosts, publishedPostCount, postBySlug } from '../db.js';
import { renderPostBody, esc, autoSummary } from '../util/markup.js';
import { shell, lostPage } from '../util/shell.js';
import { article } from '../seo.js';

const router = Router();

const dateText = (ts) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date(ts));

router.get('/api/news', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 10, 50);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    total: publishedPostCount(),
    items: publishedPosts(limit, offset).map((p) => ({
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      pinned: Boolean(p.pinned),
      date: p.created_at,
    })),
  });
});

router.get('/news', (req, res) => {
  const posts = publishedPosts(50, 0);

  const body = posts.length
    ? `<div class="news-list">${posts
        .map(
          (p) => `<article class="news-card">
            <p class="news-date"><time datetime="${new Date(p.created_at).toISOString()}">${dateText(p.created_at)}</time></p>
            <div>
              <h2 dir="auto"><a href="/news/${esc(p.slug)}">${esc(p.title)}</a></h2>
              ${p.summary ? `<p>${esc(p.summary)}</p>` : ''}
            </div>
            ${p.pinned ? '<span class="news-pin">Pinned</span>' : ''}
          </article>`
        )
        .join('')}</div>`
    : '<div class="blank"><h2>No news yet</h2><p>Updates about the site and the daily reward will appear here.</p></div>';

  res.send(
    shell({
      title: `News and Updates — ${site.brand.name}`,
      description: `Updates and announcements from ${site.brand.name}: new features, changes to the leaderboard and rewards, and notes on how the site measures speed and latency.`,
      active: 'news',
      path: '/news',
      crumbs: [{ name: 'News', path: '/news' }],
      main: `<div class="section-head">
          <h1>News</h1>
          <p>What changed on the site, and notes on how it measures.
            <a href="/news/feed.xml">Follow with RSS</a>.</p>
        </div>
        ${body}`,
    })
  );
});

router.get('/news/:slug', (req, res) => {
  const post = postBySlug(String(req.params.slug || ''));

  if (!post || !post.published) {
    return res.status(404).send(
      shell({
        title: `Not found — ${site.brand.name}`,
        description: 'That update does not exist.',
        active: 'news',
        path: req.path,
        noindex: true,
        main: lostPage({
          title: 'That update is not here',
          text: 'It may have been removed, or it is not published yet.',
          back: { href: '/news', label: 'All updates' },
        }),
      })
    );
  }

  const postPath = `/news/${encodeURIComponent(post.slug)}`;
  const description = post.summary || autoSummary(post.body) || `An update from ${site.brand.name}.`;
  res.send(
    shell({
      title: `${post.title} — ${site.brand.name}`,
      description,
      active: 'news',
      path: postPath,
      type: 'article',
      published: post.created_at,
      modified: post.updated_at,
      crumbs: [
        { name: 'News', path: '/news' },
        { name: post.title, path: postPath },
      ],
      jsonLd: [
        article({
          path: postPath,
          title: post.title,
          description,
          published: post.created_at,
          modified: post.updated_at,
        }),
      ],
      main: `<article class="legal-doc news-article">
          <h1 dir="auto">${esc(post.title)}</h1>
          <p class="news-date"><time datetime="${new Date(post.created_at).toISOString()}">${dateText(post.created_at)}</time>${
            post.updated_at > post.created_at + 60_000
              ? ` · updated <time datetime="${new Date(post.updated_at).toISOString()}">${dateText(post.updated_at)}</time>`
              : ''
          }</p>
          ${renderPostBody(post.body)}
          <p class="after-panel"><a href="/news">All updates</a></p>
        </article>`,
    })
  );
});

export default router;
