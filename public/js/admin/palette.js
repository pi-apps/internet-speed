// Ctrl+K: jump to a page, a setting or an account by typing part of its name.
import { $, $$, api, esc } from '../util.js';
import { icon, debounce } from './ui.js';

const PAGES = [
  ['Overview', '/admin', 'layout-dashboard', 'home dashboard numbers'],
  ['Services', '/admin/services', 'radio-tower', 'targets ping add service'],
  ['Runs', '/admin/runs', 'activity', 'results latency tests'],
  ['Accounts', '/admin/users', 'users', 'people users ban exclude'],
  ['Rewards', '/admin/rewards', 'trophy', 'payout winner pay leaderboard'],
  ['Donations', '/admin/donations', 'hand-coins', 'payments supporters'],
  ['News', '/admin/news', 'newspaper', 'posts updates'],
  ['Write a news post', '/admin/news/new', 'pencil', 'new post announce'],
  ['Settings', '/admin/settings', 'settings', 'options configuration'],
  ['Activity', '/admin/activity', 'history', 'log audit changes'],
  ['System', '/admin/system', 'server', 'environment storage sessions export'],
].map(([label, href, glyph, words]) => ({ label, href, glyph, words, kind: 'Page' }));

let settings = null;

export function initPalette({ go }) {
  const box = document.createElement('dialog');
  box.className = 'palette';
  box.setAttribute('aria-label', 'Search the panel');
  box.innerHTML = `<label>${icon('search')}<span class="sr-only">Search pages, settings and accounts</span>
      <input type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="A page, a setting or an account"></label>
    <ul id="palette-list" role="listbox" aria-label="Results"></ul>`;
  document.body.append(box);
  const input = $('input', box);
  const list = $('ul', box);
  let items = [];
  let at = 0;

  function paint() {
    list.innerHTML = items.length
      ? items.map((it, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === at}">${icon(it.glyph)}<span>${esc(it.label)}</span><small>${esc(it.kind)}</small></li>`).join('')
      : '<li class="none">Nothing by that name.</li>';
    items.length ? input.setAttribute('aria-activedescendant', `pal-${at}`) : input.removeAttribute('aria-activedescendant');
    $('[aria-selected="true"]', list)?.scrollIntoView({ block: 'nearest' });
  }

  const findPeople = debounce(async (q) => {
    const found = await api(`/api/admin/users?limit=5&q=${encodeURIComponent(q)}`).catch(() => null);
    if (!found || input.value.trim() !== q) return;
    items = [...items.filter((i) => i.kind !== 'Account'), ...found.items.map((u) => ({ label: '@' + u.username, href: `/admin/users/${encodeURIComponent(u.id)}`, glyph: 'user-round', kind: 'Account' }))];
    paint();
  }, 180);

  function search() {
    const q = input.value.trim().toLowerCase();
    const hit = (i) => !q || q.split(/\s+/).every((w) => `${i.label} ${i.words || ''}`.toLowerCase().includes(w));
    items = [...PAGES.filter(hit), ...(q ? (settings || []).filter(hit).slice(0, 8) : [])];
    at = 0;
    paint();
    if (q.replace('@', '').length > 1) findPeople(input.value.trim());
  }

  function choose(i) {
    const it = items[i];
    if (!it) return;
    box.close();
    go(it.href);
  }

  async function show() {
    if (box.open || $('#app').classList.contains('hidden')) return;
    input.value = '';
    search();
    box.showModal();
    input.focus();
    if (settings) return;
    const state = await api('/api/admin/state').catch(() => null);
    settings = state?.settings.map((s) => ({
      label: s.label, words: `${s.group} ${s.key} ${s.help || ''}`, href: `/admin/settings?field=${s.key}`, glyph: 'settings', kind: s.group,
    }));
    if (box.open && input.value) search();
  }

  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length) at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      paint();
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(at);
    }
  });
  list.addEventListener('click', (e) => choose(Number(e.target.closest('[data-i]')?.dataset.i)));
  box.addEventListener('click', (e) => e.target === box && box.close());
  $$('[data-palette]').forEach((b) => b.addEventListener('click', show));
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      box.open ? box.close() : show();
    }
  });
}
