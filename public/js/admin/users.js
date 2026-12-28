import { $, api, esc, ago, fmt, fmtDate, fmtInt, fmtPi, latencyTone, medianOf, toast } from '../util.js';
import { ask } from '../dialog.js';
import { chart } from '../chart.js';
import { listView, table, badge, head, icon, person, place, busy, expander, bindExpand, samplesMarkup } from './ui.js';
import { donationBadge } from './donations.js';
import { payoutBadge } from './rewards.js';
import { removeRun } from './runs.js';

export const title = 'Accounts';

const tags = (u) => [
  u.isAdmin ? badge('info', 'Administrator') : '',
  u.excluded ? badge('bad', 'Off the leaderboard') : '',
].join(' ');

export function render(el, ctx) {
  if (ctx.rest[0]) return renderOne(el, ctx, ctx.rest[0]);
  listView(el, ctx, {
    title: 'Accounts',
    text: 'Everyone who has signed in with Pi.',
    url: '/api/admin/users',
    search: 'Username',
    noun: ['account', 'accounts'],
    empty: ['No accounts yet', 'People appear here after they sign in with Pi for the first time.'],
    filters: [
      { name: 'only', label: 'Show', options: [['', 'Everyone'], ['wallet', 'Can receive a reward'], ['excluded', 'Off the leaderboard']] },
      { name: 'sort', label: 'Order', options: [['', 'Last seen'], ['newest', 'Newest'], ['runs', 'Most runs'], ['name', 'Name']] },
    ],
    render: ({ items }) => table(
      [
        { label: 'Account', cell: (u) => `${person(u.id, u.username)} ${tags(u)}` },
        { label: 'Runs', num: true, cell: (u) => fmtInt(u.runs) },
        { label: 'Rewards won', num: true, cell: (u) => fmtInt(u.wins) },
        { label: 'Can receive Pi', cell: (u) => (u.canReceivePayments ? 'Yes' : '<span class="muted">No wallet permission</span>') },
        { label: 'First seen', cell: (u) => ago(u.firstSeen) },
        { label: 'Last seen', cell: (u) => ago(u.lastSeen) },
      ],
      items
    ),
  });
}

