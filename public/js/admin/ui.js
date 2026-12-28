// Pieces the admin pages share.
import { $, $$, api, esc, toast, fmt, latencyTone } from '../util.js';

const sprite = new URL('../../vendor/lucide/icons.svg', import.meta.url).pathname;
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="${sprite}#${name}"/></svg>`;

export const badge = (tone, text) => `<span class="badge" data-kind="${tone}">${esc(text)}</span>`;

export const head = (title, text = '', actions = '') => `<header class="view-head">
  <div><h1>${esc(title)}</h1>${text ? `<p>${text}</p>` : ''}</div>
  ${actions ? `<div class="view-actions">${actions}</div>` : ''}
</header>`;

export const person = (id, username) =>
  id ? `<a href="/admin/users/${encodeURIComponent(id)}">@${esc(username || 'unknown')}</a>` : '<span class="muted">Not signed in</span>';

export const place = (r) => [r.city, r.country].filter(Boolean).join(', ') || 'Unknown';

export function debounce(fn, ms = 250) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** Run a change with the button held down, and say so if it fails. */
export async function busy(button, work) {
  button?.setAttribute('aria-busy', 'true');
  if (button) button.disabled = true;
  try {
    return await work();
  } catch (err) {
    toast(err.message, 'bad', 9000);
    return undefined;
  } finally {
    if (button?.isConnected) {
      button.removeAttribute('aria-busy');
      button.disabled = false;
    }
  }
}

export function samplesMarkup(run, names) {
  const sorted = [...run.samples].sort((a, b) => Number(b.ok) - Number(a.ok) || a.latency - b.latency);
  return `<ul class="run-samples">${sorted
    .map((s) => `<li>${esc(names[s.target] || s.target)}<b class="num" data-tone="${s.ok ? latencyTone(s.latency) : 'bad'}">${s.ok ? `${fmt(s.latency)} ms` : 'no reply'}</b></li>`)
    .join('')}</ul>`;
}

/** Tables on a phone turn into labelled records, so every cell carries its label. */
export function table(columns, rows, { expand } = {}) {
  return `<div class="table-scroll"><table class="grid">
    <thead><tr>${columns.map((c) => `<th scope="col"${c.num ? ' class="r"' : ''}>${c.label ? esc(c.label) : `<span class="sr-only">${esc(c.name || 'Actions')}</span>`}</th>`).join('')}</tr></thead>
    <tbody>${rows
      .map((r, i) => `<tr>${columns.map((c) => `<td data-label="${esc(c.label || '')}" class="${c.num ? 'num r' : ''}${c.label ? '' : ' act'}">${c.cell(r, i)}</td>`).join('')}</tr>${
        expand ? `<tr class="more hidden" id="more-${i}"><td colspan="${columns.length}">${expand(r)}</td></tr>` : ''}`)
      .join('')}</tbody></table></div>`;
}

export const expander = (i, what) =>
  `<button class="icon-btn small" type="button" data-expand="${i}" aria-expanded="false" aria-controls="more-${i}" aria-label="${esc(what)}">${icon('chevron-right')}</button>`;

export function bindExpand(root) {
  root.addEventListener('click', (e) => {
    const button = e.target.closest('[data-expand]');
    if (!button) return;
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(open));
    $(`#more-${button.dataset.expand}`, root).classList.toggle('hidden', !open);
  });
}

/**
 * A searchable, filtered, paged list. What is shown lives in the address, so a
 * list can be bookmarked and the back button returns to it.
 */
