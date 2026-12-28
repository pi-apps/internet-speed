// The admin panel: who may enter, which page is open, and moving between pages
// without reloading. Every page is a module with `title` and `render(el, ctx)`;
// it may return { guard } to be asked before the person leaves.
import { $, $$, api, esc, toast } from '../util.js';
import { initTheme } from '../theme.js';
import { pi, initPi, signIn, signOut, messageFor } from '../pi.js';
import { ask } from '../dialog.js';
import { icon } from './ui.js';
import { initPalette } from './palette.js';
import * as overview from './overview.js';
import * as services from './services.js';
import * as runs from './runs.js';
import * as users from './users.js';
import * as rewards from './rewards.js';
import * as donations from './donations.js';
import * as news from './news.js';
import * as settings from './settings.js';
import * as activity from './activity.js';
import * as system from './system.js';

const VIEWS = { overview, services, runs, users, rewards, donations, news, settings, activity, system };

let me = null;
let guard = null; // () => true when there is unsaved work
let here = '';

boot();

async function boot() {
  initTheme();
  const cfg = await api('/api/config').catch(() => null);
  if (cfg) {
    $$('[data-brand-name]').forEach((el) => (el.textContent = cfg.brand?.name || 'Internet Speed'));
    await initPi(cfg);
  }
  $('#gate-signin').addEventListener('click', enter);
  $('#sign-out').addEventListener('click', async () => {
    if (!(await mayLeave())) return;
    await signOut().catch(() => {});
    location.assign('/');
  });
  initSide();
  document.addEventListener('click', follow);
  addEventListener('popstate', back);
  addEventListener('beforeunload', (e) => guard?.() && e.preventDefault());
  initPalette({ go });
  await admit();
}

/* ---------- the door ---------- */

async function enter() {
  try {
    const result = await signIn(location.pathname + location.search);
    if (!result?.redirecting) await admit();
  } catch (err) {
    toast(err.message || messageFor(pi.reason), 'bad', 9000);
  }
}

async function admit() {
  let session;
  try {
    session = await api('/api/admin/session');
  } catch (err) {
    return closed('The server is not answering', `${err.message} Reload the page to try again.`);
  }
  if (!session.configured) {
    return closed('Nobody is an administrator yet', 'Put your Pi username in ADMIN_USERNAMES on the server and restart it. Until then this panel stays closed for everyone.');
  }
  if (!session.signedIn) return closed('Sign in to manage the site', 'Use the Pi account that is listed as an administrator.', true);
  if (!session.isAdmin) {
    return closed('This account is not an administrator', `You are signed in as @${session.username}. Add that name to ADMIN_USERNAMES, or sign in with another account.`);
  }
  me = session.username;
  $('#me').textContent = '@' + me;
  $('#gate').classList.add('hidden');
  $('#app').classList.remove('hidden');
  open();
}

function closed(title, text, canSignIn = false) {
  $('#app').classList.add('hidden');
  $('#gate').classList.remove('hidden');
  $('#gate-title').textContent = title;
  $('#gate-text').textContent = text;
  $('#gate-signin').classList.toggle('hidden', !canSignIn);
  document.title = title;
}

/* ---------- moving around ---------- */

async function mayLeave() {
  if (!guard?.()) return true;
  const yes = await ask({
    title: 'Leave without saving?',
    text: 'You have changes on this page that are not saved yet.',
    confirm: 'Leave and lose them',
    cancel: 'Stay here',
    danger: true,
  });
  if (yes) guard = null;
  return Boolean(yes);
}

export async function go(href, { replace = false } = {}) {
  const url = new URL(href, location.href);
  if (!(await mayLeave())) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  open();
}

function follow(e) {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || !/^\/admin(\/|$)/.test(url.pathname)) return;
  e.preventDefault();
  go(url.href);
}

// The address has already changed when this runs, so staying means putting it back.
async function back() {
  if (location.pathname + location.search === here) return;
  const target = location.href;
  if (guard?.()) {
    history.pushState(null, '', here);
    if (!(await mayLeave())) return;
    history.replaceState(null, '', target);
  }
  open();
}

function open() {
  guard = null;
  here = location.pathname + location.search;
  const [name = 'overview', ...rest] = location.pathname.replace(/^\/admin\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const view = VIEWS[name];
  const host = $('#view');
  const el = document.createElement('div');
  el.className = 'view-in';
  host.replaceChildren(el);
  scrollTo(0, 0);

  $$('#side [data-view]').forEach((a) => (a.dataset.view === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  setSide(false);
  const title = view?.title || 'Not found';
  document.title = `${title} · Admin`;

  if (!view) {
    el.innerHTML = '<div class="blank"><h1>There is no such page</h1><p>The address may be mistyped.</p><a class="btn btn-primary" href="/admin">Go to the overview</a></div>';
    return;
  }

  const ctx = {
    me,
    rest,
    go,
    params: new URLSearchParams(location.search),
    /** Change the address without leaving the page. An empty value removes the key. */
    query(patch) {
      for (const [k, v] of Object.entries(patch)) v ? this.params.set(k, v) : this.params.delete(k);
      const q = this.params.toString();
      history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + location.hash);
      here = location.pathname + location.search;
    },
    /** Shown in place of content that could not be loaded. */
    failed(box, err, retry) {
      if (!box.isConnected) return;
      if (err.status === 403) return admit();
      box.innerHTML = `<div class="blank" role="alert"><h2>This could not be loaded</h2><p>${esc(err.message)}</p><button class="btn btn-ghost" type="button">${icon('refresh-cw')}Try again</button></div>`;
      $('button', box).addEventListener('click', retry);
    },
    title(text) {
      if (!el.isConnected) return;
      document.title = `${text} · Admin`;
    },
    guard: (fn) => (guard = fn),
  };
  Promise.resolve(view.render(el, ctx)).catch((err) => ctx.failed(el, err, open));
  host.focus({ preventScroll: true });
}

/* ---------- side menu on small screens ---------- */

function setSide(on) {
  $('#side').dataset.open = String(on);
  $('#scrim').dataset.on = String(on);
  $('#side-open').setAttribute('aria-expanded', String(on));
}

function initSide() {
  const small = matchMedia('(max-width: 1000px)');
  const openButton = $('#side-open');
  openButton.addEventListener('click', () => {
    setSide(true);
    $('#side a').focus();
  });
  $('#scrim').addEventListener('click', () => setSide(false));
  $('#side').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !small.matches) return;
    setSide(false);
    openButton.focus();
  });
}
