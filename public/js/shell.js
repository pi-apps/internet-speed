import { $, $$, api, toast } from './util.js';
import { pi } from './pi.js';

const DRAWER = matchMedia('(max-width: 1120px)');

/** Drawer, reading progress and the site notice: the same on every page. */
export function initShell() {
  initDrawer();
  initProgress();
  initNotice();
}

function initDrawer() {
  const nav = $('#nav');
  const burger = $('#burger');
  if (!nav || !burger) return;

  const isOpen = () => nav.dataset.open === 'true';
  const setDrawer = (open) => {
    nav.dataset.open = String(open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) nav.scrollTop = 0;
  };

  burger.addEventListener('click', () => setDrawer(!isOpen()));
  nav.addEventListener('click', (e) => e.target.closest('a') && setDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      setDrawer(false);
      burger.focus();
    }
    // The page behind is covered, so Tab goes round the menu and its button.
    if (e.key === 'Tab') {
      const stops = [burger, ...nav.querySelectorAll('a[href], button:not(:disabled)')].filter((el) => el.offsetParent !== null);
      const last = stops.at(-1);
      if (e.shiftKey && document.activeElement === burger) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); burger.focus(); }
    }
  });
  DRAWER.addEventListener('change', () => setDrawer(false));
}

function initProgress() {
  const bar = $('#scroll-progress');
  if (!bar) return;
  let queued = false;
  const paint = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--progress', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
  };
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(paint);
  }, { passive: true });
  paint();
}

/** Dismissing hides this message for good; a new message shows again. */
function initNotice() {
  const box = $('#site-notice');
  if (!box) return;
  const text = box.firstElementChild.textContent.trim();
  if (localStorage.getItem('ng-notice') === text) return box.remove();
  box.querySelector('button').addEventListener('click', () => {
    localStorage.setItem('ng-notice', text);
    box.remove();
  });
}

export async function revealAdminLink() {
  try {
    const session = await api('/api/admin/session');
    $('#footer-admin')?.classList.toggle('hidden', !session.isAdmin);
  } catch {
  }
}

export function applyBrand(cfg) {
  $$('[data-brand-name]').forEach((el) => (el.textContent = cfg.brand?.name || 'Internet Speed'));
  $$('[data-brand-tagline]').forEach((el) => (el.textContent = cfg.brand?.tagline || ''));

  const mail = $('#contact-mail');
  if (mail && cfg.brand?.email) {
    mail.href = 'mailto:' + cfg.brand.email;
    mail.textContent = cfg.brand.email;
  }
  const tg = $('#contact-telegram');
  if (tg && cfg.brand?.telegram) tg.href = cfg.brand.telegram;
}

export function applyNetworkLinks(cfg) {
  const net = cfg.network || {};
  if (!net.altUrl) return;

  $$('[data-network-link]').forEach((el) => {
    el.href = net.altUrl;
    el.target = '_blank';
    el.rel = 'noopener noreferrer';
    el.classList.remove('hidden');
  });
  $$('[data-network-label]').forEach((el) => (el.textContent = net.altLabel));
  $$('[data-network-block]').forEach((el) => {
    const only = el.dataset.networkOnly;
    if (!only || only === net.name) el.classList.remove('hidden');
  });
  $$('[data-network-name]').forEach((el) => (el.textContent = net.altName));

  $$('[data-network-when]').forEach((el) => {
    el.classList.toggle('hidden', el.dataset.networkWhen !== net.name);
  });

  $('#mainnet-banner')?.classList.remove('hidden');
}

