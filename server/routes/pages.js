// Content pages. Each is a fragment in server/views rendered into the shared
// layout (server/util/shell.js), so navigation, footer and SEO metadata are
// defined once.
import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import site from '../../config/site.config.js';
import { shell } from '../util/shell.js';
import { esc } from '../util/markup.js';
import { faqPage, faqFromHtml, definedTermSet } from '../seo.js';
import { GLOSSARY, ALL_TERMS } from '../content/glossary.js';
import { piNetworkPage } from '../content/pi-network.js';
import { leaderboardPage } from '../content/leaderboard.js';

const router = Router();
const here = path.dirname(fileURLToPath(import.meta.url));
const views = path.join(here, '..', 'views');
const brand = () => site.brand.name;

const cache = new Map();
function fragment(rel) {
  const file = path.join(views, rel);
  const { mtimeMs } = fs.statSync(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return hit;
  const entry = { html: fs.readFileSync(file, 'utf8'), mtimeMs };
  cache.set(file, entry);
  return entry;
}

const longDate = (ms) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(ms));

const faqLd = (html) => {
  const pairs = faqFromHtml(html);
  return pairs.length ? [faqPage(pairs)] : [];
};

// path → page definition. `changefreq`/`priority` feed the sitemap.
export const PAGES = [
  {
    path: '/leaderboard',
    render: leaderboardPage,
    source: '../content/leaderboard.js',
    title: () => `Daily Latency Leaderboard — ${brand()}`,
    description:
      'Who has the lowest latency today? Daily standings, past winners, the rules for qualifying and how the Pi reward is paid.',
    active: 'leaderboard',
    crumb: 'Leaderboard',
    script: '/js/leaderboard-page.js',
    changefreq: 'daily',
    priority: 0.7,
  },
  {
    path: '/status',
    view: 'pages/status.html',
    title: () => `Is It Down? Service Status for the Last 24 Hours — ${brand()}`,
    description:
      'How often Google, YouTube, Telegram, GitHub and other services answered in the last 24 hours, measured from real visitors, hour by hour.',
    active: 'status',
    crumb: 'Service status',
    script: '/js/status-page.js',
    changefreq: 'hourly',
    priority: 0.5,
  },
  {
    path: '/stats',
    view: 'pages/stats.html',
    title: () => `Internet Latency Statistics by Service and Provider — ${brand()}`,
    description:
      'Average latency to Google, Cloudflare, YouTube and other services across everyone who tests here, by hour of the day and by internet provider.',
    active: 'stats',
    crumb: 'Statistics',
    script: '/js/stats-page.js',
    changefreq: 'daily',
    priority: 0.7,
  },
  {
    path: '/requirements',
    view: 'pages/requirements.html',
    title: () => `How Much Internet Speed Do You Need? — ${brand()}`,
    description:
      'Enter your speed and see whether it covers video calls, HD and 4K streaming, online gaming and large downloads, with a download-time calculator.',
    active: 'requirements',
    crumb: 'Speed requirements',
    script: '/js/requirements-page.js',
    changefreq: 'monthly',
    priority: 0.7,
  },
  {
    path: '/guide',
    view: 'pages/guide.html',
    title: () => `Slow Internet? Troubleshooting Guide and FAQ — ${brand()}`,
    description:
      'Step-by-step fixes for slow internet, Wi-Fi problems and high latency, plus answers on Mbps vs MB/s, ping, jitter, VPNs and mobile tests.',
    active: 'guide',
    crumb: 'Guide & FAQ',
    jsonLd: faqLd,
    changefreq: 'monthly',
    priority: 0.8,
  },
  {
    path: '/glossary',
    render: renderGlossary,
    source: '../content/glossary.js',
    title: () => `Internet Speed Glossary: Latency, Jitter, Mbps and More — ${brand()}`,
    description:
      'Plain-language definitions of the terms behind every speed test: bandwidth, Mbps, latency, ping, jitter, packet loss, bufferbloat, DNS, peering and Wi-Fi bands.',
    active: 'glossary',
    crumb: 'Glossary',
    jsonLd: () => [definedTermSet({ path: '/glossary', name: 'Internet speed glossary', terms: ALL_TERMS })],
    changefreq: 'monthly',
    priority: 0.7,
  },
  {
    path: '/pi-network',
    render: piNetworkPage,
    source: '../content/pi-network.js',
    title: () => `Speed Test App for Pi Network: Sign-in, Leaderboard and Rewards — ${brand()}`,
    description:
      'How this speed and latency test works with Pi Network: signing in from the Pi Browser, what you share, the daily leaderboard, rewards, donations and Testnet vs Mainnet.',
    active: 'pi-network',
    crumb: 'Pi Network',
    jsonLd: faqLd,
    changefreq: 'weekly',
    priority: 0.8,
  },
  {
    path: '/about',
    view: 'pages/about.html',
    title: () => `About and Contact — ${brand()}`,
    description:
      'How this speed test measures download, upload and latency, who runs it, and how to report a bug or suggest a service to test.',
    active: 'about',
    crumb: 'About',
    changefreq: 'yearly',
    priority: 0.4,
  },
  {
    path: '/legal/terms',
    view: 'legal/terms.html',
    title: () => `Terms of Service — ${brand()}`,
    description: () =>
      `The terms that apply when you use ${brand()}: what the service does, what it does not promise, and the rules around donations and rewards.`,
    crumb: 'Terms of Service',
    script: '/js/legal.js',
    mainClass: 'wrap legal',
    mainId: 'doc',
    legal: true,
    updated: '2026-12-28',
    changefreq: 'yearly',
    priority: 0.2,
  },
  {
    path: '/legal/privacy',
    view: 'legal/privacy.html',
    title: () => `Privacy Policy — ${brand()}`,
    description: () => `Exactly what ${brand()} stores, what it does not, how long it keeps it, and how to delete it.`,
    crumb: 'Privacy Policy',
    script: '/js/legal.js',
    mainClass: 'wrap legal',
    mainId: 'doc',
    legal: true,
    updated: '2026-12-28',
    changefreq: 'yearly',
    priority: 0.2,
  },
];

