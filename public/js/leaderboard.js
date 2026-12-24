import { $, $$, api, fmt, fmtPi, toast, esc } from './util.js';
import { share } from './share.js';

let cfg = null;
let day = 'today'; // 'today', 'yesterday' or a date
let state = null;

export function initLeaderboard(publicConfig) {
  cfg = publicConfig.rewards || { enabled: false };

  $('#board-days')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    $$('#board-days button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    day = btn.dataset.day;
    load();
  });

  // The leaderboard page steps through dates instead.
  $('#day-prev')?.addEventListener('click', () => step(-1));
  $('#day-next')?.addEventListener('click', () => step(1));

  $('#reward-claim')?.addEventListener('click', claim);
  $('#board-share')?.addEventListener('click', shareStanding);

  document.addEventListener('pi:auth-changed', load);
  load();
}

function targetDay() {
  if (!state) return undefined;
  return day === 'yesterday' ? state.lastCompletedDay : day === 'today' ? state.today : day;
}

const LOOK_BACK = 14;
const shift = (date, by) => new Date(Date.parse(date) + by * 86_400_000).toISOString().slice(0, 10);

export function showDay(date) {
  day = date;
  return load();
}

function step(by) {
  if (!state) return;
  const next = shift(state.day, by);
  if (next > state.today || next < shift(state.today, -LOOK_BACK)) return;
  showDay(next === state.today ? 'today' : next);
}

const longDay = (date, options = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(date));

export async function load() {
  const list = $('#board-list');
  if (!list) return;

  const query = state ? `?day=${encodeURIComponent(targetDay())}` : '';
  try {
    state = await api('/api/rewards/leaderboard' + query);
  } catch {
    return;
  }

  render();
}

function render() {
  const list = $('#board-list');
  const empty = $('#board-empty');
  const title = $('#board-title');
  const note = $('#board-note');

  if (title) title.textContent = !state.settled ? 'Today so far' : state.day === state.lastCompletedDay ? 'Yesterday' : longDay(state.day);
  if (note) {
    if (state.frozenAt) {
      note.textContent = 'Settled early. The board froze when the reward was paid.';
    } else if (state.settled) {
      note.textContent = 'Final standings.';
    } else {
      note.textContent = 'Still open. Standings change as people test.';
    }
  }

  renderStepper();
  renderPodium();

  if (!state.entries.length) {
    list.innerHTML = '';
    empty?.classList.remove('hidden');
  } else {
    empty?.classList.add('hidden');
    list.innerHTML = state.entries
      .map((entry) => {
        const mine = Boolean(state.you) && state.you.username === entry.username;
        return `<li class="board-row" data-key="${esc(entry.username)}" data-rank="${entry.rank}" data-mine="${mine}">
          <span class="board-rank">${entry.rank}</span>
          <span class="board-name">@${esc(entry.username || 'pioneer')}</span>
          <span class="board-runs muted">${entry.runs} run${entry.runs === 1 ? '' : 's'}</span>
          <span class="board-score num">${fmt(entry.score)} ms</span>
        </li>`;
      })
      .join('') + standingRow();
  }

  renderReward();
  $('#board-share')?.classList.toggle('hidden', !state.entries.length);
}

function renderStepper() {
  const label = $('#day-label');
  if (!label) return;
  label.textContent = longDay(state.day, { weekday: 'short', day: 'numeric', month: 'short' });
  $('#day-next').disabled = state.day >= state.today;
  $('#day-prev').disabled = state.day <= shift(state.today, -LOOK_BACK);
}

function renderPodium() {
  const host = $('#podium');
  if (!host) return;
  host.classList.toggle('hidden', !state.entries.length);
  host.innerHTML = state.entries
    .slice(0, 3)
    .map((e) => `<div class="podium-step" data-rank="${e.rank}">
      <b>@${esc(e.username || 'pioneer')}</b>
      <span class="num">${fmt(e.score)} ms</span>
      <span class="podium-block">${e.rank}</span>
    </div>`)
    .join('');
  renderStanding();
}

/** The "where you stand" column of the leaderboard page. */
function renderStanding() {
  const host = $('#standing');
  if (!host) return;
  const you = state.you;
  const row = (label, value, note = '') => `<li>${label}<b>${value}</b>${note ? `<small>${note}</small>` : ''}</li>`;
  if (!you) {
    host.innerHTML = '<p>Sign in with Pi to see your place here.</p>';
  } else if (you.excluded) {
    host.innerHTML = '<p>This account has been taken off the leaderboard. Write to us if you think that is a mistake.</p>';
  } else if (!you.rank) {
    host.innerHTML = `<p>${state.settled ? 'You had no qualifying run that day.' : 'No qualifying run yet today.'}</p>${
      state.settled ? '' : '<a class="btn btn-primary btn-sm" href="/#latency">Run the latency test</a>'}`;
  } else {
    host.innerHTML = `<ul class="fact-list">
      ${row('Place', `${you.rank} of ${state.ranked}`)}
      ${row('Your score', `${fmt(you.score)} ms`)}
      ${you.behind === null ? '' : row('To move up', `${fmt(you.behind)} ms`, 'The gap to the person above you.')}
    </ul>`;
  }
}

