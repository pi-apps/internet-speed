// /status: how often each service answered over the last 24 hours.
import { $, api, fmt, fmtPct, esc } from './util.js';
import './site.js';

const toneOf = (reach) => (reach === null ? 'none' : reach >= 90 ? 'ok' : reach >= 60 ? 'warn' : 'bad');
const hour = (ts) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const sprite = new URL('../vendor/lucide/icons.svg', import.meta.url).pathname;
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="${sprite}#${name}"/></svg>`;

load();
setInterval(() => !document.hidden && load(), 60_000);

async function load() {
  const line = $('#status-line');
  let data;
  try {
    data = await api('/api/stats/status');
  } catch {
    line.dataset.tone = 'bad';
    line.innerHTML = `${icon('circle-alert')}<div><b>We could not reach our own server</b><span>Check your connection, then reload this page.</span></div>`;
    return;
  }

  const measured = data.targets.filter((t) => t.reach !== null);
  const weak = measured.filter((t) => t.reach < 90);
  const [tone, name, title, note] = !data.public
    ? ['ok', 'circle-check', 'This site is up', 'Figures for the services are switched off here.']
    : !measured.length
      ? ['ok', 'circle-check', 'This site is up', 'Nobody has run the latency test in the last 24 hours, so there is nothing to say about the services yet.']
      : !weak.length
        ? ['ok', 'circle-check', 'Everything is answering', `All ${measured.length} services replied to at least 9 in 10 requests.`]
        : ['warn', 'triangle-alert', weak.length === 1 ? `${weak[0].name} is hard to reach` : `${weak.length} services are hard to reach`,
            `${weak.map((t) => `${t.name} answered ${fmtPct(t.reach)}`).join(', ')}. The rest look normal.`];
  line.dataset.tone = tone;
  line.innerHTML = `${icon(name)}<div><b>${esc(title)}</b><span>${esc(note)}</span></div>`;

  $('#uptime').innerHTML = data.targets.map((t) => row(t, data.from)).join('');
  $('#uptime-key').classList.toggle('hidden', !data.public);
  $('#site-up').textContent = span(data.uptime);
  $('#checked').textContent = hour(data.generatedAt);
}

function row(t, from) {
  const cells = t.hours
    .map((h, i) => {
      const reach = h ? (100 * h.reached) / h.samples : null;
      const when = `${hour(from + i * 3_600_000)} to ${hour(from + (i + 1) * 3_600_000)}`;
      return `<i data-v="${toneOf(reach)}" title="${when}: ${h ? `${h.reached} of ${h.samples} answered` : 'no runs'}"></i>`;
    })
    .join('');
  return `<div class="uptime">
    <b>${esc(t.name)}</b>
    <div class="uptime-cells" role="img" aria-label="${esc(t.name)}, last 24 hours: ${t.reach === null ? 'no runs' : `${t.reach}% answered`}">${cells}</div>
    <span class="num">${t.reach === null ? 'no data' : fmtPct(t.reach)}</span>
    <span class="num muted">${t.latency === null ? '' : `${fmt(t.latency)} ms`}</span>
  </div>`;
}

function span(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d} day${d === 1 ? '' : 's'}${h ? `, ${h} h` : ''}`;
  return h ? `${h} h ${m} min` : `${Math.max(1, m)} min`;
}
