// /leaderboard: any of the last two weeks, day by day, and who won them.
import { $, api, fmt, fmtPi, esc } from './util.js';
import { ready } from './site.js';
import { initLeaderboard, showDay } from './leaderboard.js';

const day = (key) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(key));

init();

async function init() {
  $('#winners-body').addEventListener('click', (e) => {
    const button = e.target.closest('button[data-day]');
    if (!button) return;
    showDay(button.dataset.day);
    $('#board-title').scrollIntoView({ block: 'center' });
  });
  loadWinners();
  const cfg = await ready;
  if (cfg) initLeaderboard(cfg);
}

async function loadWinners() {
  const { items } = await api('/api/rewards/archive').catch(() => ({ items: [] }));
  $('#winners').classList.toggle('hidden', !items.length);
  $('#winners-empty').classList.toggle('hidden', items.length > 0);
  $('#winners-body').innerHTML = items
    .map((w) => `<tr>
      <td data-label="Day"><button class="link" type="button" data-day="${esc(w.day)}">${day(w.day)}</button></td>
      <td data-label="Winner">@${esc(w.username || 'pioneer')}</td>
      <td class="num" data-label="Score">${fmt(w.score)} ms</td>
      <td class="num" data-label="Reward">${w.paid ? `${fmtPi(w.paid.amount)} π sent` : 'not paid'}</td>
    </tr>`)
    .join('');
}
