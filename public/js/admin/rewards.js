// One day at a time: who leads, whether it is paid, and paying it. Money moves
// here, so every step says what it does before it does it.
import { $, api, esc, fmt, fmtDate, fmtPi, toast } from '../util.js';
import { ask } from '../dialog.js';
import { head, icon, badge, table, person, busy } from './ui.js';

export const title = 'Rewards';

const PAYOUT = {
  paid: ['ok', 'Paid'],
  failed: ['bad', 'Failed'],
};
export const payoutBadge = (status) => badge(...(PAYOUT[status] || ['warn', 'Not finished']));

const shift = (day, by) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const long = (day) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day));

export async function render(el, ctx) {
  el.innerHTML = `${head('Rewards', 'The daily leaderboard and the Pi that goes with it.', `<a class="btn btn-ghost btn-sm" href="/admin/settings?group=Reward">${icon('settings')}Reward settings</a>`)}
    <div id="paused"></div>
    <div class="cols uneven">
      <section>
        <div class="day-bar">
          <button class="icon-btn" type="button" id="prev" aria-label="Previous day">${icon('chevron-left')}</button>
          <label class="day-pick"><span class="sr-only">Day</span><input class="input" type="date" id="day"></label>
          <button class="icon-btn" type="button" id="next" aria-label="Next day">${icon('chevron-right')}</button>
          <b id="day-name"></b>
        </div>
        <div id="board"><div class="skeleton tall"></div></div>
      </section>
      <section>
        <div class="payout" id="payout"></div>
        <h2>The connection to Pi</h2>
        <p>Checks that the server key works, that the wallet opens and that no earlier payment is blocking a new one. Nothing is sent.</p>
        <div class="button-row">
          <button class="btn btn-ghost btn-sm" type="button" id="check">${icon('shield-check')}Check now</button>
          <button class="btn btn-ghost btn-sm" type="button" id="settle">Clear open payments</button>
        </div>
        <div class="report hidden" id="report" role="status"></div>
      </section>
    </div>
    <section><h2>Last payouts</h2><div id="history"></div></section>`;

  let state;
  let day = ctx.params.get('day');
  let board = null;

  async function loadState() {
    state = await api('/api/admin/state');
    if (!el.isConnected) return;
    const on = state.settings.find((s) => s.key === 'rewards.enabled').value;
    $('#paused', el).innerHTML = on ? '' : `<div class="note">${icon('info')}<span><b>The daily reward is switched off.</b> The leaderboard still runs, and you can still pay a day by hand.</span></div>`;
    $('#history', el).innerHTML = state.rewards.length
      ? table([
          { label: 'Day', cell: (r) => `<a href="/admin/rewards?day=${esc(r.day)}">${esc(r.day)}</a>` },
          { label: 'Winner', cell: (r) => person(r.user_id, r.username) },
          { label: 'Score', num: true, cell: (r) => `${fmt(r.score)} ms` },
          { label: 'Amount', num: true, cell: (r) => `${fmtPi(r.amount)} π` },
          { label: 'State', cell: (r) => payoutBadge(r.status) },
          { label: 'Transaction', cell: (r) => (r.txid ? `<code title="${esc(r.txid)}">${esc(r.txid.slice(0, 12))}</code>` : '<span class="muted">none</span>') },
          { label: 'Reason', cell: (r) => (r.error ? `<span class="clip" title="${esc(r.error)}">${esc(r.error)}</span>` : '<span class="muted">none</span>') },
        ], state.rewards)
      : '<p class="muted">Nothing has been paid yet.</p>';
  }

  async function loadDay() {
    const mine = day;
    const today = state.server.today;
    ctx.query({ day: day === state.server.lastCompletedDay ? '' : day });
    $('#day', el).value = day;
    $('#day', el).max = today;
    $('#next', el).disabled = day >= today;
    $('#day-name', el).textContent = day === today ? 'Today, still open' : long(day);
    try {
      const data = await api(`/api/admin/leaderboard?day=${day}`);
      if (mine !== day || !el.isConnected) return;
      board = data;
      $('#board', el).innerHTML = data.entries.length
        ? `<ol class="board bordered">${data.entries.map((e) => `<li class="board-row" data-rank="${e.rank}">
            <span class="board-rank">${e.rank}</span><span class="board-name">${person(e.userId, e.username)}</span>
            <span class="board-runs muted">${e.runs} run${e.runs === 1 ? '' : 's'}${e.canReceivePayments ? '' : ', no wallet permission'}</span>
            <span class="board-score num">${fmt(e.score)} ms</span></li>`).join('')}</ol>`
        : '<div class="blank"><h2>Nobody qualified</h2><p>No run on this day met the rules.</p></div>';
      paintPayout();
    } catch (err) {
      ctx.failed($('#board', el), err, loadDay);
    }
  }

  function paintPayout() {
    const box = $('#payout', el);
    const reward = board.reward;
    const winner = board.entries[0];
    const today = board.day === board.today;
    const amount = `${fmtPi(reward?.amount ?? state.settings.find((s) => s.key === 'rewards.amount').value)} π`;
    const ready = state.server.apiKey && state.server.wallet;

    if (reward?.status === 'paid') {
      box.dataset.state = 'paid';
      box.innerHTML = `<h2>${icon('circle-check')}Paid</h2><p class="payout-sum">${amount}<small>to ${person(reward.user_id, reward.username)}</small></p>
        <ul class="fact-list"><li>When<b>${fmtDate(reward.paid_at)}</b></li><li>Transaction<b><code>${esc((reward.txid || 'unknown').slice(0, 16))}</code></b></li></ul>
        <p class="muted small">The leaderboard of this day is final.</p>`;
      return;
    }
    if (reward) {
      box.dataset.state = reward.status;
      box.innerHTML = `<h2>${icon('triangle-alert')}${reward.status === 'failed' ? 'The payout failed' : 'The payout did not finish'}</h2>
        <p class="payout-sum">${amount}<small>to ${person(reward.user_id, reward.username)}</small></p>
        <p>${esc(reward.error || 'The server did not record a reason. It may still be running.')}</p>
        <div class="button-row"><button class="btn btn-primary btn-sm" type="button" data-pay>Try again</button>
        <button class="btn btn-ghost btn-sm" type="button" data-release>Unlock this day</button></div>
        <p class="muted small" id="pay-live" role="status"></p>`;
      return;
    }
    box.dataset.state = 'open';
    if (!winner) {
      box.innerHTML = '<h2>Nothing to pay</h2><p>There is no winner on this day.</p>';
      return;
    }
    box.innerHTML = `<h2>${today ? 'Leading now' : 'Not paid yet'}</h2>
      <p class="payout-sum">${amount}<small>${today ? 'would go to' : 'to'} ${person(winner.userId, winner.username)}</small></p>
      ${winner.canReceivePayments ? '' : `<p data-tone="warn">${esc(winner.username)} has not allowed the wallet address, so Pi will refuse the payment until they sign in again.</p>`}
      <button class="btn btn-primary" type="button" data-pay${ready ? '' : ' disabled'}>${today ? 'End today early and pay' : `Send ${amount}`}</button>
      ${ready ? '' : '<p class="muted small">Set PI_API_KEY and PI_WALLET_PRIVATE_SEED on the server first. <a href="/admin/system">See System</a></p>'}
      <p class="muted small" id="pay-live" role="status"></p>`;
  }

  async function pay(button) {
    const today = board.day === board.today;
    const who = board.reward?.username || board.entries[0]?.username;
    const amount = `${fmtPi(board.reward?.amount ?? state.settings.find((s) => s.key === 'rewards.amount').value)} π`;
    const yes = await ask({
      title: `Send ${amount} to @${who}?`,
      text: `This pays the winner of ${long(board.day)} from the app wallet.`,
      points: [
        'It moves real funds of the network this server uses, and it cannot be taken back.',
        ...(today ? ['Today is settled at this moment. Runs made later today will not count.'] : []),
      ],
      confirm: `Send ${amount}`,
    });
    if (!yes) return;
    const paying = board.day;
    await busy(button, async () => {
      await api('/api/admin/rewards/pay', { method: 'POST', body: { day: paying } });
      await watch(paying);
    });
    if (!el.isConnected) return;
    await loadState();
    await loadDay();
  }

  // The payment runs on the server. Leaving this page does not stop it.
  async function watch(paying) {
    const until = Date.now() + 4 * 60_000;
    while (Date.now() < until && el.isConnected) {
      const live = $('#pay-live', el);
      if (live) live.textContent = 'Sending. This can take a minute, and it continues if you leave this page.';
      await new Promise((r) => setTimeout(r, 2000));
      const s = await api(`/api/admin/rewards/status?day=${paying}`).catch(() => null);
      if (s?.status === 'paid') return toast(`${fmtPi(s.amount)} π is on its way to @${s.username}.`);
      if (s?.status === 'failed') throw new Error(s.error || 'The payout failed.');
    }
    if (el.isConnected) toast('Still running on the server. Come back in a few minutes to see the result.');
  }

  el.addEventListener('click', async (e) => {
    const payButton = e.target.closest('[data-pay]');
    if (payButton) return pay(payButton);
    const releaseButton = e.target.closest('[data-release]');
    if (!releaseButton) return;
    const yes = await ask({
      title: `Unlock ${board.day}?`,
      text: 'Use this when a payout is stuck. It only lets you try again and never marks anything as paid.',
      confirm: 'Unlock it',
    });
    if (!yes) return;
    busy(releaseButton, async () => {
      const r = await api('/api/admin/rewards/release', { method: 'POST', body: { day: board.day } });
      toast(r.note, 'ok', 9000);
      await loadState();
      await loadDay();
    });
  });

  const report = (tone, lines) => {
    const box = $('#report', el);
    if (!box) return;
    box.classList.remove('hidden');
    box.dataset.kind = tone;
    box.innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
  };

  $('#check', el).addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const r = await api('/api/admin/payout-check');
    const rt = r.runtime || {};
    report(r.ok ? 'ok' : 'bad', [
      `<b>${r.ok ? 'Ready to pay.' : 'Not ready.'}</b> ${esc(r.detail || '')}`,
      r.walletAddress ? `Wallet <code>${esc(r.walletAddress.slice(0, 8))}…${esc(r.walletAddress.slice(-6))}</code>` : '',
      r.incomplete ? `${r.incomplete} open payment${r.incomplete === 1 ? '' : 's'} at Pi. Use "Clear open payments" before paying.` : '',
      `<small>Node ${esc(rt.node || 'unknown')}, ${esc(rt.platform || 'unknown')}, ${esc(rt.libc || 'unknown')}, signing with ${esc(rt.fastSigning || 'unknown')}, pi-backend ${esc(rt.piBackend || 'unknown')}</small>`,
    ].filter(Boolean));
  }));

  $('#settle', el).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const yes = await ask({
      title: 'Clear open payments?',
      text: 'Payments the server started but never finished are completed if they already reached the blockchain, and cancelled if they did not.',
      confirm: 'Clear them',
    });
    if (!yes) return;
    busy(button, async () => {
      const r = await api('/api/admin/rewards/settle-pending', { method: 'POST', body: {} });
      report(r.handled?.some((h) => !h.resolved) ? 'bad' : 'ok', r.found
        ? r.handled.map((h) => `<code>${esc(h.id.slice(0, 12))}</code> ${h.resolved ? esc(h.action) : `failed: ${esc(h.error)}`}`)
        : [esc(r.note)]);
      await loadState();
    });
  });

  const move = (to) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || to > state.server.today) return;
    day = to;
    loadDay();
  };
  $('#prev', el).addEventListener('click', () => move(shift(day, -1)));
  $('#next', el).addEventListener('click', () => move(shift(day, 1)));
  $('#day', el).addEventListener('change', (e) => move(e.target.value));

  await loadState();
  if (!el.isConnected) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) day = state.server.lastCompletedDay;
  await loadDay();
}