export function bindAuthButtons({ signIn, signOut, messageFor }) {
  const paint = () => {
    paintHeaderAccount({ messageFor });
    paintAccountBanner();
  };

  const doSignIn = async () => {
    const buttons = $$('#pi-auth, #account-signin, #drawer-signin, #donate-signin');
    buttons.forEach((b) => (b.disabled = true));
    try {
      const result = await signIn();
      if (result?.redirecting) return;
      paint();
      toast(`Signed in as @${pi.username}.`);
      document.dispatchEvent(new CustomEvent('pi:auth-changed'));
    } catch (err) {
      toast(err.message || messageFor(pi.reason), 'bad', 9000);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };

  const doSignOut = async () => {
    await signOut();
    paint();
    toast('Signed out.');
    document.dispatchEvent(new CustomEvent('pi:auth-changed'));
  };

  $('#pi-auth')?.addEventListener('click', () => (pi.signedIn ? location.assign('/account') : doSignIn()));
  $('#drawer-signin')?.addEventListener('click', doSignIn);
  document.addEventListener('pi:sign-in-requested', doSignIn);
  $('#account-signin')?.addEventListener('click', doSignIn);
  $('#account-signout')?.addEventListener('click', doSignOut);

  paint();
  document.addEventListener('pi:auth-changed', paint);
}

/** Header button and the account card in the drawer. */
export function paintHeaderAccount({ messageFor }) {
  const button = $('#pi-auth');
  const label = $('#pi-auth-label');
  if (label) label.textContent = pi.signedIn ? '@' + (pi.username || 'account') : 'Sign in';
  if (button) {
    button.classList.toggle('hidden', !pi.configured && !pi.signedIn);
    button.setAttribute('aria-label', pi.signedIn ? `@${pi.username || 'account'}, open my results` : 'Sign in with Pi');
  }

  const box = $('#drawer-account');
  if (!box) return;
  box.dataset.signedIn = String(pi.signedIn);
  $('#drawer-account-name').textContent = pi.signedIn ? '@' + (pi.username || 'your account') : 'Not signed in';
  $('#drawer-account-note').textContent = pi.signedIn
    ? 'Your history and leaderboard entries follow this account.'
    : pi.configured
      ? 'Sign in with Pi to keep your history and enter the leaderboard.'
      : messageFor(pi.reason);
  $('#drawer-signin').disabled = !pi.configured;
}

function paintAccountBanner() {
  const box = $('#account-banner');
  if (!box) return;

  const title = $('#account-title');
  const note = $('#account-note');

  box.dataset.state = pi.signedIn ? 'signed-in' : 'anon';
  if (title) title.textContent = pi.signedIn ? `Signed in as @${pi.username || 'your account'}` : 'Not signed in';
  if (note) {
    note.textContent = pi.signedIn
      ? 'Your history follows this account to any device you sign in on.'
      : pi.configured
        ? 'Your runs are tied to this browser. Sign in with Pi to keep them on your account and enter the leaderboard.'
        : 'Your runs are tied to this browser. Sign-in is not set up on this server yet.';
  }
  $('#account-signin')?.classList.toggle('hidden', pi.signedIn || !pi.configured);
  $('#account-signout')?.classList.toggle('hidden', !pi.signedIn);
}

// Pi Network's own sites, and the sibling Testnet/Mainnet copy of this app,
// belong inside the Pi Browser. Everything else opens better in the phone's
// normal browser, where the visitor has their bookmarks and sign-ins.
const PI_HOSTS = /(^|\.)(minepi\.com|pinet\.com|socialchain\.app)$/i;

export function isExternalForPi(href, cfg = {}) {
  let url;
  try {
    url = new URL(href, location.href);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (url.origin === location.origin) return false;
  if (PI_HOSTS.test(url.hostname)) return false;
  const alt = cfg.network?.altUrl;
  if (alt) {
    try {
      if (new URL(alt).origin === url.origin) return false;
    } catch {
    }
  }
  return true;
}

/**
 * Inside the Pi Browser, open links to other websites with the SDK's
 * Pi.openUrlInSystemBrowser instead of navigating away from the app. Older
 * Pi Browsers without that method, or a rejected call, fall back to the
 * link's normal behaviour.
 */
export function initExternalLinks(cfg) {
  if (pi.mode !== 'sdk' || typeof window.Pi?.openUrlInSystemBrowser !== 'function') return;

  document.addEventListener('click', async (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || !isExternalForPi(link.href, cfg)) return;

    e.preventDefault();
    try {
      await window.Pi.openUrlInSystemBrowser(link.href);
    } catch (err) {
      console.warn('[pi] openUrlInSystemBrowser failed, opening in place:', err?.message || err);
      if (link.target === '_blank') window.open(link.href, '_blank', 'noopener');
      else location.assign(link.href);
    }
  });
}
