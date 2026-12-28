// One definition of the site's header, navigation and footer, used by every
// rendered page and by the home page (public/index.html has markers that are
// filled from here), so the two cannot drift apart.
import site from '../config/site.config.js';
import { get as setting } from './settings.js';
import { esc } from './util/markup.js';

// `extra` links show in the mobile drawer and the footer but not in the
// desktop header row, which only has room for the core set.
export const NAV_GROUPS = [
  {
    label: 'Measure',
    items: [
      { href: '/#test', home: '#test', label: 'Speed test', id: 'home' },
      { href: '/#latency', home: '#latency', label: 'Latency', id: 'latency' },
    ],
  },
  {
    label: 'Results',
    items: [
      { href: '/account', label: 'My results', id: 'account' },
      { href: '/leaderboard', label: 'Leaderboard', id: 'leaderboard' },
      { href: '/stats', label: 'Statistics', id: 'stats' },
      { href: '/status', label: 'Service status', id: 'status', extra: true },
    ],
  },
  {
    label: 'Learn',
    items: [
      { href: '/guide', label: 'Guide &amp; FAQ', id: 'guide' },
      { href: '/requirements', label: 'Requirements', id: 'requirements', extra: true },
      { href: '/glossary', label: 'Glossary', id: 'glossary', extra: true },
      { href: '/pi-network', label: 'Pi Network', id: 'pi-network' },
    ],
  },
  {
    label: 'More',
    items: [
      { href: '/news', label: 'News', id: 'news' },
      { href: '/about', label: 'About', id: 'about', extra: true },
    ],
  },
];

export const icon = (name, cls = '') =>
  `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="/vendor/lucide/icons.svg#${name}"/></svg>`;

// The mark: a rising signal that ends in the dotted "i" of internet. It keeps its
// own colours in every theme, the same as the app icon.
let marks = 0;
export function brandMark() {
  // Each copy names its own gradient: one inside a hidden element does not paint.
  const id = `mark-${(marks = (marks + 1) % 1000)}`;
  return `<svg class="brand-mark" viewBox="0 0 512 512" aria-hidden="true">
        <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d55ff"/><stop offset="1" stop-color="#1a22c2"/></linearGradient></defs>
        <rect width="512" height="512" rx="116" fill="url(#${id})"/>
        <path class="bm-bar" fill="#7d95ff" d="M83.4 408A20 20 0 0 1 64.4 381.9L76.5 343.9A20 20 0 0 1 95.6 330L141.6 330A20 20 0 0 1 160.6 356.1L148.4 394.1A20 20 0 0 1 129.4 408Z"/>
        <path class="bm-bar" fill="#bccaff" d="M195.4 408A20 20 0 0 1 176.4 381.9L208.4 281.9A20 20 0 0 1 227.4 268L273.4 268A20 20 0 0 1 292.4 294.1L260.4 394.1A20 20 0 0 1 241.4 408Z"/>
        <path class="bm-bar" fill="#ffffff" d="M307.4 408A20 20 0 0 1 288.4 381.9L338.9 223.9A20 20 0 0 1 358 210L404 210A20 20 0 0 1 423 236.1L372.4 394.1A20 20 0 0 1 353.4 408Z"/>
        <circle class="bm-dot" fill="#ff7a4f" cx="410.7" cy="137" r="47"/>
      </svg>`;
}

export function navLinks({ active = '', onHome = false } = {}) {
  return NAV_GROUPS.map(
    (group) =>
      `<span class="nav-group">${group.label}</span>\n` +
      group.items
        .map((item) => {
          const href = onHome && item.home ? item.home : item.href;
          const current = item.id === active ? ' aria-current="page"' : '';
          const cls = item.extra ? ' class="nav-extra"' : '';
          return `<a href="${href}"${cls}${current}>${item.label}</a>`;
        })
        .join('\n')
  ).join('\n');
}

/** A message for every visitor, written in the admin panel. */
export function notice() {
  const text = String(setting('notice.text') || '').trim();
  if (!setting('notice.enabled') || !text) return '';
  const url = String(setting('notice.url') || '');
  const link = /^(https:\/\/|\/(?!\/))/.test(url)
    ? ` <a href="${esc(url)}">${esc(setting('notice.urlLabel') || 'Read more')}</a>`
    : '';
  return `<div class="site-notice" id="site-notice" data-tone="${esc(setting('notice.tone'))}" role="status">
  <span>${esc(text)}${link}</span>
  <button type="button" aria-label="Dismiss this message">${icon('x')}</button>
</div>`;
}

// Settings prefix and icon of each product, in the order they are shown.
const PROMO_PRODUCTS = [['esim', 'card-sim'], ['vpn', 'shield-check'], ['gift', 'gift']];

const promoOn = () => Boolean(setting('promo.enabled') && setting('promo.url') && setting('promo.name'));

