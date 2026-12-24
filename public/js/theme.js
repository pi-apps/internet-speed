import { $, $$ } from './util.js';

const KEY = 'ng-theme';

// Swatch: outer water, inner water, action colour. `bg` tints the browser bar.
export const THEMES = [
  { id: 'daylight',  name: 'Day chart',   bg: '#fdfefe', swatch: ['#dceff7', '#a9d5ea', '#b01267'] },
  { id: 'neon',      name: 'Night chart', bg: '#0f1c23', swatch: ['#15313e', '#24556b', '#ff86bd'] },
  { id: 'synthwave', name: 'Dusk',        bg: '#241a22', swatch: ['#442a38', '#7a4257', '#ff9d7c'] },
  { id: 'toxic',     name: 'Terrain',     bg: '#16211a', swatch: ['#25402f', '#3f6b4d', '#f7bd4a'] },
];

const byId = (id) => THEMES.find((t) => t.id === id);

// Switch themes with a circular reveal from the swatch that was clicked, where the
// browser supports view transitions and the user has not asked for reduced motion.
function applyFrom(id, event) {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'off';
  if (!document.startViewTransition || reduce || root.dataset.theme === id) return apply(id);

  const target = event?.target?.closest?.('.theme-option');
  const rect = target?.getBoundingClientRect();
  const x = event?.clientX || (rect ? rect.left + rect.width / 2 : innerWidth / 2);
  const y = event?.clientY || (rect ? rect.top + rect.height / 2 : 0);
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty('--vt-x', `${x}px`);
  root.style.setProperty('--vt-y', `${y}px`);
  root.style.setProperty('--vt-r', `${radius}px`);
  root.classList.add('vt-theme');

  const transition = document.startViewTransition(() => apply(id));
  transition.finished.finally(() => root.classList.remove('vt-theme'));
}

export function initTheme() {
  // fx-preload.js already chose the theme before the first paint.
  const initial = document.documentElement.dataset.theme || 'daylight';

  apply(initial, { persist: false });
  buildMenu();
}

function apply(id, { persist = true } = {}) {
  const theme = byId(id) || THEMES[0];
  document.documentElement.dataset.theme = theme.id;
  if (persist) localStorage.setItem(KEY, theme.id);

  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
  $$('.theme-option').forEach((btn) =>
    btn.setAttribute('aria-checked', String(btn.dataset.theme === theme.id))
  );

  const trigger = $('#trigger-swatch');
  if (trigger) theme.swatch.forEach((c, i) => trigger.style.setProperty(`--sw-${i + 1}`, c));
  $('#theme-toggle')?.setAttribute('aria-label', `Theme: ${theme.name}. Change theme`);
  document.dispatchEvent(new CustomEvent('theme:changed', { detail: { theme: theme.id } }));
}

const optionMarkup = (t) => `<button class="theme-option" type="button" role="menuitemradio"
    aria-checked="false" data-theme="${t.id}">
    <span class="theme-swatch" style="${t.swatch.map((c, i) => `--sw-${i + 1}:${c}`).join(';')}"></span>
    <span class="theme-name">${t.name}</span>
  </button>`;

function buildMenu() {
  const menu = $('#theme-menu');
  const button = $('#theme-toggle');

  const grid = $('#theme-grid');
  if (grid) grid.innerHTML = THEMES.map(optionMarkup).join('');

  if (!menu || !button) {
    document.addEventListener('click', (e) => {
      const option = e.target.closest('.theme-option');
      if (option) applyFrom(option.dataset.theme, e);
    });
    return;
  }

  menu.innerHTML = THEMES.map(optionMarkup).join('');

  const close = ({ refocus = false } = {}) => {
    menu.dataset.open = 'false';
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus();
  };
  const open = () => {
    menu.dataset.open = 'true';
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('[aria-checked="true"]')?.focus();
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.dataset.open === 'true' ? close() : open();
  });

  document.addEventListener('click', onOptionClick);

  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target) && !button.contains(e.target)) close();
  });

  menu.addEventListener('keydown', (e) => {
    const options = [...menu.querySelectorAll('.theme-option')];
    const index = options.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? index + 1 : index - 1;
      options[(next + options.length) % options.length].focus();
    }
    if (e.key === 'Home') { e.preventDefault(); options[0].focus(); }
    if (e.key === 'End') { e.preventDefault(); options.at(-1).focus(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.dataset.open === 'true') close({ refocus: true });
  });

  function onOptionClick(e) {
    const option = e.target.closest('.theme-option');
    if (!option) return;
    close();
    applyFrom(option.dataset.theme, e);
  }

  apply(document.documentElement.dataset.theme, { persist: false });
}