// Personal, so it is served like the others but never listed or indexed.
const ACCOUNT = {
  path: '/account',
  view: 'pages/account.html',
  title: () => `My Results — ${brand()}`,
  description: 'Your saved latency runs, how they compare with everyone else, and your connection details.',
  active: 'account',
  crumb: 'My results',
  script: '/js/account-page.js',
  noindex: true,
};

/** Last time a page's content changed, for the sitemap. */
export function pageModified(page) {
  // The legal pages state their own date: a file's time changes on every deploy.
  if (page.updated) return Date.parse(page.updated);
  try {
    if (page.view) return fragment(page.view).mtimeMs;
    if (page.source) return fs.statSync(path.join(here, page.source)).mtimeMs;
  } catch {
  }
  return null;
}

export function renderPage(page) {
  let html;
  if (page.render) {
    html = page.render();
  } else {
    const frag = fragment(page.view);
    html = frag.html;
    if (page.updated) html = html.replace('<b id="updated">—</b>', `<b id="updated">${longDate(Date.parse(page.updated))}</b>`);
  }

  return shell({
    title: page.title(),
    description: typeof page.description === 'function' ? page.description() : page.description,
    path: page.path,
    active: page.active || '',
    script: page.script || '/js/site.js',
    mainClass: page.mainClass,
    mainId: page.mainId,
    noindex: Boolean(page.noindex),
    crumbs: [{ name: page.crumb, path: page.path }],
    jsonLd: page.jsonLd ? page.jsonLd(html) : [],
    main: html,
  });
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function renderGlossary() {
  return `<div class="section-head">
    <h1>Internet speed glossary</h1>
    <p>Every word a speed test throws at you, in a sentence or two.</p>
  </div>

  <div class="glossary-tools">
    <label class="field glossary-filter">
      <span>Filter terms</span>
      <input type="search" id="glossary-filter" placeholder="e.g. jitter" autocomplete="off" aria-controls="glossary">
    </label>
    <nav class="glossary-toc" aria-label="Glossary sections">
      ${GLOSSARY.map((g) => `<a href="#${slug(g.group)}">${esc(g.group)}</a>`).join('')}
    </nav>
  </div>

  <div id="glossary">
  ${GLOSSARY.map(
    (g) => `<section class="glossary-group" aria-labelledby="${slug(g.group)}">
    <h2 class="section-sub" id="${slug(g.group)}">${esc(g.group)}</h2>
    <dl class="glossary">
      ${g.terms
        .map(
          (t) => `<div class="glossary-term" id="${esc(t.id)}">
        <dt><a href="#${esc(t.id)}">${esc(t.name)}</a></dt>
        <dd>${esc(t.description)}</dd>
      </div>`
        )
        .join('\n      ')}
    </dl>
  </section>`
  ).join('\n  ')}
  </div>
  <p class="glossary-empty muted hidden" id="glossary-empty" role="status">No term matches that filter.</p>

  <div class="card cta-card">
    <div>
      <h2 class="h3">Now see your own</h2>
      <p>Download, upload, latency and jitter, in under a minute.</p>
    </div>
    <a class="btn btn-primary" href="/#test">Start the test</a>
  </div>`;
}

router.get('/latency', (req, res) => res.redirect(301, '/#latency'));

// Earlier versions served these pages as static files at *.html addresses.
router.get(/^\/pages\/([a-z-]+)\.html$/, (req, res) => res.redirect(301, `/${req.params[0]}`));
router.get(/^\/legal\/(terms|privacy)\.html$/, (req, res) => res.redirect(301, `/legal/${req.params[0]}`));

for (const page of [...PAGES, ACCOUNT]) {
  router.get(page.path, (req, res) => {
    res.set({
      'Cache-Control': 'no-store, must-revalidate',
      'CDN-Cache-Control': 'no-store',
    });
    res.type('html').send(renderPage(page));
  });
}

export default router;
