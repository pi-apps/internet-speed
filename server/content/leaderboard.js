// /leaderboard: the rules are written from the live settings, so the page always
// says what the server enforces.
import { get as setting } from '../settings.js';
import { esc } from '../util/markup.js';
import { icon } from '../site-nav.js';
import { offsetText } from './pi-network.js';

const BANNER = `<div class="account" id="account-banner" data-state="anon">
  <span class="pi-glyph avatar" aria-hidden="true">π</span>
  <div class="account-text">
    <b id="account-title">Not signed in</b>
    <span class="muted" id="account-note">Your runs are tied to this browser. Sign in with Pi to keep them on your account and enter the leaderboard.</span>
  </div>
  <div class="account-actions">
    <button class="btn btn-primary btn-sm" id="account-signin" type="button">Sign in with Pi</button>
    <button class="btn btn-ghost btn-sm hidden" id="account-signout" type="button">Sign out</button>
  </div>
</div>`;

export function leaderboardPage() {
  const reward = Boolean(setting('rewards.enabled'));
  const amount = `${Number(setting('rewards.amount'))} π`;
  const claim =
    setting('rewards.mode') === 'admin-pays'
      ? 'We send it after the day ends.'
      : `The winner claims it here within ${esc(setting('rewards.claimWindowDays'))} days.`;

  return `<div class="section-head">
  <h1>Leaderboard</h1>
  <p>The lowest average latency of the day wins${reward ? ` ${esc(amount)}` : ''}. Only your best run counts, so measure as often as you like.</p>
</div>

${BANNER}

<div class="side-grid">
  <div>
    <div class="board-head">
      <div>
        <h2 id="board-title">Today so far</h2>
        <p class="muted" id="board-note"></p>
      </div>
      <div class="day-step">
        <button class="icon-btn" id="day-prev" type="button" aria-label="Previous day">${icon('chevron-left')}</button>
        <b id="day-label" aria-live="polite"></b>
        <button class="icon-btn" id="day-next" type="button" aria-label="Next day">${icon('chevron-right')}</button>
      </div>
    </div>

    <div class="podium hidden" id="podium"></div>

    <div class="card panel">
      <ol class="board" id="board-list" data-arrive></ol>
      <div class="board-empty" id="board-empty">Nobody qualified on this day.</div>
      <div class="reward-bar hidden" id="reward-bar">
        <span class="pi-glyph avatar" aria-hidden="true">π</span>
        <div class="reward-text">
          <b id="reward-title">Daily reward</b>
          <span class="muted" id="reward-note"></span>
        </div>
        <button class="btn btn-primary hidden" id="reward-claim" type="button">Claim reward</button>
        <button class="btn btn-ghost hidden" id="board-share" type="button">Share standing</button>
      </div>
    </div>

    <h2 class="section-sub">Past winners</h2>
    <div class="table-scroll" id="winners">
      <table>
        <thead><tr><th scope="col">Day</th><th scope="col">Winner</th><th scope="col">Score</th><th scope="col">Reward</th></tr></thead>
        <tbody id="winners-body"></tbody>
      </table>
    </div>
    <div class="chart-empty hidden" id="winners-empty">No finished day has a winner yet.</div>
  </div>

  <aside>
    <h2>Where you stand</h2>
    <div id="standing"><p>Sign in with Pi to see your place here.</p></div>

    <h2 class="section-sub">The rules</h2>
    <ul class="fact-list">
      <li>Score<b>Average, in ms</b><small>Across every service that answered. Lower is better.</small></li>
      <li>To qualify<b>${esc(setting('rewards.minReachable'))} services</b><small>At least this many must answer in one run.</small></li>
      <li>A new day starts<b>${esc(offsetText(setting('rewards.dayOffsetMinutes')))}</b></li>
      <li>Reward<b>${reward ? esc(amount) + ' a day' : 'Paused'}</b>${reward ? `<small>${claim}</small>` : ''}</li>
      <li>Not ranked<b>Impossible runs</b><small>Round trips faster than ${esc(setting('rewards.minLatencyMs'))} ms, and runs that finish too quickly.</small></li>
    </ul>
    <p class="after-panel"><a href="/pi-network#rewards">How rewards are paid</a></p>
  </aside>
</div>`;
}