async function renderOne(el, ctx, id) {
  el.innerHTML = '<div class="skeleton tall"></div>';
  let data;
  try {
    data = await api(`/api/admin/users/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err.status !== 404) return ctx.failed(el, err, () => renderOne(el, ctx, id));
    el.innerHTML = '<div class="blank"><h1>No such account</h1><p>It may have been removed.</p><a class="btn btn-primary" href="/admin/users">All accounts</a></div>';
    return;
  }
  if (!el.isConnected) return;
  const { user: u, runs, rewards, donations, names } = data;
  ctx.title('@' + u.username);

  const trend = [...runs].reverse().map((r) => ({ at: r.created_at, m: medianOf(r.samples) })).filter((r) => r.m !== null);
  el.innerHTML = `<a class="back" href="/admin/users">${icon('arrow-left')}All accounts</a>
    ${head('@' + u.username, tags(u), `
      <button class="btn btn-ghost btn-sm" type="button" id="kick"${u.sessions ? '' : ' disabled'}>${icon('log-out')}Sign out everywhere</button>
      <button class="btn ${u.excluded ? 'btn-primary' : 'btn-danger'} btn-sm" type="button" id="exclude">${icon(u.excluded ? 'undo-2' : 'ban')}${u.excluded ? 'Put back on the leaderboard' : 'Take off the leaderboard'}</button>`)}
    <div class="cols uneven">
      <section><h2>Latency of the last runs</h2><div id="trend">${trend.length > 1 ? '' : '<div class="chart-empty">Two runs are needed to draw a trend.</div>'}</div></section>
      <section><h2>Account</h2><ul class="fact-list">
        <li>First seen<b>${fmtDate(u.firstSeen)}</b></li>
        <li>Last seen<b>${ago(u.lastSeen)}</b></li>
        <li>Signed in on<b>${u.sessions === 1 ? '1 device' : `${u.sessions} devices`}</b></li>
        <li>Can receive a reward<b>${u.canReceivePayments ? 'Yes' : 'No'}</b>${u.canReceivePayments ? '' : '<small>They have to sign in again and allow the wallet address.</small>'}</li>
        <li>Permissions given<b>${esc((u.scopes || 'none').split(/[ ,]+/).join(', '))}</b></li>
      </ul></section>
    </div>
    <section><h2>Last runs</h2><div id="runs">${runs.length ? table(
      [
        { label: 'When', cell: (r) => fmtDate(r.created_at) },
        { label: 'Median', num: true, cell: (r) => { const m = medianOf(r.samples); return `<span data-tone="${latencyTone(m)}">${m === null ? 'no reply' : `${fmt(m)} ms`}</span>`; } },
        { label: 'Answered', num: true, cell: (r) => `${r.samples.filter((s) => s.ok).length} of ${r.samples.length}` },
        { label: 'Took', num: true, cell: (r) => (r.duration_ms ? `${fmt(r.duration_ms / 1000)} s` : 'unknown') },
        { label: 'Provider', cell: (r) => esc(r.isp) || 'Unknown' },
        { label: 'Place', cell: (r) => esc(place(r)) },
        { name: 'Actions', cell: (r, i) => `${expander(i, 'Show every service')}<button class="icon-btn small danger" type="button" data-remove="${r.id}" aria-label="Delete this run">${icon('trash-2')}</button>` },
      ], runs, { expand: (r) => samplesMarkup(r, names) }) : '<p class="muted">No runs on this account.</p>'}</div></section>
    <div class="cols">
      <section><h2>Rewards</h2>${rewards.length ? table([
        { label: 'Day', cell: (r) => `<a href="/admin/rewards?day=${esc(r.day)}">${esc(r.day)}</a>` },
        { label: 'Amount', num: true, cell: (r) => `${fmtPi(r.amount)} π` },
        { label: 'State', cell: (r) => payoutBadge(r.status) },
      ], rewards) : '<p class="muted">Has not won a day yet.</p>'}</section>
      <section><h2>Donations</h2>${donations.length ? table([
        { label: 'When', cell: (d) => fmtDate(d.created_at) },
        { label: 'Amount', num: true, cell: (d) => `${fmtPi(d.amount)} π` },
        { label: 'State', cell: (d) => donationBadge(d.status) },
      ], donations) : '<p class="muted">Has not donated.</p>'}</section>
    </div>`;

  if (trend.length > 1) {
    chart($('#trend', el), {
      label: `Median latency of @${u.username}`, axis: 'Run', height: 220,
      labels: trend.map((r) => new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })),
      fullLabels: trend.map((r) => fmtDate(r.at)),
      series: [{ name: 'Median latency', color: 'var(--lat)', points: trend.map((r) => r.m) }],
      format: (n) => `${fmt(n)} ms`,
    });
  }

  bindExpand($('#runs', el));
  const reload = () => renderOne(el, ctx, id);
  $('#runs', el).addEventListener('click', async (e) => {
    const button = e.target.closest('[data-remove]');
    if (button && (await removeRun(button))) reload();
  });

  $('#kick', el).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const yes = await ask({
      title: `Sign @${u.username} out everywhere?`,
      text: 'They can sign in again at any time. Nothing else changes.',
      confirm: 'Sign them out',
    });
    if (!yes) return;
    busy(button, async () => {
      await api(`/api/admin/users/${encodeURIComponent(id)}/sign-out`, { method: 'POST', body: {} });
      toast(`@${u.username} is signed out.`);
      reload();
    });
  });

  $('#exclude', el).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const answer = u.excluded
      ? await ask({ title: `Put @${u.username} back?`, text: 'Their runs count for the leaderboard again, including the ones made in the meantime.', confirm: 'Put them back' })
      : await ask({
          title: `Take @${u.username} off the leaderboard?`,
          text: 'They can keep testing and see their own results, but they are not ranked and cannot win.',
          points: ['They will see a note about it on the leaderboard page.', 'Days that are already paid do not change.'],
          input: { label: 'Reason, for the activity log', placeholder: 'For example: impossible timings' },
          confirm: 'Take them off',
          danger: true,
        });
    if (!answer) return;
    busy(button, async () => {
      await api(`/api/admin/users/${encodeURIComponent(id)}/exclude`, { method: 'POST', body: { excluded: !u.excluded, reason: answer.value } });
      toast(u.excluded ? `@${u.username} is ranked again.` : `@${u.username} is off the leaderboard.`);
      reload();
    });
  });
}
