import { $, $$, api, esc, fmt, fmtInt, fmtPi, fmtPct, countTo } from '../util.js';
import { chart, sparkline } from '../chart.js';
import { head, icon, person } from './ui.js';
import { activityList } from './activity.js';

export const title = 'Overview';

const RANGES = [7, 30, 90];
const dayText = (key, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(key));

const KPIS = [
  { key: 'runs', label: 'Runs', format: fmtInt, points: (d) => d.runs, href: '/admin/runs' },
  { key: 'visitors', label: 'Visitors who tested', format: fmtInt, points: (d) => d.visitors },
  { key: 'users', label: 'New accounts', format: fmtInt, points: (d) => d.users, href: '/admin/users?sort=newest' },
  { key: 'latency', label: 'Average latency', unit: 'ms', format: fmt, points: (d) => d.latency, lowerIsBetter: true },
  { key: 'donated', label: 'Donated', unit: 'π', format: fmtPi, points: (d) => d.donated, href: '/admin/donations' },
  { key: 'paid', label: 'Paid out as rewards', unit: 'π', format: fmtPi, href: '/admin/rewards' },
];

export async function render(el, ctx) {
  const chosen = RANGES.includes(Number(ctx.params.get('days'))) ? Number(ctx.params.get('days')) : 30;
  el.innerHTML = `${head('Overview', '', `<div class="segment" role="group" aria-label="Period">${RANGES
    .map((n) => `<button type="button" data-days="${n}" aria-pressed="${n === chosen}">${n} days</button>`)
    .join('')}</div>`)}
    <div id="ov" aria-busy="true"><div class="skeleton tall"></div></div>`;

  let days = chosen;
  let turn = 0;
  const box = $('#ov', el);

  async function load() {
    const mine = ++turn;
    try {
      const data = await api(`/api/admin/overview?days=${days}`);
      if (mine === turn && box.isConnected) paint(box, data);
    } catch (err) {
      ctx.failed(box, err, load);
    }
  }

  el.addEventListener('click', (e) => {
    const button = e.target.closest('[data-days]');
    if (!button) return;
    days = Number(button.dataset.days);
    $$('[data-days]', el).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    ctx.query({ days: days === 30 ? '' : String(days) });
    load();
  });
  await load();
}

function paint(box, d) {
  if (!$('#kpis', box)) {
    box.innerHTML = `
      <section id="attention"></section>
      <div class="kpis" id="kpis"></div>
      <div class="cols">
        <section><h2>Runs a day</h2><div id="c-runs"></div></section>
        <section><h2>Average latency a day</h2><div id="c-latency"></div></section>
      </div>
      <div class="cols">
        <section><div class="sub-head"><h2>Services, last 24 hours</h2><a href="/admin/services">Manage</a></div><ul class="reach" id="reach"></ul></section>
        <section><div class="sub-head"><h2>Latest activity</h2><a href="/admin/activity">See all</a></div><div id="acts"></div></section>
      </div>`;
  }

  paintAttention($('#attention', box), d);
  paintKpis($('#kpis', box), d);

  const labels = d.series.map((r) => dayText(r.day, { day: 'numeric', month: 'short' }));
  const fullLabels = d.series.map((r) => dayText(r.day, { weekday: 'long', day: 'numeric', month: 'long' }));
  const before = `The ${d.days} days before`;
  chart($('#c-runs', box), {
    label: 'Runs a day', labels, fullLabels, height: 230,
    series: [
      { name: 'This period', color: 'var(--dl)', points: d.series.map((r) => r.runs) },
      { name: before, color: 'var(--text-3)', dash: true, points: d.previousSeries.map((r) => r.runs) },
    ],
    format: fmtInt,
  }) || empty($('#c-runs', box));
  chart($('#c-latency', box), {
    label: 'Average latency a day', labels, fullLabels, height: 230,
    series: [
      { name: 'This period', color: 'var(--lat)', points: d.series.map((r) => r.latency) },
      { name: before, color: 'var(--text-3)', dash: true, points: d.previousSeries.map((r) => r.latency) },
    ],
    format: (n) => `${fmt(n)} ms`,
  }) || empty($('#c-latency', box));

  $('#reach', box).innerHTML = d.services
    .map((s) => {
      const tone = s.reach === null ? '' : s.reach >= 90 ? 'ok' : s.reach >= 60 ? 'warn' : 'bad';
      return `<li><b>${esc(s.name)}</b><span class="meter" aria-hidden="true"><i data-tone="${tone}" style="width:${s.reach ?? 0}%"></i></span>
        <span class="num" data-tone="${tone}">${s.reach === null ? 'no runs' : fmtPct(s.reach)}</span></li>`;
    })
    .join('');
  $('#acts', box).innerHTML = d.activity.length ? activityList(d.activity) : '<p class="muted">Nothing has been changed yet.</p>';
  box.setAttribute('aria-busy', 'false');
}

const empty = (host) => (host.innerHTML = '<div class="chart-empty">No runs in this period.</div>');

function paintAttention(host, d) {
  const count = $('#attention-count');
  count.textContent = d.attention.length;
  count.classList.toggle('hidden', !d.attention.length);
  const leader = d.leader
    ? `Leading today: ${person(d.leader.user_id, d.leader.username)} with <b class="num">${fmt(d.leader.score)} ms</b>.`
    : 'Nobody has qualified for today\'s leaderboard yet.';
  host.innerHTML = d.attention.length
    ? `<h2>Needs you</h2><ul class="attention">${d.attention
        .map((a) => `<li data-kind="${a.tone}"><a href="${esc(a.href)}">${icon(a.tone === 'bad' ? 'circle-alert' : 'triangle-alert')}
          <span><b>${esc(a.title)}</b>${esc(a.text)}</span>${icon('arrow-right')}</a></li>`)
        .join('')}</ul><p class="leader">${leader}</p>`
    : `<div class="allclear">${icon('circle-check')}<span><b>Nothing needs you right now.</b> ${leader}</span></div>`;
}

function paintKpis(host, d) {
  if (!host.children.length) {
    host.innerHTML = KPIS.map((k) => {
      const tag = k.href ? 'a' : 'div';
      return `<${tag} class="kpi" data-k="${k.key}"${k.href ? ` href="${k.href}"` : ''}><span>${k.label}</span>
        <b><span class="v num"></span>${k.unit ? ` <small>${k.unit}</small>` : ''}</b><em></em><div class="kpi-spark"></div></${tag}>`;
    }).join('');
  }
  for (const k of KPIS) {
    const el = $(`[data-k="${k.key}"]`, host);
    const now = d.now[k.key];
    const v = $('.v', el);
    if (k.key === 'latency' && Number.isFinite(now)) countTo(v, now);
    else v.textContent = now === null ? 'none' : k.format(now);
    $('em', el).innerHTML = change(now, d.before[k.key], k, d.days);
    $('.kpi-spark', el).innerHTML = k.points ? sparkline(d.series.map(k.points), k.key === 'latency' ? 'var(--lat)' : 'var(--dl)') : '';
  }
}

function change(now, before, k, days) {
  if (now === null || now === undefined || !before) return now ? `nothing in the ${days} days before` : 'nothing yet';
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return `the same as the ${days} days before`;
  const up = pct > 0;
  // A percent or two is noise, so it gets no colour.
  const tone = Math.abs(pct) < 5 ? '' : up === !k.lowerIsBetter ? 'ok' : 'warn';
  return `<span data-tone="${tone}">${icon(up ? 'arrow-up' : 'arrow-down')}${Math.abs(pct)}%</span> ${up ? 'more' : 'less'} than the ${days} days before`;
}