/** The home page section that sends visitors to our other project. */
export function promo() {
  if (!promoOn()) return '';
  const products = PROMO_PRODUCTS.map(([key, mark]) => ({
    mark,
    name: setting(`promo.${key}Name`),
    text: setting(`promo.${key}Text`),
    url: setting(`promo.${key}Url`) || setting('promo.url'),
  })).filter((p) => p.name);
  return `<section class="section after-section" id="promo" aria-labelledby="promo-title">
  <div class="wrap">
    <div class="promo" data-rise>
      <div class="promo-copy">
        <h2 id="promo-title">${esc(setting('promo.title'))}</h2>
        <p>${esc(setting('promo.text'))}</p>
        <a class="btn btn-lg promo-btn" href="${esc(setting('promo.url'))}" target="_blank" rel="noopener">${esc(setting('promo.button'))}${icon('arrow-up-right')}<span class="sr-only"> (opens in a new tab)</span></a>
      </div>
      <svg class="promo-chart" viewBox="0 0 440 300" aria-hidden="true">
        <g class="pc-land">
          <path d="M34 232c8-24 40-30 62-16s34 20 28 40-32 32-56 28-42-28-34-52Z"/>
          <path d="M300-300V-10c-8 26 14 40 40 44s30 26 54 26 34 14 56 10H900V-300Z"/>
          <path d="M352 196c18-14 46-12 58 4s36 10 60 24H900V318H470c-40 0-88 8-104-10s-6-36-14-52-14-46 0-60Z"/>
          <path d="M176 26c14-10 36-6 40 8s-10 26-26 24-26-22-14-32Z"/>
        </g>
        <g class="pc-grid"><path d="M-900-75H900M-900 0H900M-900 75H900M-900 150H900M-900 225H900M-900 300H900M-900 375H900M-550-300V600M-440-300V600M-330-300V600M-220-300V600M-110-300V600M0-300V600M110-300V600M220-300V600M330-300V600M440-300V600M550-300V600"/></g>
        <path class="pc-route" d="M70 246C120 150 150 96 196 48"/>
        <path class="pc-route" d="M70 246C190 250 280 250 384 236"/>
        <path class="pc-route pc-main" d="M70 246C150 130 260 70 362 58"/>
        <g class="pc-port"><circle cx="196" cy="48" r="6"/><circle cx="384" cy="236" r="6"/><circle cx="362" cy="58" r="6"/></g>
        <g class="pc-signal"><path d="M350 42a17 17 0 0 1 24 0M342 33a29 29 0 0 1 40 0"/></g>
        <circle class="pc-home" cx="70" cy="246" r="9"/>
        <circle class="pc-boat" r="5.5"/>
      </svg>
      ${products.length ? `<ul class="promo-products">${products.map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${icon(p.mark)}<span><b>${esc(p.name)}</b><span>${esc(p.text)}</span></span>${icon('arrow-up-right', 'promo-go')}<span class="sr-only"> (opens in a new tab)</span></a></li>`).join('')}</ul>` : ''}
    </div>
  </div>
</section>`;
}

/** Attributes for <html>: the defaults chosen in the admin panel. */
export function htmlAttrs() {
  const theme = setting('appearance.defaultTheme');
  return (
    'lang="en" dir="ltr"' +
    (theme && theme !== 'system' ? ` data-default-theme="${esc(theme)}"` : '') +
    (setting('appearance.motion') === false ? ' data-motion="off"' : '')
  );
}

export function header({ active = '', onHome = false } = {}) {
  return `${notice()}
<header class="site-header" id="header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      ${brandMark()}
      <span class="brand-text">
        <span data-brand-name>${esc(site.brand.name)}</span>
        <span class="brand-sub">Speed &amp; latency</span>
      </span>
    </a>

    <nav class="nav" id="nav" aria-label="Main menu">
      <div class="nav-links">
${navLinks({ active, onHome })}
      </div>
      <div class="drawer-extra">
        <div class="drawer-account" id="drawer-account">
          <span class="pi-glyph avatar" aria-hidden="true">π</span>
          <div class="drawer-account-text">
            <b id="drawer-account-name">Not signed in</b>
            <span class="muted" id="drawer-account-note">Sign in with Pi to keep your history and enter the leaderboard.</span>
          </div>
          <button class="btn btn-primary btn-sm" id="drawer-signin" type="button">Sign in with Pi</button>
        </div>
        <div>
          <span class="drawer-label">Appearance</span>
          <div class="theme-grid" id="theme-grid"></div>
        </div>
        <a class="btn btn-ghost hidden" data-network-link href="#" target="_blank" rel="noopener noreferrer">
          <span class="pi-glyph" aria-hidden="true">π</span><span data-network-label>Other network</span>
        </a>
        <div class="drawer-legal">
          <a href="/legal/terms">Terms</a>
          <a href="/legal/privacy">Privacy</a>
        </div>
      </div>
    </nav>

    <div class="header-tools">
      <button class="btn btn-ghost btn-sm pi-btn" id="pi-auth" type="button">
        <span class="pi-glyph" aria-hidden="true">π</span><span id="pi-auth-label">Sign in</span>
      </button>
      <div class="theme-menu-wrap">
        <button class="icon-btn" id="theme-toggle" type="button"
                aria-label="Change theme" aria-haspopup="true" aria-expanded="false" aria-controls="theme-menu">
          <span class="trigger-swatch" id="trigger-swatch" aria-hidden="true"></span>
        </button>
        <div class="theme-menu" id="theme-menu" role="menu" aria-label="Theme" data-open="false"></div>
      </div>
      <button class="icon-btn burger" id="burger" type="button"
              aria-label="Open menu" aria-expanded="false" aria-controls="nav">
        <span class="burger-lines" aria-hidden="true"><i></i><i></i><i></i></span>
      </button>
    </div>
  </div>
  <span class="scroll-progress" id="scroll-progress" aria-hidden="true"></span>
</header>`;
}

export function footer({ onHome = false } = {}) {
  const a = (href, home) => (onHome && home ? home : href);
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <p class="footer-brand">${brandMark()}<span data-brand-name>${esc(site.brand.name)}</span></p>
        <p data-brand-tagline>${esc(setting('brand.tagline'))}</p>
        ${promoOn() ? `<p>Our other app: <a href="${esc(setting('promo.url'))}" target="_blank" rel="noopener">${esc(setting('promo.name'))}</a></p>` : ''}
      </div>
      <div>
        <h2>Measure</h2>
        <ul>
          <li><a href="${a('/#test', '#test')}">Speed test</a></li>
          <li><a href="${a('/#latency', '#latency')}">Latency and jitter</a></li>
          <li><a href="/account">My results</a></li>
          <li><a href="/leaderboard">Daily leaderboard</a></li>
          <li><a href="/stats">Statistics</a></li>
        </ul>
      </div>
      <div>
        <h2>Learn</h2>
        <ul>
          <li><a href="/guide">Fix slow internet</a></li>
          <li><a href="/guide#faq">Questions</a></li>
          <li><a href="/requirements">How much speed you need</a></li>
          <li><a href="/glossary">Glossary</a></li>
        </ul>
      </div>
      <div>
        <h2>Pi Network</h2>
        <ul>
          <li><a href="/pi-network">Using this app with Pi</a></li>
          <li><a href="/pi-network#rewards">Rewards</a></li>
          <li><a href="/pi-network#donations">Donations</a></li>
          <li class="hidden" data-network-block>
            <a data-network-link href="#" target="_blank" rel="noopener noreferrer"><span data-network-label>Open the Mainnet site</span></a>
          </li>
        </ul>
      </div>
      <div>
        <h2>Site</h2>
        <ul>
          <li><a href="/news">News</a></li>
          <li><a href="/status">Service status</a></li>
          <li><a href="/about">About and contact</a></li>
          <li><a href="/legal/terms">Terms</a></li>
          <li><a href="/legal/privacy">Privacy</a></li>
          <li><a href="https://github.com/pi-apps/PiOS/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Open-source license</a></li>
          <li class="hidden" id="footer-admin"><a href="/admin">Admin panel</a></li>
        </ul>
      </div>
    </div>

    <div class="footer-bottom">
      <span>The speed test runs on <a href="https://openspeedtest.com" rel="noopener" data-external>OpenSpeedTest</a>, which is free and open source.</span>
      <span>We do not store your IP address.</span>
      <span>Build <span id="build-stamp" class="num">–</span></span>
    </div>
  </div>
</footer>`;
}

/** The part of <head> that is the same everywhere. */
export function headAssets(script) {
  return `<link rel="preconnect" href="https://sdk.minepi.com" crossorigin>
<link rel="preload" href="/fonts/archivo-var.woff2" as="font" type="font/woff2" crossorigin>
<script src="/js/fx-preload.js"></script>
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/main.css">
<link rel="stylesheet" href="/css/content.css">
<link rel="stylesheet" href="/css/motion.css">
<script defer src="https://sdk.minepi.com/pi-sdk.js"></script>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${esc(site.brand.name)}">
<script type="module" src="${esc(script)}"></script>
<script defer src="/vendor/gsap/gsap.min.js"></script>
<script defer src="/vendor/gsap/ScrollTrigger.min.js"></script>
<script defer src="/vendor/gsap/SplitText.min.js"></script>
<script defer src="/vendor/lenis/lenis.min.js"></script>
<script type="module" src="/js/fx.js"></script>`;
}
