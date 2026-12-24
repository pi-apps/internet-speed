// Shared start-up for every content page: theme, navigation, brand text,
// Pi sign-in and small page helpers. Page-specific modules import `ready`
// to wait for the configuration instead of fetching it again.
import { $, $$, api } from './util.js';
import { initTheme } from './theme.js';
import { initPi, signIn, signOut, messageFor } from './pi.js';
import { initShell, applyBrand, applyNetworkLinks, bindAuthButtons, initExternalLinks, revealAdminLink } from './shell.js';

async function boot() {
  initTheme();
  initShell();
  initGlossaryFilter();
  initFaqGroup();
  initDocNav();

  const cfg = await api('/api/config').catch(() => null);
  if (!cfg) return null;

  applyBrand(cfg);
  applyNetworkLinks(cfg);
  const stamp = $('#build-stamp');
  if (stamp && cfg.build) stamp.textContent = cfg.build;

  await initPi(cfg);
  bindAuthButtons({ signIn, signOut, messageFor });
  initExternalLinks(cfg);
  revealAdminLink();
  return cfg;
}

// Only one FAQ answer open at a time, as on the home page.
function initFaqGroup() {
  const group = $$('.acc[data-group="faq"]');
  group.forEach((d) =>
    d.addEventListener('toggle', () => {
      if (d.open) group.forEach((o) => o !== d && (o.open = false));
    })
  );
}

// Marks where you are in a long page's contents list.
function initDocNav() {
  const links = new Map($$('.doc-nav a').map((a) => [a.hash.slice(1), a]));
  if (!links.size) return;
  const seen = new IntersectionObserver(
    (entries) => {
      const hit = entries.find((e) => e.isIntersecting);
      if (!hit) return;
      links.forEach((a, id) => (id === hit.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    },
    { rootMargin: '-20% 0px -65% 0px' }
  );
  links.forEach((_, id) => document.getElementById(id) && seen.observe(document.getElementById(id)));
}

function initGlossaryFilter() {
  const input = $('#glossary-filter');
  if (!input) return;
  const terms = $$('.glossary-term');
  const groups = $$('.glossary-group');
  const empty = $('#glossary-empty');

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    terms.forEach((t) => {
      const hit = !q || t.textContent.toLowerCase().includes(q);
      t.hidden = !hit;
      if (hit) shown += 1;
    });
    groups.forEach((g) => (g.hidden = !$$('.glossary-term', g).some((t) => !t.hidden)));
    empty?.classList.toggle('hidden', shown > 0);
  });
}

export const ready = boot();