export function listView(el, ctx, o) {
  const size = 25;
  el.innerHTML = `${head(o.title, o.text, o.actions)}
    <div id="list-top"></div>
    <div class="tools">
      <label class="search"><span class="sr-only">${esc(o.search)}</span>${icon('search')}<input class="input" type="search" name="q" placeholder="${esc(o.search)}" value="${esc(ctx.params.get('q') || '')}"></label>
      ${o.filters
        .map((f) => `<label class="pick"><span>${esc(f.label)}</span><select class="input" name="${f.name}">${f.options
          .map(([value, text]) => `<option value="${value}"${(ctx.params.get(f.name) || '') === value ? ' selected' : ''}>${esc(text)}</option>`)
          .join('')}</select></label>`)
        .join('')}
      <span class="tools-count muted" role="status"></span>
    </div>
    <div class="list-body" aria-busy="true"><div class="skeleton tall"></div></div>
    <nav class="pager hidden" aria-label="Pages">
      <button class="btn btn-ghost btn-sm" type="button" data-step="-1">${icon('chevron-left')}Newer</button>
      <span class="num"></span>
      <button class="btn btn-ghost btn-sm" type="button" data-step="1">Older${icon('chevron-right')}</button>
    </nav>`;

  const body = $('.list-body', el);
  const pager = $('.pager', el);
  let turn = 0;

  const page = () => Math.max(1, Number(ctx.params.get('page')) || 1);

  async function load() {
    const mine = ++turn;
    const query = new URLSearchParams({ limit: size, offset: (page() - 1) * size });
    for (const name of ['q', ...o.filters.map((f) => f.name)]) {
      if (ctx.params.get(name)) query.set(name, ctx.params.get(name));
    }
    body.setAttribute('aria-busy', 'true');
    try {
      const data = await api(`${o.url}?${query}`);
      if (mine !== turn) return;
      const filtered = ['q', ...o.filters.map((f) => f.name)].some((n) => ctx.params.get(n));
      o.top?.($('#list-top', el), data);
      body.innerHTML = data.items.length
        ? o.render(data)
        : `<div class="blank"><h2>${filtered ? 'Nothing matches' : esc(o.empty[0])}</h2><p>${filtered ? 'Try a shorter search or another filter.' : esc(o.empty[1])}</p>${
            filtered ? '<button class="btn btn-ghost btn-sm" type="button" data-clear>Clear search and filters</button>' : ''}</div>`;
      const pages = Math.max(1, Math.ceil(data.total / size));
      $('.tools-count', el).textContent = `${data.total.toLocaleString('en-US')} ${data.total === 1 ? o.noun[0] : o.noun[1]}`;
      pager.classList.toggle('hidden', pages < 2);
      $('span', pager).textContent = `Page ${page()} of ${pages}`;
      $('[data-step="-1"]', pager).disabled = page() <= 1;
      $('[data-step="1"]', pager).disabled = page() >= pages;
    } catch (err) {
      if (mine === turn) ctx.failed(body, err, load);
    } finally {
      if (mine === turn) body.setAttribute('aria-busy', 'false');
    }
  }

  const change = (patch) => {
    ctx.query(patch);
    return load();
  };
  $('[name="q"]', el).addEventListener('input', debounce((e) => change({ q: e.target.value.trim(), page: '' })));
  $$('.tools select', el).forEach((s) => s.addEventListener('change', () => change({ [s.name]: s.value, page: '' })));
  pager.addEventListener('click', (e) => {
    const step = Number(e.target.closest('[data-step]')?.dataset.step);
    if (!step) return;
    change({ page: String(page() + step) }).then(() => el.scrollIntoView());
  });
  body.addEventListener('click', (e) => {
    if (!e.target.closest('[data-clear]')) return;
    $$('.tools input, .tools select', el).forEach((f) => (f.value = ''));
    change({ q: '', page: '', ...Object.fromEntries(o.filters.map((f) => [f.name, ''])) });
  });
  bindExpand(body);
  load();
  return { load, body };
}

/** The bar that appears while something is not saved yet. */
export function saveBar({ save, discard, review }) {
  const bar = document.createElement('div');
  bar.className = 'savebar';
  bar.inert = true;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Unsaved changes');
  bar.innerHTML = `<span role="status"></span>
    <div>${review ? '<button class="btn btn-quiet btn-sm" type="button" data-do="review" aria-expanded="false">Review</button>' : ''}
    <button class="btn btn-ghost btn-sm" type="button" data-do="discard">Discard</button>
    <button class="btn btn-primary btn-sm" type="button" data-do="save">Save changes</button></div>
    <div class="savebar-review hidden"></div>`;
  const panel = bar.lastElementChild;
  const toggle = $('[data-do="review"]', bar);
  const showReview = (open) => {
    panel.classList.toggle('hidden', !open);
    toggle?.setAttribute('aria-expanded', String(open));
    if (open) panel.innerHTML = review();
  };
  bar.addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (!button) return;
    if (button.dataset.do === 'save') busy(button, save);
    if (button.dataset.do === 'discard') discard();
    if (button.dataset.do === 'review') showReview(panel.classList.contains('hidden'));
  });
  return {
    el: bar,
    set(count, text = `${count} unsaved change${count === 1 ? '' : 's'}`) {
      bar.dataset.on = String(count > 0);
      bar.inert = count === 0;
      if (count) $('span', bar).textContent = text;
      if (!count) showReview(false);
      else if (review && !panel.classList.contains('hidden')) panel.innerHTML = review();
    },
  };
}
