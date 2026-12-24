// Small SVG charts: a line chart with a crosshair, a bar chart and a sparkline.
// Drawn at real pixel size and redrawn when the container changes, so text is
// never scaled. Every chart can be read with a pointer, with the arrow keys and
// as a table.
import { esc, fmt } from './util.js';

const live = new WeakMap();

/** Round step for about `count` gridlines. */
function niceScale(max, count = 4) {
  if (!(max > 0)) return { top: 1, step: 1 };
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw);
  return { top: Math.ceil(max / step) * step, step };
}

const short = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : String(+n.toFixed(2)));

/**
 * @param {HTMLElement} host
 * @param {{ kind?: 'line'|'bar', labels: string[], fullLabels?: string[],
 *   series: { name: string, color: string, points: (number|null)[], dash?: boolean }[],
 *   format?: (n: number) => string, height?: number, label: string, table?: boolean }} opts
 */
export function chart(host, opts) {
  const state = live.get(host) || { at: null };
  state.opts = { kind: 'line', format: (n) => fmt(n), height: 240, table: true, ...opts };
  const { series } = state.opts;
  const some = series.some((s) => s.points.some((n) => Number.isFinite(n)));
  if (!some) {
    host.replaceChildren();
    state.box = null;
    return false;
  }

  if (!state.box) {
    host.innerHTML = `<div class="chart-legend"></div>
      <div class="chart-box" tabindex="0" role="group"><svg aria-hidden="true"></svg><div class="chart-tip" role="status"></div></div>
      <details class="chart-table"><summary>Show as a table</summary><div class="table-scroll keep"></div></details>`;
    state.legend = host.children[0];
    state.box = host.children[1];
    state.svg = state.box.children[0];
    state.tip = state.box.children[1];
    state.table = host.children[2];
    state.table.addEventListener('toggle', () => state.table.open && fillTable(state));
    listen(state);
    new ResizeObserver(() => draw(state)).observe(state.box);
  }

  state.box.style.height = `${state.opts.height}px`;
  state.box.setAttribute('aria-label', `${state.opts.label}. Use the arrow keys to read each point.`);
  state.legend.hidden = series.length < 2;
  state.legend.innerHTML = series
    .map((s) => `<span><i style="--c:${s.color}" data-dash="${Boolean(s.dash)}"></i>${esc(s.name)}</span>`)
    .join('');
  state.table.hidden = !state.opts.table;
  if (state.table.open) fillTable(state);
  live.set(host, state);
  draw(state);
  return true;
}

function fillTable({ table, opts }) {
  const names = opts.fullLabels || opts.labels;
  table.lastElementChild.innerHTML = `<table><thead><tr><th scope="col">${esc(opts.axis || 'Day')}</th>${opts.series
    .map((s) => `<th scope="col">${esc(s.name)}</th>`)
    .join('')}</tr></thead><tbody>${names
    .map((n, i) => `<tr><td>${esc(n)}</td>${opts.series
      .map((s) => `<td class="num">${Number.isFinite(s.points[i]) ? esc(opts.format(s.points[i])) : 'no data'}</td>`)
      .join('')}</tr>`)
    .join('')}</tbody></table>`;
}

function draw(state) {
  const { svg, box, opts } = state;
  const W = box.clientWidth;
  const H = box.clientHeight;
  if (!W || !H) return;

  const n = opts.labels.length;
  const values = opts.series.flatMap((s) => s.points).filter(Number.isFinite);
  const { top, step } = niceScale(Math.max(...values), H < 180 ? 3 : 4);
  const ticks = [];
  for (let v = 0; v <= top + step / 1e3; v += step) ticks.push(v);

  const pad = { t: 10, r: 8, b: 26, l: 12 + Math.max(...ticks.map((t) => short(t).length)) * 7.2 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const bar = opts.kind === 'bar';
  const slot = iw / n;
  const x = (i) => (bar ? pad.l + slot * (i + 0.5) : pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw));
  const y = (v) => pad.t + ih - (v / top) * ih;
  Object.assign(state, { x, y, pad, iw, ih, n, bar, slot });

  const grid = ticks
    .map((t) => `<line class="${t ? 'c-grid' : 'c-axis'}" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}"/>
      <text x="${pad.l - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`)
    .join('');

  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 74))));
  const axis = opts.labels
    .map((l, i) => {
      if ((n - 1 - i) % every) return '';
      const anchor = !bar && i === n - 1 ? 'end' : !bar && i === 0 ? 'start' : 'middle';
      return `<text x="${x(i)}" y="${H - 6}" text-anchor="${anchor}">${esc(l)}</text>`;
    })
    .join('');

  const marks = opts.series
    .map((s) => {
      if (bar) {
        const w = Math.max(2, Math.min(26, slot - 2));
        return s.points
          .map((v, i) => {
            if (!v) return '';
            const r = Math.min(3, w / 2, y(0) - y(v));
            return `<path fill="${s.color}" data-i="${i}" d="M${x(i) - w / 2} ${y(0)}V${y(v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z"/>`;
          })
          .join('');
      }
      let pen = false;
      const d = s.points
        .map((v, i) => {
          if (!Number.isFinite(v)) { pen = false; return ''; }
          const cmd = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
          pen = true;
          return cmd;
        })
        .join('');
      // A measurement with no neighbour would be invisible as a line.
      const lone = s.points
        .map((v, i) => (Number.isFinite(v) && !Number.isFinite(s.points[i - 1]) && !Number.isFinite(s.points[i + 1])
          ? `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${s.color}"/>` : ''))
        .join('');
      return `<path class="c-line${s.dash ? ' c-prev' : ''}" stroke="${s.color}" d="${d}"/>${lone}`;
    })
    .join('');

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = grid + marks + axis + '<g class="c-focus"></g>';
  if (state.at !== null) focus(state, Math.min(state.at, n - 1));
}