/** Your own line when you qualified but are below the published rows. */
function standingRow() {
  const you = state.you;
  if (!you?.rank || you.rank <= state.entries.length) return '';
  return `<li class="board-row" data-key="you" data-mine="true">
    <span class="board-rank">${you.rank}</span>
    <span class="board-name">@${esc(you.username)}</span>
    <span class="board-runs muted">of ${state.ranked}</span>
    <span class="board-score num">${fmt(you.score)} ms</span>
  </li>`;
}

async function shareStanding() {
  if (!state) return;

  const you = state.you;
  const top = state.entries[0];
  const brand = document.querySelector('[data-brand-name]')?.textContent || 'Internet Speed';

  const lines =
    you?.rank
      ? [
          `I'm #${you.rank} on the ${brand} latency leaderboard for ${state.day}.`,
          top ? `Leader: @${top.username} at ${fmt(top.score)} ms.` : null,
          'Think your connection is faster? Prove it:',
          location.origin,
        ]
      : [
          `${brand} latency leaderboard for ${state.day}`,
          top ? `Current leader: @${top.username} at ${fmt(top.score)} ms.` : 'No entries yet.',
          'Measure yours:',
          location.origin,
        ];

  await share({ title: `${brand} leaderboard`, message: lines.filter(Boolean).join('\n') });
}

function renderReward() {
  const bar = $('#reward-bar');
  const claimBtn = $('#reward-claim');
  const title = $('#reward-title');
  const note = $('#reward-note');
  if (!bar) return;

  if (!state.reward.enabled) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  title.textContent = `Daily reward: ${fmtPi(state.reward.amount)} π`;
  claimBtn.classList.add('hidden');

  if (state.reward.status === 'paid') {
    note.textContent = `Already paid to @${esc(state.reward.claimedBy || 'the winner')}.`;
    bar.dataset.state = 'paid';
    return;
  }
  if (['processing', 'creating', 'submitting', 'completing'].includes(state.reward.status)) {
    note.textContent = 'A payout is being processed for this day.';
    bar.dataset.state = 'processing';
    return;
  }

  if (state.reward.claimable) {
    bar.dataset.state = 'claimable';

    if (state.you && state.you.canReceivePayments === false) {
      note.textContent =
        'You topped the board that day. Before the reward can be sent, sign in again and approve wallet access. Pi needs that permission to pay you.';
      claimBtn.textContent = 'Approve wallet access';
      claimBtn.classList.remove('hidden');
      claimBtn.dataset.action = 'reauth';
      return;
    }

    note.textContent = 'You topped the board that day. Claim it and Pi sends it straight to your wallet.';
    claimBtn.textContent = 'Claim reward';
    claimBtn.dataset.action = 'claim';
    claimBtn.classList.remove('hidden');
    return;
  }

  bar.dataset.state = 'idle';
  if (!state.you) {
    note.textContent = 'Sign in with Pi to compete for the daily reward.';
  } else if (!state.settled) {
    note.textContent = 'The day has to finish before the reward can be claimed.';
  } else if (state.you.isWinner) {
    note.textContent = 'The claim window for this day has closed.';
  } else {
    note.textContent = 'Awarded to whoever tops the board when the day ends.';
  }
}

async function claim() {
  const btn = $('#reward-claim');

  if (btn.dataset.action === 'reauth') {
    document.dispatchEvent(new CustomEvent('pi:sign-in-requested'));
    return;
  }

  btn.disabled = true;
  const previous = btn.textContent;
  btn.textContent = 'Paying…';

  try {
    const day = state.day;
    await api('/api/rewards/claim', { method: 'POST', body: { day } });
    btn.textContent = 'Sending…';

    const deadline = Date.now() + 4 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2500));
      const s = await api(`/api/rewards/status?day=${encodeURIComponent(day)}`).catch(() => null);
      if (!s) continue;
      if (s.status === 'paid') {
        toast('Your reward is on its way to your wallet.');
        await load();
        return;
      }
      if (s.status === 'failed') {
        toast(s.error || 'The payout failed. Please try again later.', 'bad', 10000);
        await load();
        return;
      }
    }
    toast('Still processing. Reload the page in a moment to see the result.', 'bad', 9000);
  } catch (err) {
    toast(err.message, 'bad', 9000);
  } finally {
    btn.disabled = false;
    btn.textContent = previous;
  }
}

