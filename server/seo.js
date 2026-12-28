// Search-engine and social-preview metadata, built in one place so every page
// (static or rendered) gets the same canonical URL, Open Graph, Twitter card
// and JSON-LD treatment. Absolute URLs come from SITE_URL.
import site from '../config/site.config.js';
import { get as setting } from './settings.js';
import { esc } from './util/markup.js';
import { BUILD } from './assets.js';

export const OG_IMAGE = { path: '/assets/og-image.png', width: 1200, height: 630 };

export function siteUrl() {
  return String(site.brand.url || '').replace(/\/+$/, '');
}

export function absUrl(pathname = '/') {
  if (/^https?:\/\//i.test(pathname)) return pathname;
  return siteUrl() + (pathname.startsWith('/') ? pathname : '/' + pathname);
}

const json = (data) =>
  // `</` inside a JSON-LD block would close the script element early.
  JSON.stringify(data).replace(/</g, '\\u003c');

export function organization() {
  const email = setting('brand.email');
  const telegram = setting('brand.telegram');
  return {
    '@type': 'Organization',
    '@id': absUrl('/#organization'),
    name: site.brand.name,
    url: absUrl('/'),
    logo: absUrl('/assets/icon-512.png'),
    ...(email && !email.endsWith('@example.com') ? { email } : {}),
    ...(telegram && !/t\.me\/example$/.test(telegram) ? { sameAs: [telegram] } : {}),
  };
}

export function website() {
  return {
    '@type': 'WebSite',
    '@id': absUrl('/#website'),
    name: site.brand.name,
    url: absUrl('/'),
    description: site.brand.description,
    inLanguage: 'en',
    publisher: { '@id': absUrl('/#organization') },
  };
}

export function webApplication() {
  return {
    '@type': 'WebApplication',
    '@id': absUrl('/#app'),
    name: site.brand.name,
    url: absUrl('/'),
    description:
      'Free internet speed test with a latency, jitter and reachability check against major services. Works in any browser and inside the Pi Browser.',
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript and a modern web browser.',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: [
      'Download and upload speed test',
      'Latency to Google, Cloudflare, YouTube, GitHub and other services',
      'Jitter and failed-request rate',
      'Connection grade and suitability for gaming, video calls and streaming',
      'Result history and public statistics',
      'Sign in with Pi Network',
    ],
    publisher: { '@id': absUrl('/#organization') },
  };
}

export function breadcrumbs(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absUrl(item.path),
    })),
  };
}

export function faqPage(pairs) {
  return {
    '@type': 'FAQPage',
    mainEntity: pairs.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}

export function article({ path, title, description, published, modified }) {
  return {
    '@type': 'BlogPosting',
    headline: title.slice(0, 110),
    description,
    datePublished: new Date(published).toISOString(),
    dateModified: new Date(modified || published).toISOString(),
    mainEntityOfPage: absUrl(path),
    image: absUrl(OG_IMAGE.path),
    author: { '@id': absUrl('/#organization') },
    publisher: { '@id': absUrl('/#organization') },
  };
}

export function definedTermSet({ path, name, terms }) {
  return {
    '@type': 'DefinedTermSet',
    '@id': absUrl(path + '#terms'),
    name,
    url: absUrl(path),
    hasDefinedTerm: terms.map((t) => ({
      '@type': 'DefinedTerm',
      name: t.name,
      description: t.description,
      url: absUrl(`${path}#${t.id}`),
      inDefinedTermSet: absUrl(path + '#terms'),
    })),
  };
}

/**
 * The <head> tags for one page. `title` and `description` are the page's own;
 * `path` is its canonical path (no query string). `social` replaces the title
 * and description on link previews only.
 */
export function seoHead({
  title,
  description,
  path = '/',
  type = 'website',
  jsonLd = [],
  noindex = false,
  published = null,
  modified = null,
  social = {},
}) {
  const url = absUrl(path);
  // Link previews are cached for weeks by address, so a new picture needs a new one.
  const image = absUrl(`${OG_IMAGE.path}?v=${BUILD}`);
  const graph = jsonLd.filter(Boolean);
  const shareTitle = social.title || title;
  const shareText = social.description || description;

  const tags = [
    `<link rel="canonical" href="${esc(url)}">`,
    noindex
      ? '<meta name="robots" content="noindex, follow">'
      : '<meta name="robots" content="index, follow, max-image-preview:large">',
    `<meta property="og:site_name" content="${esc(site.brand.name)}">`,
    `<meta property="og:type" content="${esc(type)}">`,
    `<meta property="og:title" content="${esc(shareTitle)}">`,
    `<meta property="og:description" content="${esc(shareText)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    '<meta property="og:locale" content="en_US">',
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}">`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}">`,
    `<meta property="og:image:alt" content="${esc(site.brand.name)} — speed and latency test">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(shareTitle)}">`,
    `<meta name="twitter:description" content="${esc(shareText)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<link rel="alternate" type="application/rss+xml" title="${esc(site.brand.name)} news" href="${esc(absUrl('/news/feed.xml'))}">`,
  ];
  if (published) tags.push(`<meta property="article:published_time" content="${new Date(published).toISOString()}">`);
  if (modified) tags.push(`<meta property="article:modified_time" content="${new Date(modified).toISOString()}">`);
  if (graph.length) {
    tags.push(
      `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@graph': graph })}</script>`
    );
  }
  return tags.join('\n');
}

// Tags seoHead() owns. A static page may carry older hand-written versions of
// these; they are stripped so the generated set is the only one.
const OWNED = [
  /<link\s+rel="canonical"[^>]*>\s*/gi,
  /<meta\s+name="robots"[^>]*>\s*/gi,
  /<meta\s+property="(?:og|article):[^"]*"[^>]*>\s*/gi,
  /<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi,
];

export function readTitle(html) {
  const m = html.match(/<title>([\s\S]*?)<\/title>/i);
  return m ? decode(m[1].trim()) : site.brand.name;
}

export function readDescription(html) {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  return m ? decode(m[1]) : site.brand.description;
}

function decode(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Add the generated SEO block to a complete HTML document. */
export function injectSeo(html, meta) {
  let out = html;
  for (const re of OWNED) out = out.replace(re, '');
  const head = seoHead({
    ...meta,
    title: meta.title || readTitle(html),
    description: meta.description || readDescription(html),
  });
  return out.replace(/<\/head>/i, `${head}\n</head>`);
}

/** Visible FAQ (<details data-group="faq">) as question/answer pairs. */
export function faqFromHtml(html) {
  const pairs = [];
  const re = /<details[^>]*data-group="faq"[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let m;
  while ((m = re.exec(html))) {
    const q = plain(m[1]);
    const a = plain(m[2]);
    if (q && a) pairs.push({ q, a });
  }
  return pairs;
}

export function plain(html) {
  return decode(
    String(html)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