function focus(state, i) {
  const { opts, svg, tip, box, x, y, pad, ih, bar } = state;
  state.at = i;
  const layer = svg.querySelector('.c-focus');
  if (!layer) return;
  layer.innerHTML =
    (bar ? '' : `<line class="c-cross" x1="${x(i)}" x2="${x(i)}" y1="${pad.t}" y2="${pad.t + ih}"/>`) +
    (bar ? '' : opts.series
      .filter((s) => Number.isFinite(s.points[i]))
      .map((s) => `<circle cx="${x(i)}" cy="${y(s.points[i])}" r="4.5" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`)
      .join(''));
  svg.querySelectorAll('path[data-i]').forEach((p) => (p.style.opacity = Number(p.dataset.i) === i ? '1' : '0.45'));

  tip.innerHTML = `${esc((opts.fullLabels || opts.labels)[i])}${opts.series
    .map((s) => `<b>${Number.isFinite(s.points[i]) ? esc(opts.format(s.points[i])) : 'no data'}</b>${opts.series.length > 1 ? esc(s.name) : ''}`)
    .join('')}`;
  tip.dataset.on = 'true';
  const left = x(i) + 14 + tip.offsetWidth > box.clientWidth ? x(i) - 14 - tip.offsetWidth : x(i) + 14;
  tip.style.transform = `translate(${Math.max(0, left)}px, ${pad.t}px)`;
}

function blur(state) {
  state.at = null;
  state.tip.dataset.on = 'false';
  const layer = state.svg.querySelector('.c-focus');
  if (layer) layer.innerHTML = '';
  state.svg.querySelectorAll('path[data-i]').forEach((p) => (p.style.opacity = ''));
}

function listen(state) {
  const { box } = state;
  const at = (e) => {
    const px = e.clientX - box.getBoundingClientRect().left - state.pad.l;
    const i = state.bar ? Math.floor(px / state.slot) : Math.round((px / state.iw) * (state.n - 1));
    focus(state, Math.max(0, Math.min(state.n - 1, i)));
  };
  box.addEventListener('pointermove', at);
  box.addEventListener('pointerdown', at);
  box.addEventListener('pointerleave', () => blur(state));
  box.addEventListener('blur', () => blur(state));
  box.addEventListener('keydown', (e) => {
    const from = state.at ?? state.n;
    const to = { ArrowLeft: from - 1, ArrowRight: (state.at ?? -1) + 1, Home: 0, End: state.n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    focus(state, Math.max(0, Math.min(state.n - 1, to)));
  });
}

/** Trend without axes, for beside a figure that carries the number. */
export function sparkline(points, color = 'var(--dl)') {
  const known = points.filter(Number.isFinite);
  if (known.length < 2) return '';
  const W = 120;
  const H = 34;
  const max = Math.max(...known);
  const min = Math.min(...known);
  const x = (i) => (i / (points.length - 1)) * (W - 6) + 3;
  const y = (v) => (max === min ? H / 2 : H - 4 - ((v - min) / (max - min)) * (H - 8));
  let pen = false;
  const d = points
    .map((v, i) => {
      if (!Number.isFinite(v)) return '';
      const cmd = `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
      return cmd;
    })
    .join('');
  const last = points.findLastIndex(Number.isFinite);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(last)}" cy="${y(points[last])}" r="2.8" fill="${color}"/></svg>`;
}

export function barWidth(value, max) {
  if (!max || !value) return '0%';
  return Math.max(3, Math.round((value / max) * 100)) + '%';
}
