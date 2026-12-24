// /pi-network: how the site uses Pi Network, written from the live settings so
// amounts and rules on the page always match what the server enforces.
import site from '../../config/site.config.js';
import { get as setting } from '../settings.js';
import { esc } from '../util/markup.js';

const pi = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })} π`;

export function offsetText(minutes) {
  const m = Number(minutes) || 0;
  if (!m) return 'midnight UTC';
  const sign = m > 0 ? '+' : '−';
  const abs = Math.abs(m);
  return `midnight UTC${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

export function piNetworkPage() {
  const rewardsOn = Boolean(setting('rewards.enabled'));
  const donationsOn = Boolean(setting('donations.enabled'));
  const adsOn = Boolean(setting('ads.enabled'));
  const network = site.network.name === 'mainnet' ? 'Mainnet' : 'Testnet';
  const minReach = setting('rewards.minReachable');
  const claimDays = setting('rewards.claimWindowDays');
  const adminPays = setting('rewards.mode') === 'admin-pays';

  return `<div class="section-head">
    <h1>Using ${esc(site.brand.name)} with Pi Network</h1>
    <p>Sign in with your Pi account to keep your history on every device, take part in the <a href="/leaderboard">daily leaderboard</a> and support the project in Pi. Here is what each part does and what you share.</p>
  </div>

  <div class="pi-steps">
    <div class="pi-step">
      <span class="pi-step-n">1</span>
      <h2 class="h3">Open it in the Pi Browser</h2>
      <p>The smoothest way in is the Pi Browser app. Sign-in, donations and the share button all use the Pi SDK there. In any other browser you can still sign in through Pi's own page.</p>
    </div>
    <div class="pi-step">
      <span class="pi-step-n">2</span>
      <h2 class="h3">Sign in with Pi</h2>
      <p>Tap <b>Sign in</b> at the top of any page and approve the request. Your runs from before you signed in move to your account automatically.</p>
    </div>
    <div class="pi-step">
      <span class="pi-step-n">3</span>
      <h2 class="h3">Run the latency test</h2>
      <p>Every signed-in run counts towards today's leaderboard, and only your best run of the day is ranked. <a href="/#latency">Start a test</a>.</p>
    </div>
  </div>

  <h2 class="section-sub" id="permissions">What you share when you sign in</h2>
  <div class="table-scroll">
    <table class="data-table">
      <thead><tr><th scope="col">Permission</th><th scope="col">Why we ask</th></tr></thead>
      <tbody>
        <tr><td><code>username</code></td><td>To show your name on the leaderboard and on your history.</td></tr>
        <tr><td><code>payments</code></td><td>Only so you can choose to donate. Every payment has to be approved by you in the Pi Wallet; the site can never take Pi on its own.</td></tr>
        <tr><td><code>wallet_address</code></td><td>Pi needs it to send you a leaderboard reward if you win one. Without it a reward cannot be paid.</td></tr>
      </tbody>
    </table>
  </div>
  <p class="muted">Pi gives this site an identifier that is unique to this app, so your account here cannot be linked to your activity in other Pi apps. We never see your passphrase. Nobody from this site will ever ask for it; anyone who does is trying to steal your Pi.</p>

  <h2 class="section-sub" id="rewards">The daily leaderboard${rewardsOn ? ' and reward' : ''}</h2>
  <div class="grid-2">
    <div>
      <p>Your score for a run is the average round-trip time across the services that answered. Lower is better. Only your best run each day is ranked, and a run needs at least <b>${esc(minReach)}</b> services reachable to qualify.</p>
      <p>The leaderboard day resets at <b>${esc(offsetText(setting('rewards.dayOffsetMinutes')))}</b>. Runs with impossible timings, runs that finish too quickly and runs that take too long are stored but never ranked.</p>
    </div>
    <div class="card">
      ${
        rewardsOn
          ? `<h3>Reward: ${esc(pi(setting('rewards.amount')))} a day</h3>
      <p>The first-placed Pioneer of each finished day receives the reward on ${esc(network)}.
      ${
        adminPays
          ? 'Payouts are sent by the site administrator after the day ends.'
          : `Once the day is over, the winner sees a <b>Claim reward</b> button on the leaderboard and has ${esc(claimDays)} days to press it.`
      }</p>
      <p class="muted" style="margin:0">Rewards are a small thank-you for taking part, not income. Amounts and rules can change, and the site can withhold a reward from runs that look automated or manipulated.</p>`
          : `<h3>Rewards are paused</h3>
      <p class="muted" style="margin:0">The leaderboard still runs, but no Pi reward is being paid at the moment. Watch the <a href="/news">news page</a> for changes.</p>`
      }
    </div>
  </div>

  <h2 class="section-sub" id="donations">Donations</h2>
  <p>${
    donationsOn
      ? `The site is free. If it has been useful, you can send a donation in Pi from <a href="/#donate">the front page</a>. You choose the amount, add an optional message, and approve the payment in your own Pi Wallet. Donations go to the app's wallet on ${esc(network)}, help pay for the server and are not refundable.`
      : 'Donations are switched off at the moment.'
  }</p>
  ${
    site.network.name === 'testnet'
      ? '<p class="muted">This copy of the site runs on Testnet, so any Pi involved here is test Pi with no market value.</p>'
      : ''
  }

  <h2 class="section-sub" id="ads">Adverts</h2>
  <p>${
    adsOn
      ? 'Inside the Pi Browser, a short full-screen advert from the Pi Developer Ad Network may play before you sign in or start a latency test. It is how the site pays its bills without charging you. There is a cooldown between adverts, and if no advert is available the test simply starts.'
      : 'The site does not show adverts at the moment.'
  } Outside the Pi Browser there are no adverts at all.</p>

  <h2 class="section-sub" id="networks">Testnet and Mainnet</h2>
  <p>Pi Network runs two blockchains. <b>Mainnet</b> carries real Pi; <b>Testnet</b> is for trying things out with test Pi. This site is running on <b>${esc(network)}</b>.${
    site.network.altUrl
      ? ` <a data-network-link href="${esc(site.network.altUrl)}" target="_blank" rel="noopener noreferrer">Open the ${site.network.name === 'mainnet' ? 'Testnet' : 'Mainnet'} version</a>.`
      : ''
  }</p>

  <h2 class="section-sub">Questions</h2>
  <details class="acc" data-group="faq">
    <summary>Do I need a Pi account to use the speed test?</summary>
    <div class="acc-body"><p>No. The speed test, the latency test, the statistics and every guide work without signing in. A Pi account only adds a history that follows you between devices, a place on the leaderboard and the option to donate.</p></div>
  </details>
  <details class="acc" data-group="faq">
    <summary>Can this site take Pi from my wallet?</summary>
    <div class="acc-body"><p>No. A Pi app can only ask you for a payment; the Pi Wallet shows you the amount and you have to approve it yourself. Nothing leaves your wallet without that approval.</p></div>
  </details>
  <details class="acc" data-group="faq">
    <summary>Why did my run not appear on the leaderboard?</summary>
    <div class="acc-body"><p>Either you were not signed in when you ran it, fewer than ${esc(minReach)} services answered, the run finished too fast or took too long, or a faster run of yours from the same day is already ranked. <a href="/account">My results</a> still keeps every run.</p></div>
  </details>
  <details class="acc" data-group="faq">
    <summary>How do I remove my data?</summary>
    <div class="acc-body"><p>Use <b>Delete my runs</b> on the <a href="/account">My results</a> page. To stop sharing your Pi details, revoke this app's access in the Pi Browser; Pi then gives us a new identifier if you ever sign in again. The <a href="/legal/privacy">privacy policy</a> has the full detail.</p></div>
  </details>`;
}
