// Every setting of the site, one group at a time. Changes are collected and
// saved together, so the site never runs on half of them.
import { $, $$, api, esc, toast } from '../util.js';
import { ask } from '../dialog.js';
import { head, icon, busy, saveBar, debounce } from './ui.js';

export const title = 'Settings';

const idOf = (key) => 'set-' + key.replace(/\./g, '-');
const nameOf = (f, v) => (f.type === 'bool' ? (v ? 'on' : 'off') : f.type === 'enum' ? f.optionLabels?.[v] || v : v === '' || v === undefined || v === null ? 'empty' : String(v));

export async function render(el, ctx) {
  let state;
  try {
    state = await api('/api/admin/state');
  } catch (err) {
    return ctx.failed(el, err, () => render(el, ctx));
  }
  if (!el.isConnected) return;

  let fields = state.settings;
  const dirty = new Map();
  const byKey = (key) => fields.find((f) => f.key === key);
  const valueOf = (f) => (dirty.has(f.key) ? dirty.get(f.key) : f.value);
  const wanted = byKey(ctx.params.get('field'));
  const names = state.groups.map((g) => g.name);
  const asked = [ctx.params.get('group'), decodeURIComponent(location.hash.slice(1))].find((n) => names.includes(n));
  let group = wanted?.group || asked || names[0];

  el.innerHTML = `${head('Settings', 'They apply as soon as you save, without a restart.', `
      <button class="btn btn-ghost btn-sm" type="button" id="export">${icon('download')}Export</button>
      <button class="btn btn-ghost btn-sm" type="button" id="import">${icon('upload')}Import</button>
      <input class="hidden" type="file" id="file" accept="application/json,.json">`)}
    <div class="set-grid">
      <nav class="set-nav" aria-label="Groups of settings">
        <label class="search"><span class="sr-only">Find a setting</span>${icon('search')}<input class="input" type="search" id="find" placeholder="Find a setting"></label>
        <ul>${names.map((n) => `<li><button type="button" data-group="${esc(n)}">${esc(n)}<i class="count hidden"></i></button></li>`).join('')}</ul>
      </nav>
      <form class="set-form" id="form" novalidate></form>
    </div>`;

  const form = $('#form', el);
  const find = $('#find', el);
  const bar = saveBar({ save, discard, review });
  el.append(bar.el);
  ctx.guard(() => dirty.size > 0);

  function paint() {
    const q = find.value.trim().toLowerCase();
    const shown = q
      ? fields.filter((f) => q.split(/\s+/).every((w) => `${f.label} ${f.help || ''} ${f.group} ${f.key}`.toLowerCase().includes(w)))
      : fields.filter((f) => f.group === group);
    const about = state.groups.find((g) => g.name === group)?.about;
    form.innerHTML = q
      ? `<h2>${shown.length ? `${shown.length} setting${shown.length === 1 ? '' : 's'} found` : 'Nothing by that name'}</h2>${shown.map((f) => fieldMarkup(f, true)).join('')}`
      : `<h2>${esc(group)}</h2><p>${esc(about)}</p>${group === 'Notice' ? '<div id="notice-preview"></div>' : ''}${shown.map((f) => fieldMarkup(f)).join('')}`;
    $$('[data-group]', el).forEach((b) => (!q && b.dataset.group === group ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    paintNotice();
    count();
  }

  function count() {
    const perGroup = {};
    for (const key of dirty.keys()) perGroup[byKey(key).group] = (perGroup[byKey(key).group] || 0) + 1;
    $$('[data-group]', el).forEach((b) => {
      const n = perGroup[b.dataset.group] || 0;
      const mark = $('.count', b);
      mark.textContent = n;
      mark.classList.toggle('hidden', !n);
    });
    bar.set(dirty.size);
  }

  function fieldMarkup(f, withGroup = false) {
    const id = idOf(f.key);
    const v = valueOf(f);
    const help = f.help ? `<small id="${id}-help">${esc(f.help)}</small>` : '';
    const about = f.help ? ` aria-describedby="${id}-help"` : '';
    const reset = f.isDefault && !dirty.has(f.key) ? '' : `<button class="link small" type="button" data-reset="${f.key}">${dirty.has(f.key) ? 'Undo' : `Back to default (${esc(nameOf(f, f.default))})`}</button>`;
    const label = `<label for="${id}">${withGroup ? `<span class="muted">${esc(f.group)}: </span>` : ''}${esc(f.label)}</label>`;
    if (f.type === 'bool') {
      return `<div class="set set-bool" data-field="${f.key}" data-changed="${dirty.has(f.key)}"><div>${label}${help}${reset}</div>
        <input class="switch" type="checkbox" role="switch" id="${id}" name="${f.key}"${v ? ' checked' : ''}${about}></div>`;
    }
    const control = f.type === 'enum'
      ? `<select class="input" id="${id}" name="${f.key}"${about}>${f.options.map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(f.optionLabels?.[o] || o)}</option>`).join('')}</select>`
      : f.type === 'number'
        ? `<input class="input num" type="number" inputmode="decimal" id="${id}" name="${f.key}" min="${f.min ?? ''}" max="${f.max ?? ''}" step="${f.step ?? 'any'}" value="${esc(v)}"${about}>`
        : `<input class="input" type="text" id="${id}" name="${f.key}" maxlength="${f.max ?? 200}" value="${esc(v ?? '')}"${about}>`;
    const limits = f.type === 'number' && f.min !== undefined ? `<small>From ${f.min} to ${f.max}.</small>` : '';
    return `<div class="set" data-field="${f.key}" data-changed="${dirty.has(f.key)}">${label}${control}<div class="set-foot">${help}${limits}${reset}</div><small class="form-error" role="alert"></small></div>`;
  }

  // The notice is public, so show it as visitors will see it before it is saved.
  function paintNotice() {
    const host = $('#notice-preview', el);
    if (!host) return;
    const get = (k) => valueOf(byKey('notice.' + k));
    host.innerHTML = get('text')
      ? `<p class="muted small">${get('enabled') ? 'Visitors will see this at the top of every page.' : 'Hidden for now. This is how it would look.'}</p>
         <div class="site-notice" data-tone="${esc(get('tone'))}"><span>${esc(get('text'))}</span>${get('url') ? `<a>${esc(get('urlLabel') || 'Read more')}</a>` : ''}</div>`
      : '<p class="muted small">Write a message below to see how it will look.</p>';
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const f = byKey(e.target.name);
    if (!f) return;
    const v = f.type === 'bool' ? e.target.checked : f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value;
    v === f.value ? dirty.delete(f.key) : dirty.set(f.key, v);
    const box = e.target.closest('.set');
    box.dataset.changed = String(dirty.has(f.key));
    const error = $('.form-error', box);
    if (error) error.textContent = e.target.validity.valid ? '' : e.target.validationMessage;
    e.target.setAttribute('aria-invalid', String(!e.target.validity.valid));
    paintNotice();
    count();
  });

  form.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-reset]');
    if (!button) return;
    const key = button.dataset.reset;
    if (dirty.delete(key)) return paint();
    const f = byKey(key);
    const yes = await ask({ title: `Reset "${f.label}"?`, text: `It changes from ${nameOf(f, f.value)} to ${nameOf(f, f.default)} right away.`, confirm: 'Reset it' });
    if (!yes) return;
    busy(button, async () => {
      fields = (await api('/api/admin/settings/reset', { method: 'POST', body: { key } })).settings;
      toast('Back to the default.');
      paint();
    });
  });

  $('.set-nav', el).addEventListener('click', (e) => {
    const button = e.target.closest('[data-group]');
    if (!button) return;
    group = button.dataset.group;
    find.value = '';
    ctx.query({ group: group === names[0] ? '' : group, field: '' });
    paint();
  });
  find.addEventListener('input', debounce(paint, 120));

  function review() {
    return `<ul>${[...dirty].map(([key, v]) => {
      const f = byKey(key);
      return `<li><b>${esc(f.label)}</b><span class="was">${esc(nameOf(f, f.value))}</span>${icon('arrow-right')}<span>${esc(nameOf(f, v))}</span></li>`;
    }).join('')}</ul>`;
  }

  async function save() {
    const bad = $('.input:invalid', form);
    if (bad) {
      bad.focus();
      throw new Error(`Check "${byKey(bad.name).label}" first.`);
    }
    const data = await api('/api/admin/settings', { method: 'PUT', body: { settings: Object.fromEntries(dirty) } });
    fields = data.settings;
    dirty.clear();
    paint();
    toast('Saved. The site uses the new settings now.');
  }
  function discard() {
    dirty.clear();
    paint();
  }

  $('#export', el).addEventListener('click', () => {
    const file = new Blob([JSON.stringify({ settings: Object.fromEntries(fields.map((f) => [f.key, f.value])) }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: `settings-${state.server.today}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#import', el).addEventListener('click', () => $('#file', el).click());
  $('#file', el).addEventListener('change', async (e) => {
    const input = e.target;
    try {
      const { settings } = JSON.parse(await input.files[0].text());
      if (!settings || typeof settings !== 'object') throw new Error('no settings');
      let known = 0;
      for (const f of fields) {
        if (!(f.key in settings)) continue;
        known += 1;
        settings[f.key] === f.value ? dirty.delete(f.key) : dirty.set(f.key, settings[f.key]);
      }
      if (!known) throw new Error('no settings');
      paint();
      toast(dirty.size ? `${dirty.size} setting${dirty.size === 1 ? '' : 's'} differ. Review them, then save.` : 'That file matches the current settings.');
    } catch {
      toast('That file is not a settings export of this site.', 'bad');
    } finally {
      input.value = '';
    }
  });

  paint();
  if (wanted) {
    const box = $(`[data-field="${wanted.key}"]`, form);
    box.dataset.found = 'true';
    box.scrollIntoView({ block: 'center' });
    $('input, select', box).focus({ preventScroll: true });
  }
}
