// The layout every server-rendered page shares: head (with SEO metadata),
// header, breadcrumbs and footer. Pages pass only their own content.
import { esc } from './markup.js';
import { seoHead, breadcrumbs as breadcrumbLd } from '../seo.js';
import { header, footer, headAssets, htmlAttrs } from '../site-nav.js';

export function shell({
  title,
  description,
  main,
  active = '',
  path = '/',
  script = '/js/site.js',
  mainClass = 'wrap section',
  mainId = 'main',
  crumbs = null,
  jsonLd = [],
  type = 'website',
  noindex = false,
  published = null,
  modified = null,
}) {
  const trail = crumbs && crumbs.length ? [{ name: 'Home', path: '/' }, ...crumbs] : null;
  const graph = [...jsonLd, trail ? breadcrumbLd(trail) : null];

  return `<!doctype html>
<html ${htmlAttrs()}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#fdfefe">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="dark light">
${seoHead({ title, description, path, type, jsonLd: graph, noindex, published, modified })}
${headAssets(script)}
</head>
<body>
<a class="skip" href="#${esc(mainId)}">Skip to the content</a>
${header({ active })}

<main class="${esc(mainClass)}" id="${esc(mainId)}">
${trail ? breadcrumbNav(trail) : ''}
${main}
</main>

${footer()}

<div class="toasts" id="toasts" aria-live="polite"></div>
</body>
</html>`;
}

function breadcrumbNav(trail) {
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${trail
    .map((c, i) =>
      i === trail.length - 1
        ? `<li><span aria-current="page">${esc(c.name)}</span></li>`
        : `<li><a href="${esc(c.path)}">${esc(c.name)}</a></li>`
    )
    .join('')}</ol></nav>`;
}

/** Body of a 404: the range chart with nothing on it. */
export function lostPage({ title, text, back = { href: '/', label: 'Back to the speed test' } }) {
  const ring = (r, i) => `<circle cx="160" cy="160" r="${r}" class="rg-water rg-water-${i}"/>`;
  return `<div class="lost">
    <div>
      <h1>${esc(title)}</h1>
      <p>${esc(text)}</p>
      <div class="button-row">
        <a class="btn btn-primary" href="${esc(back.href)}">${esc(back.label)}</a>
        <a class="btn btn-ghost" href="/guide">Guide</a>
        <a class="btn btn-ghost" href="/news">News</a>
      </div>
    </div>
    <svg viewBox="0 0 320 320" aria-hidden="true">
      ${[150, 120, 90, 60, 32].map(ring).join('')}
      <path d="M160 160 L252 74" class="lost-course"/>
      <circle cx="252" cy="74" r="7" class="lost-end"/>
      <g class="rg-you" transform="translate(160 160)"><path d="M-15 3C-17-5-10-9-6-13C-1-18 6-14 9-9C13-6 18-3 15 4C13 10 8 9 4 13C0 17-6 14-8 10C-10 7-14 8-15 3Z"/></g>
    </svg>
  </div>`;
}
