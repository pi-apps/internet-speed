// What the latency test measures: order, on and off, and services of your own.
import { $, $$, api, esc, fmt, fmtPct, toast } from '../util.js';
import { ask } from '../dialog.js';
import { PingRunner } from '../globalping.js';
import { head, icon, busy, saveBar, badge } from './ui.js';

export const title = 'Services';

const slug = (name) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const plain = (items) => JSON.stringify(items.map(({ id, name, hint, url, enabled }) => [id, name, hint, url, enabled]));

export async function render(el, ctx) {
  el.innerHTML = `${head('Services', 'The places the latency test measures, in the order visitors see them.', `
      <button class="btn btn-ghost btn-sm" type="button" id="test">${icon('activity')}Test from here</button>
      <button class="btn btn-primary btn-sm" type="button" id="add">${icon('plus')}Add a service</button>`)}
    <div id="warn"></div>
    <ol class="svc-list" id="svc"><li class="skeleton tall"></li></ol>
    <p class="after"><button class="btn btn-quiet btn-sm" type="button" id="defaults">${icon('rotate-ccw')}Restore the original list</button></p>`;

  let saved = [];
  let items = [];
  let status = new Map();
  let minReachable = 1;
  const tested = new Map();
  const list = $('#svc', el);
  const bar = saveBar({ save, discard });
  el.append(bar.el);
  ctx.guard(() => plain(items) !== plain(saved));

  function take(data) {
    saved = data.items;
    items = saved.map((t) => ({ ...t }));
    minReachable = data.minReachable;
    $('#defaults', el).classList.toggle('hidden', !data.customised);
    paint();
  }

  async function load() {
    try {
      const data = await api('/api/admin/services');
      status = new Map(data.status.map((s) => [s.id, s]));
      take(data);
    } catch (err) {
      ctx.failed(list, err, load);
    }
  }

  function paint(focus) {
    const on = items.filter((t) => t.enabled).length;
    $('#warn', el).innerHTML = on < minReachable
      ? `<div class="note" data-kind="bad">${icon('triangle-alert')}<span><b>No run could qualify for the leaderboard.</b> A run must reach ${minReachable} services and only ${on} are on. Switch more on, or <a href="/admin/settings?field=rewards.minReachable">lower the minimum</a>.</span></div>`
      : '';
    list.innerHTML = items.map(row).join('');
    bar.set(plain(items) === plain(saved) ? 0 : 1, 'The list is not saved yet');
    if (focus) $(focus, list)?.focus();
  }

  function row(t, i) {
    const s = status.get(t.id);
    const live = tested.get(t.id);
    const figure = live
      ? (live.busy ? 'testing' : live.ok ? `${fmt(live.latency)} ms from here` : 'no reply from here')
      : !t.enabled ? 'off' : !s || s.reach === null ? 'no runs today' : `${fmtPct(s.reach)} answered, ${fmt(s.latency)} ms`;
    const tone = live ? (live.busy ? '' : live.ok ? 'ok' : 'bad') : t.enabled && s?.reach !== null && s ? (s.reach >= 90 ? 'ok' : s.reach >= 60 ? 'warn' : 'bad') : '';
    let host = '';
    try { host = new URL(t.url).host; } catch { /* being typed */ }
    return `<li class="svc" data-i="${i}" data-on="${t.enabled}">
      <span class="grip" draggable="true" title="Drag to reorder" aria-hidden="true">${icon('grip-vertical')}</span>
      <span class="svc-move">
        <button type="button" data-move="-1" aria-label="Move ${esc(t.name)} up"${i ? '' : ' disabled'}>${icon('arrow-up')}</button>
        <button type="button" data-move="1" aria-label="Move ${esc(t.name)} down"${i < items.length - 1 ? '' : ' disabled'}>${icon('arrow-down')}</button>
      </span>
      <span class="svc-name"><b>${esc(t.name)}</b> ${t.custom ? badge('info', 'Yours') : ''}<small>${esc([t.hint, host].filter(Boolean).join(', '))}</small></span>
      <span class="svc-fig num" data-tone="${tone}">${figure}</span>
      <span class="svc-act">${t.custom ? `<button class="icon-btn small" type="button" data-edit aria-label="Edit ${esc(t.name)}">${icon('pencil')}</button>
        <button class="icon-btn small danger" type="button" data-drop aria-label="Remove ${esc(t.name)}">${icon('trash-2')}</button>` : ''}</span>
      <input class="switch" type="checkbox" role="switch" aria-label="Measure ${esc(t.name)}"${t.enabled ? ' checked' : ''}>
    </li>`;
  }

  const indexOf = (node) => Number(node.closest('[data-i]').dataset.i);
  const move = (from, to) => {
    if (to < 0 || to >= items.length || from === to) return;
    items.splice(to, 0, ...items.splice(from, 1));
  };

  list.addEventListener('click', async (e) => {
    const mover = e.target.closest('[data-move]');
    if (mover) {
      const i = indexOf(mover);
      const to = i + Number(mover.dataset.move);
      move(i, to);
      paint(`[data-i="${to}"] [data-move="${mover.dataset.move}"]:not(:disabled), [data-i="${to}"] [data-move]:not(:disabled)`);
    }
    if (e.target.closest('[data-edit]')) edit(indexOf(e.target));
    if (e.target.closest('[data-drop]')) {
      const t = items[indexOf(e.target)];
      const yes = await ask({ title: `Remove ${t.name}?`, text: 'New tests stop measuring it as soon as you save. Runs that already include it are kept.', confirm: 'Remove it', danger: true });
      if (yes) {
        items = items.filter((x) => x !== t);
        paint();
      }
    }
  });
  list.addEventListener('change', (e) => {
    if (!e.target.matches('.switch')) return;
    const i = indexOf(e.target);
    items[i].enabled = e.target.checked;
    paint(`[data-i="${i}"] .switch`);
  });

  // Dragging is an addition for the mouse. The arrow buttons do the same work.
  let dragged = null;
  list.addEventListener('dragstart', (e) => {
    if (!e.target.closest?.('.grip')) return;
    dragged = indexOf(e.target);
    const item = e.target.closest('.svc');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    e.dataTransfer.setDragImage(item, 20, 20);
    item.dataset.dragged = 'true';
  });
  list.addEventListener('dragover', (e) => {
    const over = e.target.closest('.svc');
    if (dragged === null || !over) return;
    e.preventDefault();
    $$('.svc', list).forEach((n) => delete n.dataset.over);
    const to = Number(over.dataset.i);
    if (to !== dragged) over.dataset.over = to < dragged ? 'before' : 'after';
  });
  list.addEventListener('drop', (e) => {
    const over = e.target.closest('.svc');
    if (dragged === null || !over) return;
    e.preventDefault();
    move(dragged, Number(over.dataset.i));
    dragged = null;
    paint();
  });
  list.addEventListener('dragend', () => {
    dragged = null;
    $$('.svc', list).forEach((n) => { delete n.dataset.over; delete n.dataset.dragged; });
  });

  function edit(i = -1) {
    const t = items[i] || { name: '', hint: '', url: 'https://' };
    const box = document.createElement('dialog');
    box.className = 'dialog';
    box.setAttribute('aria-labelledby', 'svc-title');
    box.innerHTML = `<form method="dialog"><h2 id="svc-title">${i < 0 ? 'Add a service' : `Edit ${esc(t.name)}`}</h2>
      <label class="field"><span>Name</span><input name="name" maxlength="30" required value="${esc(t.name)}"></label>
      <label class="field"><span>What it is</span><input name="hint" maxlength="30" placeholder="For example: Bank" value="${esc(t.hint || '')}"></label>
      <label class="field"><span>Address to request</span><input name="url" type="url" maxlength="300" required value="${esc(t.url)}" pattern="https://.+"></label>
      <p class="muted small">Pick a small public file over https, such as /favicon.ico. Every visitor's browser will ask for it several times in each test.</p>
      <p class="form-error" role="alert"></p>
      <div class="dialog-actions"><button class="btn btn-ghost" value="no" formnovalidate>Cancel</button><button class="btn btn-primary" value="yes">${i < 0 ? 'Add to the list' : 'Keep changes'}</button></div></form>`;
    document.body.append(box);
    const form = $('form', box);
    form.addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'yes') return;
      const next = { name: form.elements.name.value.trim(), hint: form.elements.hint.value.trim(), url: form.elements.url.value.trim() };
      const id = i < 0 ? slug(next.name) : t.id;
      const problem = !id ? 'Use at least one letter from a to z in the name.'
        : i < 0 && items.some((x) => x.id === id) ? `There is already a service called ${next.name}.`
        : !URL.canParse(next.url) ? 'That address is not complete.' : '';
      if (problem) {
        e.preventDefault();
        $('.form-error', box).textContent = problem;
        return;
      }
      if (i < 0) items.push({ ...next, id, enabled: true, custom: true });
      else Object.assign(items[i], next);
      paint();
    });
    // The first submit button is Cancel, so Enter has to name the other one.
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        form.requestSubmit($('[value="yes"]', form));
      }
    });
    box.addEventListener('close', () => box.remove());
    box.showModal();
    form.elements.name.focus();
  }

  async function save() {
    take(await api('/api/admin/services', { method: 'PUT', body: { items } }));
    tested.clear();
    toast('Saved. The next test uses this list.');
  }
  function discard() {
    items = saved.map((t) => ({ ...t }));
    paint();
  }

  $('#add', el).addEventListener('click', () => edit());
  $('#defaults', el).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const yes = await ask({ title: 'Restore the original list?', text: 'Services you added are removed, and the ones that came with the site return in their first order.', confirm: 'Restore it', danger: true });
    if (yes) busy(button, async () => { take(await api('/api/admin/services/reset', { method: 'POST', body: {} })); toast('The original list is back.'); });
  });
  $('#test', el).addEventListener('click', (e) => {
    const button = e.currentTarget;
    // The page may only contact services that are saved and switched on.
    const targets = saved.filter((t) => t.enabled);
    busy(button, async () => {
      tested.clear();
      const runner = new PingRunner(targets, { samples: 3, timeoutMs: 5000 });
      const update = (id, value) => { tested.set(id, value); if (el.isConnected) paint(); else runner.abort(); };
      runner.addEventListener('target:start', ({ detail }) => update(detail.target.id, { busy: true }));
      runner.addEventListener('target:done', ({ detail }) => update(detail.target, detail));
      const results = await runner.run();
      if (el.isConnected) toast(`${results.filter((r) => r.ok).length} of ${results.length} answered from your browser.`);
    });
  });

  await load();
}
