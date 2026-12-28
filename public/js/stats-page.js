// /stats: averages over everyone who tested here.
import { $, api, fmt, fmtPct, fmtInt, latencyTone, esc } from './util.js';
import { ready } from './site.js';
import { chart, barWidth } from './chart.js';

let names = {};
init();

async function init() {
  const [cfg, data] = await Promise.all([ready, api('/api/stats').catch(() => null)]);
  names = cfg?.targetNames || {};
  $('#stats').classList.toggle('hidden', !data);
  $('#stats-off').classList.toggle('hidden', Boolean(data));
  if (!data) return;
  figures(data.overview);
  targets(data.targets);
  hourly(data.hourly);
  providers(data.isps);
}

function figures(o) {
  $('#stats-cards').innerHTML = [
    [o.avg_latency === null ? 'none' : fmt(o.avg_latency), o.avg_latency === null ? '' : 'ms', 'Average latency, every service'],
    [fmtInt(o.runs), '', 'Runs on record'],
    [fmtInt(o.last_24h), '', 'In the last 24 hours'],
    [fmtInt(o.providers), '', 'Internet providers'],
  ]
    .map(([value, unit, label]) => `<div class="stat"><div class="stat-value">${value}${unit ? ` <small>${unit}</small>` : ''}</div><div class="stat-label">${label}</div></div>`)
    .join('');
}

const show = (some, wrap, empty) => {
  $(wrap).classList.toggle('hidden', !some);
  $(empty).classList.toggle('hidden', some);
};

function targets(list) {
  show(list.length > 0, '#target-wrap', '#target-empty');
  const max = Math.max(...list.map((r) => r.avg_latency || 0));
  $('#target-body').innerHTML = list
    .map((r) => `<tr>
      <td data-label="Service">${esc(names[r.target] || r.target)}</td>
      <td class="num" data-label="Average" data-tone="${latencyTone(r.avg_latency)}">${r.avg_latency === null ? 'no reply' : `${fmt(r.avg_latency)} ms`}<span class="bar" style="width:${barWidth(r.avg_latency, max)}"></span></td>
      <td class="num" data-label="Best">${r.best_latency === null ? 'none' : `${fmt(r.best_latency)} ms`}</td>
      <td class="num" data-label="Answered">${fmtPct(r.reach_rate)}</td>
      <td class="num muted" data-label="Measurements">${fmtInt(r.samples)}</td>
    </tr>`)
    .join('');
}

// The server groups by UTC hour. Shown in the reader's own time, because
// "the evening is slow" only means something on your own clock.
function hourly(list) {
  const shift = -new Date().getTimezoneOffset() / 60;
  const byHour = new Array(24).fill(null);
  for (const r of list) byHour[(((r.hour + Math.round(shift)) % 24) + 24) % 24] = r.avg_latency;
  const some = byHour.some(Number.isFinite);
  show(some, '#hourly', '#hourly-empty');
  if (!some) return;
  const label = (h) => `${String(h).padStart(2, '0')}:00`;
  chart($('#hourly'), {
    kind: 'bar',
    label: 'Average latency by hour of the day',
    axis: 'Hour',
    labels: byHour.map((_, h) => String(h).padStart(2, '0')),
    fullLabels: byHour.map((_, h) => `${label(h)} to ${label((h + 1) % 24)}`),
    series: [{ name: 'Average latency', color: 'var(--dl)', points: byHour }],
    format: (n) => `${fmt(n)} ms`,
  });
}

function providers(list) {
  show(list.length > 0, '#isp-wrap', '#isp-empty');
  const max = Math.max(...list.map((r) => r.avg_latency || 0));
  $('#isp-body').innerHTML = list
    .map((r) => `<tr>
      <td data-label="Provider">${esc(r.isp)}</td>
      <td class="num" data-label="Average" data-tone="${latencyTone(r.avg_latency)}">${fmt(r.avg_latency)} ms<span class="bar" style="width:${barWidth(r.avg_latency, max)}"></span></td>
      <td class="num muted" data-label="Runs">${fmtInt(r.runs)}</td>
    </tr>`)
    .join('');
}
