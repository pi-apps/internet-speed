// /account: everything this browser (or Pi account) has measured.
import {
  $, $$, api, fmt, fmtDate, fmtDayMonth, esc, toast, localStore, latencyTone, clientInfo, medianOf, connectionRows,
} from './util.js';
import { chart } from './chart.js';
import { ask } from './dialog.js';
import { ready } from './site.js';
import { pi } from './pi.js';

const PAGE = 12;
let runs = [];
let names = {};
let shown = PAGE;

init();

async function init() {
  $('#runs-more').addEventListener('click', () => {
    shown += PAGE;
    paintRuns();
  });
  $('#history-clear').addEventListener('click', clearAll);

  const cfg = await ready;
  names = cfg?.targetNames || {};
  load();
  loadStanding();
  loadConnection();
  document.addEventListener('pi:auth-changed', () => {
    load();
    loadStanding();
  });
}

const nameOf = (id) => names[id] || id;

async function load() {
  try {
    runs = (await api('/api/runs/mine?limit=100')).items || [];
  } catch {
    runs = localStore.read();
  }
  runs = runs.map((r) => ({ ...r, median: medianOf(r.samples) }));
  shown = PAGE;

  const some = runs.length > 0;
  $('#results').classList.toggle('hidden', !some);
  $('#results-empty').classList.toggle('hidden', some);
  if (!some) return;
  paintFigures();
  paintTrend();
  paintRuns();
  paintServices();
}

function paintFigures() {
  const known = runs.filter((r) => r.median !== null);
  const typical = known.map((r) => r.median).sort((a, b) => a - b)[known.length >> 1];
  const best = known.reduce((a, r) => (!a || r.median < a.median ? r : a), null);
  const figure = (value, unit, label) => `<div class="stat">
    <div class="stat-value">${value}${unit ? ` <small>${unit}</small>` : ''}</div><div class="stat-label">${label}</div></div>`;
  $('#figures').innerHTML =
    figure(known.length ? fmt(typical) : 'none', known.length ? 'ms' : '', 'Your usual latency') +
    (best ? figure(fmt(best.median), 'ms', `Your best, on ${fmtDayMonth(best.created_at)}`) : '') +
    (known[0] ? figure(fmt(known[0].median), 'ms', 'Most recent run') : '') +
    figure(runs.length === 100 ? '100+' : runs.length, '', 'Runs kept');
}

function paintTrend() {
  const rows = runs.filter((r) => r.median !== null).slice(0, 60).reverse();
  const enough = rows.length > 1;
  $('#trend-empty').classList.toggle('hidden', enough);
  $('#trend').classList.toggle('hidden', !enough);
  if (!enough) return;
  chart($('#trend'), {
    label: 'Median latency of your last runs',
    axis: 'Run',
    labels: rows.map((r) => fmtDayMonth(r.created_at)),
    fullLabels: rows.map((r) => fmtDate(r.created_at)),
    series: [{ name: 'Median latency', color: 'var(--lat)', points: rows.map((r) => r.median) }],
    format: (n) => `${fmt(n)} ms`,
  });
}

function paintRuns() {
  $('#runs').innerHTML = runs
    .slice(0, shown)
    .map((r) => {
      const ok = r.samples.filter((s) => s.ok).sort((a, b) => a.latency - b.latency);
      const failed = r.samples.filter((s) => !s.ok);
      return `<details class="run" data-key="${esc(r.id ?? r.created_at)}">
        <summary>
          <span class="run-when">${fmtDate(r.created_at)}</span>
          <b class="num" data-tone="${latencyTone(r.median)}">${r.median === null ? 'no reply' : `${fmt(r.median)} ms`}</b>
          <span class="run-note muted">${ok.length} of ${r.samples.length} answered${r.isp ? `, ${esc(r.isp)}` : ''}</span>
        </summary>
        <ul class="run-samples">${ok.map((s) => `<li>${esc(nameOf(s.target))}<b class="num">${fmt(s.latency)} ms</b></li>`).join('')}${
          failed.map((s) => `<li>${esc(nameOf(s.target))}<b data-tone="bad">no reply</b></li>`).join('')}</ul>
      </details>`;
    })
    .join('');
  $('#runs-more').classList.toggle('hidden', shown >= runs.length);
}

// Your average next to everyone else's, so a slow service can be told apart
// from a slow line.
async function paintServices() {
  const mine = new Map();
  for (const r of runs) {
    for (const s of r.samples) {
      const t = mine.get(s.target) || { sum: 0, ok: 0, all: 0 };
      t.all += 1;
      if (s.ok) { t.ok += 1; t.sum += s.latency; }
      mine.set(s.target, t);
    }
  }
  const everyone = await api('/api/stats').then((d) => new Map(d.targets.map((t) => [t.target, t.avg_latency]))).catch(() => new Map());
  const rows = [...mine]
    .map(([id, t]) => ({ id, avg: t.ok ? t.sum / t.ok : null, reach: (100 * t.ok) / t.all, all: everyone.get(id) ?? null }))
    .sort((a, b) => (a.avg ?? 1e9) - (b.avg ?? 1e9));
  $('#services-body').innerHTML = rows
    .map((r) => {
      const gap = r.avg !== null && r.all !== null ? r.avg - r.all : null;
      return `<tr>
        <td data-label="Service">${esc(nameOf(r.id))}</td>
        <td class="num" data-label="You">${r.avg === null ? 'no reply' : `${fmt(r.avg)} ms`}</td>
        <td class="num" data-label="Everyone">${r.all === null ? 'no data' : `${fmt(r.all)} ms`}</td>
        <td class="num" data-label="Difference" data-tone="${gap === null ? '' : gap <= -1 ? 'ok' : gap < 40 ? '' : 'warn'}">${
          gap === null ? 'no data' : Math.abs(gap) < 1 ? 'about the same' : `${fmt(Math.abs(gap))} ms ${gap <= 0 ? 'faster' : 'slower'}`}</td>
        <td class="num" data-label="Answered">${Math.round(r.reach)}%</td>
      </tr>`;
    })
    .join('');
}

async function loadStanding() {
  const host = $('#standing');
  if (!pi.signedIn) {
    host.innerHTML = '<li>Leaderboard<b>Sign in to take part</b></li>';
    return;
  }
  try {
    const { you, ranked } = await api('/api/rewards/leaderboard');
    host.innerHTML = you?.rank
      ? `<li>Today's place<b>${you.rank} of ${ranked}</b></li><li>Today's score<b>${fmt(you.score)} ms</b></li>`
      : "<li>Today's place<b>No qualifying run yet</b></li>";
  } catch {
    host.innerHTML = '';
  }
}

async function loadConnection() {
  const ip = await api('/api/ipinfo').catch(() => null);
  $('#conn-info').innerHTML = connectionRows(ip, clientInfo())
    .map(([k, v]) => `<li>${k}<b>${esc(v) || 'Unknown'}</b></li>`)
    .join('');
}

async function clearAll() {
  const yes = await ask({
    title: 'Delete all your runs?',
    text: pi.signedIn
      ? 'Every run on your Pi account is removed from the server, on all your devices. Today\'s leaderboard place goes with them.'
      : 'Every run made in this browser is removed from the server and from this device.',
    points: ['This cannot be undone. Export them first if you may need them.'],
    confirm: 'Delete my runs',
    danger: true,
  });
  if (!yes) return;
  try {
    await api('/api/runs/mine', { method: 'DELETE' });
    localStore.clear();
    toast('Your runs are deleted.');
    await load();
  } catch (err) {
    toast(err.message, 'bad');
  }
}
