import { $, $$, api, fmt, fmtPct, toast, countTo, clientInfo, localStore, latencyTone, latencyVerdict, esc } from './util.js';
import { initTheme } from './theme.js';
import { Widget } from './widget.js';
import { PingRunner, Monitor, medianLatency } from './globalping.js';
import { pi, initPi, signIn, signOut, messageFor, inPiBrowser } from './pi.js';
import { initDonate } from './donate.js';
import { initAds, runAdGate, ads } from './ads.js';
import { share } from './share.js';
import { loadLatestNews } from './news.js';
import {
  initShell, applyBrand, applyNetworkLinks, initExternalLinks, paintHeaderAccount, revealAdminLink,
} from './shell.js';
import { initRange, initDelayPad } from './range.js';
import { runJitter, runLoss, grade, useCases, RATING_TEXT } from './quality.js';
import { initLeaderboard, load as loadLeaderboard } from './leaderboard.js';

const ui = { cfg: null, widget: null, runner: null, monitor: null, ipinfo: null, results: [], averages: {}, runToken: null };

init();

async function init() {
  watchCspViolations();
  initTheme();
  initShell();
  initSectionSpy();
  initDelayPad();

  ui.cfg = await api('/api/config').catch(() => null);
  if (!ui.cfg) {
    toast('Could not load the site configuration. Please reload the page.', 'bad');
    return;
  }

  initRange(ui.cfg.pingTargets || []);
  applyBrand(ui.cfg);
  applyNetworkLinks(ui.cfg);
  loadLatestNews();
  showBuild(ui.cfg.build);
  await initPi(ui.cfg);
  initExternalLinks(ui.cfg);
  await initAds(ui.cfg);
  paintAdsNote();
  setupAuth();
  initDonate(ui.cfg);
  initLeaderboard(ui.cfg);
  setupWidget();
  setupPing();
  loadConnectionInfo();
}

const cspViolations = [];

function watchCspViolations() {
  document.addEventListener('securitypolicyviolation', (e) => {
    cspViolations.push(`${e.violatedDirective} blocked ${e.blockedURI}`);
  });
}

function showBuild(build) {
  const el = $('#build-stamp');
  if (el && build) el.textContent = build;
}

function setupAuth() {
  $('#pi-auth')?.addEventListener('click', () => {
    if (pi.signedIn) location.assign('/account');
    else doSignIn();
  });

  revealAdminLink();
  document.addEventListener('pi:auth-changed', revealAdminLink);
  $('#account-signin')?.addEventListener('click', doSignIn);
  $('#drawer-signin')?.addEventListener('click', doSignIn);
  document.addEventListener('pi:sign-in-requested', doSignIn);
  $('#account-signout')?.addEventListener('click', doSignOut);

  $('#auth-debug-copy')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#auth-debug-body').textContent);
      toast('Diagnostics copied.');
    } catch {
      toast('Select the text and copy it manually.', 'bad');
    }
  });

  paintAuth();
}

async function doSignIn() {
  if (!pi.configured) {
    toast(messageFor(pi.reason), 'bad', 9000);
    showAuthDebug({ phase: 'config' }, messageFor(pi.reason));
    return;
  }

  const buttons = $$('#pi-auth, #account-signin, #drawer-signin, #donate-signin');
  buttons.forEach((b) => (b.disabled = true));

  try {
    if (ui.cfg.ads?.beforeSignIn) {
      const gate = await runAdGate('signin', { label: 'sign-in' });
      if (!gate.proceed) return;
    }

    const result = await signIn();

    if (result?.redirecting) return;

    paintAuth();
    const moved = result.claimedRuns
      ? ` ${result.claimedRuns} earlier run${result.claimedRuns === 1 ? '' : 's'} moved to your account.`
      : '';
    toast(`Signed in as @${pi.username}.${moved}`);
    loadLeaderboard();
  } catch (err) {
    const msg = String(err?.message || err);
    if (/cancel|abort|denied|closed/i.test(msg)) {
      toast('Sign-in cancelled.', 'bad');
    } else {
      toast(msg, 'bad', 9000);
      if (err.hint) toast(err.hint, 'bad', 11000);
      showAuthDebug(err, msg);
    }
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function doSignOut() {
  await signOut();
  paintAuth();
  loadLeaderboard();
  toast('Signed out. New runs will be tied to this browser only.');
}

function showAuthDebug(err, msg) {
  const panel = $('#auth-debug');
  const body = $('#auth-debug-body');
  if (!panel || !body) return;

  const cfg = ui.cfg?.pi || {};
  const lines = [
    `mode:         ${pi.mode || 'none'} (${pi.mode === 'sdk' ? 'Pi Browser SDK' : 'OAuth redirect'})`,
    `phase:        ${err.phase || 'unknown'}`,
    `message:      ${msg}`,
    err.stage ? `stage:        ${err.stage}` : null,
    err.status ? `http:         ${err.status}` : null,
    err.raw && err.raw !== msg ? `sdk error:    ${err.raw}` : null,
    `pi browser:   ${inPiBrowser() ? 'yes' : 'not detected'}`,
    `sandbox:      ${cfg.sandbox}`,
    `client id:    ${cfg.clientId ? cfg.clientId.slice(0, 12) + '…' : 'NOT SET'}`,
    `redirect uri: ${cfg.redirectUri || '(none)'}`,
    `scopes:       ${(pi.mode === 'sdk' ? cfg.sdkScopes : cfg.scopes || []).join(' ') || '(none)'}`,
    `page url:     ${location.origin}${location.pathname}`,
    `ua:           ${navigator.userAgent}`,
    cspViolations.length ? '' : null,
    cspViolations.length ? 'BLOCKED BY THIS SITE\'S CONTENT SECURITY POLICY:' : null,
    ...cspViolations.slice(-6).map((v) => '  ' + v),
    '',
    pi.mode === 'sdk'
      ? 'Inside the Pi Browser, sign-in goes through window.Pi.authenticate(). A failure here means Pi refused the request — check that the app checklist in the Developer Portal is complete.'
      : 'The redirect URI above must appear character for character in the Redirect URIs list in the Pi Developer Portal.',
  ].filter(Boolean);

  body.textContent = lines.join('\n');
  panel.classList.remove('hidden');
}

function paintAdsNote() {
  const note = $('#ads-note');
  if (!note) return;

  if (!ads.enabled || !ads.supported) {
    note.classList.add('hidden');
    return;
  }

  const gates = [];
  if (ui.cfg.ads?.beforeSignIn) gates.push('signing in');
  if (ui.cfg.ads?.beforeLatency) gates.push('starting the latency test');
  if (!gates.length) return note.classList.add('hidden');

  note.textContent =
    `A short advert plays before ${gates.join(' and ')}. It keeps the site free, ` +
    'and repeated automatic latency runs are never interrupted by one.';
  note.classList.remove('hidden');
}

function paintAuth() {
  paintHeaderAccount({ messageFor });
  const banner = $('#account-banner');
  const title = $('#account-title');
  const note = $('#account-note');

  if (pi.signedIn) {
    banner?.setAttribute('data-state', 'signed-in');
    if (title) title.textContent = `Signed in as @${pi.username || 'your Pi account'}`;
    if (note) {
      note.textContent =
        'Your runs are saved to your account, so your history follows you to any device you sign in on.';
    }
    $('#account-signin')?.classList.add('hidden');
    $('#account-signout')?.classList.remove('hidden');
    return;
  }

  if (note && pi.configured) {
    note.textContent =
      pi.mode === 'sdk'
        ? 'Your runs are tied to this browser. Sign in with Pi to keep them on your account and enter the leaderboard.'
        : 'Your runs are tied to this browser. To enter the leaderboard, sign in with Pi: you approve it on their page and come straight back.';
  }
  banner?.setAttribute('data-state', pi.configured ? 'anon' : 'unavailable');
  $('#account-signin')?.classList.remove('hidden');
  $('#account-signout')?.classList.add('hidden');

  if (!pi.configured) {
    if (title) title.textContent = 'Pi sign-in unavailable';
    if (note) note.textContent = messageFor(pi.reason);
    const btn = $('#account-signin');
    if (btn) btn.disabled = true;
  }

}

function setupWidget() {
  ui.widget = new Widget($('#widget'), ui.cfg);

  ui.widget.addEventListener('ready', () => {
    setStatus('Ready. Press Start below.', 'live');
  });

  ui.widget.mount();
}

function setStatus(text, tone = '') {
  const el = $('#widget-status');
  if (el) el.innerHTML = `<span class="dot ${tone}"></span>${text}`;
}

function setupPing() {
  const targets = ui.cfg.pingTargets || [];
  renderTargetRows(targets);

  $('#ping-start')?.addEventListener('click', () => runPing());
  $('#hero-start')?.addEventListener('click', () => runPing());
  $('#ping-stop')?.addEventListener('click', () => ui.runner?.abort());
  $('#share-result')?.addEventListener('click', shareResult);
  $('#copy-result')?.addEventListener('click', copyResult);

  setupMonitor();
  loadAverages();
}

function setupMonitor() {
  const host = $('#monitor-presets');
  const status = $('#monitor-status');
  if (!host) return;

  ui.monitor = new Monitor(() => runPing({ silent: true }));

  let countdown = 0;
  ui.monitor.onTick = (nextAt) => {
    clearInterval(countdown);
    if (!nextAt) {
      if (status) status.textContent = '';
      document.body.dataset.monitoring = 'false';
      return;
    }
    document.body.dataset.monitoring = 'true';
    const paint = () => {
      const left = Math.max(0, Math.round((nextAt - Date.now()) / 1000));
      const m = String(Math.floor(left / 60)).padStart(2, '0');
      const sec = String(left % 60).padStart(2, '0');
      if (status) status.textContent = `Next run in ${m}:${sec}`;
    };
    paint();
    countdown = setInterval(paint, 1000);
  };

  host.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    $$('#monitor-presets button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    const seconds = Number(btn.dataset.value);
    ui.monitor.start(seconds);
    if (seconds) toast(`Repeating the latency test every ${seconds / 60} minute${seconds === 60 ? '' : 's'}.`);
  });
}

async function loadAverages() {
  try {
    const data = await api('/api/stats');
    ui.averages = Object.fromEntries((data.targets || []).map((t) => [t.target, t.avg_latency]));
  } catch {
    ui.averages = {};
  }
  document.dispatchEvent(new CustomEvent('latency:averages', { detail: ui.averages }));
}

async function shareResult() {
  const text = summaryText();
  if (!text) return toast('Run the latency test first.', 'bad');
  await share({ title: `My latency on ${ui.cfg.brand?.name || 'Internet Speed'}`, message: text });
}

async function copyResult() {
  const text = summaryText();
  if (!text) return toast('Run the latency test first.', 'bad');
  try {
    await navigator.clipboard.writeText(text);
    toast('Result copied to your clipboard.');
  } catch {
    prompt('Copy the result:', text);
  }
}

function summaryText() {
  if (!ui.results.length) return '';
  const reached = ui.results.filter((r) => r.ok);
  const med = medianLatency(ui.results);
  const fastest = [...reached].sort((a, b) => a.latency - b.latency)[0];

  const q = runQuality(ui.results);
  const lines = [
    `My latency: ${fmt(med)} ms median` + (q.grade ? ` · grade ${q.grade.letter}` : ''),
    q.jitter !== null ? `Jitter ${fmt(q.jitter)} ms · ${fmtPct(q.loss ?? 0)} failed requests` : null,
    `${ui.ipinfo?.isp || 'My connection'}${ui.ipinfo?.country ? ' · ' + ui.ipinfo.country : ''}`,
    `${reached.length} of ${ui.results.length} services reachable` +
      (fastest ? ` · closest ${fastest.name} at ${fmt(fastest.latency)} ms` : ''),
    '',
    ...ui.results.map((r) => `${r.name.padEnd(11)} ${r.ok ? fmt(r.latency) + ' ms' : 'unreachable'}`),
    '',
    `Measured on ${location.origin}`,
  ];
  return lines.filter((l) => l !== null).join('\n');
}

function renderTargetRows(targets) {
  const host = $('#ping-list');
  if (!host) return;

  host.innerHTML = targets
    .map(
      (t) => `<li class="probe" id="probe-${esc(t.id)}" data-state="idle">
        <span class="probe-name">${esc(t.name)}<span class="probe-hint">${esc(t.hint || '')}</span></span>
        <span class="probe-bar" aria-hidden="true"><i></i></span>
        <span class="probe-value num"><span class="sr-only">not measured yet</span></span>
      </li>`
    )
    .join('');
}

async function runPing({ silent = false, skipAd = false } = {}) {
  const targets = ui.cfg.pingTargets || [];
  if (!targets.length || ui.runner?.running) return;

  if (!silent && !skipAd && ui.cfg.ads?.beforeLatency) {
    const gate = await runAdGate('latency', { label: 'the latency test' });
    if (!gate.proceed) return;
  }

  ui.runner = new PingRunner(targets, ui.cfg.ping);
  ui.results = [];
  ui.runToken = await api('/api/runs/token').then((d) => d.token).catch(() => null);

  const startBtn = $('#ping-start');
  const stopBtn = $('#ping-stop');
  const progress = $('#ping-progress');

  const heroBtn = $('#hero-start');
  const heroLabel = heroBtn?.textContent;
  startBtn.disabled = true;
  if (heroBtn) {
    heroBtn.setAttribute('aria-busy', 'true');
    heroBtn.disabled = true;
  }
  stopBtn.classList.remove('hidden');
  document.body.dataset.measuring = 'true';
  document.dispatchEvent(new CustomEvent('latency:start'));
  renderTargetRows(targets);
  $('#ping-summary')?.classList.add('hidden');

  ui.runner.addEventListener('target:start', (e) => {
    const { target, index, total } = e.detail;
    const row = $(`#probe-${target.id}`);
    if (row) row.dataset.state = 'busy';
    if (progress) progress.textContent = `Asking ${target.name}, ${index + 1} of ${total}`;
    if (heroBtn) heroBtn.textContent = `Asking ${target.name}`;
    document.dispatchEvent(new CustomEvent('latency:target', { detail: { id: target.id } }));
  });

  ui.runner.addEventListener('target:done', (e) => {
    const r = e.detail;
    ui.results.push(r);
    paintProbe(r);
    const name = targets.find((t) => t.id === r.target)?.name || r.target;
    document.dispatchEvent(new CustomEvent('latency:sample', { detail: { id: r.target, ok: r.ok, latency: r.latency, name } }));
  });

  ui.runner.addEventListener('finished', ({ detail }) => {
    startBtn.disabled = false;
    startBtn.textContent = 'Run it again';
    if (heroBtn) {
      heroBtn.removeAttribute('aria-busy');
      heroBtn.disabled = false;
      heroBtn.textContent = detail.results.some((r) => r.ok) ? 'Measure again' : heroLabel;
    }
    stopBtn.classList.add('hidden');
    document.body.dataset.measuring = 'false';
    const reached = detail.results.filter((r) => r.ok);
    document.dispatchEvent(new CustomEvent('latency:done', {
      detail: { median: reached.length ? medianLatency(detail.results) : null },
    }));
    if (progress) {
      progress.textContent = detail.results.length < targets.length
        ? 'Stopped early. This run is not saved.'
        : `Measured at ${new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' }).format(new Date())}.`;
    }
    paintHeroResult(detail.results);
    paintSummary(detail.results);
    if (detail.results.length === targets.length) saveRun(detail.results, { silent });
  });

  await ui.runner.run();
}

function paintProbe(r) {
  const row = $(`#probe-${r.target}`);
  if (!row) return;

  row.dataset.state = r.ok ? 'done' : 'failed';
  row.dataset.tone = r.ok ? latencyTone(r.latency) : 'bad';

  const value = $('.probe-value', row);
  const bar = $('.probe-bar i', row);

  if (!r.ok) {
    value.textContent = 'no reply';
    bar.style.width = '100%';
    return;
  }

  const average = ui.averages[r.target];
  if (average) {
    const delta = r.latency - average;
    const hint = $('.probe-hint', row);
    if (hint) {
      hint.textContent = delta <= 0
        ? `${fmt(Math.abs(delta))} ms faster than most here`
        : `${fmt(delta)} ms slower than most here`;
      hint.dataset.tone = delta <= 0 ? 'ok' : delta < 40 ? '' : 'warn';
    }
  }

  value.textContent = `${fmt(r.latency)} ms`;

  bar.style.width = Math.min(100, Math.max(4, (r.latency / 600) * 100)) + '%';
}

function paintSummary(results) {
  const box = $('#ping-summary');
  if (!box) return;

  const reached = results.filter((r) => r.ok);
  const med = medianLatency(results);
  const fastest = [...reached].sort((a, b) => a.latency - b.latency)[0];
  const slowest = [...reached].sort((a, b) => b.latency - a.latency)[0];

  if (!reached.length) {
    box.classList.remove('hidden');
    box.innerHTML =
      '<p>Nothing answered. Either you are offline, or this network blocks requests to other sites. Try again on another connection.</p>';
    return;
  }

  const el = $('#summary-median');
  if (el) countTo(el, med, 500);

  box.classList.remove('hidden');
  $('#summary-verdict').textContent = latencyVerdict(med);
  $('#summary-verdict').dataset.tone = latencyTone(med);
  $('#summary-reach').textContent = `${reached.length} of ${results.length}`;
  $('#summary-fastest').textContent = fastest ? `${fastest.name}, ${fmt(fastest.latency)} ms` : '—';
  $('#summary-slowest').textContent = slowest ? `${slowest.name}, ${fmt(slowest.latency)} ms` : '—';
  paintQuality(results);

  const versus = $('#summary-versus');
  if (versus) {
    const comparable = reached.filter((r) => ui.averages[r.target]);
    if (!comparable.length) {
      versus.textContent = 'no comparison yet';
      versus.dataset.tone = '';
    } else {
      const delta =
        comparable.reduce((sum, r) => sum + (r.latency - ui.averages[r.target]), 0) / comparable.length;
      const faster = delta <= 0;
      versus.textContent = `${fmt(Math.abs(delta))} ms ${faster ? 'faster' : 'slower'}`;
      versus.dataset.tone = faster ? 'ok' : Math.abs(delta) < 40 ? '' : 'warn';
    }
  }
}

// The hero answers its own question without making anyone scroll.
function paintHeroResult(results) {
  const box = $('#hero-result');
  const med = medianLatency(results);
  const reached = results.filter((r) => r.ok);
  if (!box || !reached.length) return;
  const nearest = [...reached].sort((a, b) => a.latency - b.latency)[0];
  box.classList.remove('hidden');
  countTo($('#hero-median'), med, 700);
  $('#hero-verdict').textContent = `${latencyVerdict(med)}. ${nearest.name} is closest, at ${fmt(nearest.latency)} ms.`;
}

function runQuality(results) {
  const med = medianLatency(results);
  const jitter = runJitter(results);
  const loss = runLoss(results);
  return { median: med, jitter, loss, grade: grade({ median: med, jitter, loss }) };
}

function paintQuality(results) {
  const q = runQuality(results);

  const jit = $('#summary-jitter');
  if (jit) {
    jit.textContent = q.jitter === null ? 'not enough samples' : `${fmt(q.jitter)} ms`;
    jit.dataset.tone = q.jitter === null ? '' : q.jitter <= 10 ? 'ok' : q.jitter <= 30 ? '' : 'warn';
  }
  const loss = $('#summary-loss');
  if (loss) {
    loss.textContent = q.loss === null ? '—' : fmtPct(q.loss);
    loss.dataset.tone = !q.loss ? 'ok' : q.loss < 5 ? '' : 'warn';
  }

  const box = $('#summary-grade');
  if (box) {
    box.hidden = !q.grade;
    if (q.grade) {
      $('#grade-letter').textContent = q.grade.letter;
      box.dataset.tone = q.grade.tone;
      box.title = `Score ${q.grade.score} of 100`;
    }
  }

  const list = $('#usecases');
  if (list) {
    list.innerHTML = useCases(q)
      .map(
        (u) => `<li class="usecase" data-rating="${u.rating}">
          <span class="usecase-dot" aria-hidden="true"></span>
          <span class="usecase-label">${esc(u.label)}</span>
          <b class="usecase-rating">${RATING_TEXT[u.rating]}</b>
        </li>`
      )
      .join('');
  }
}

async function saveRun(results, { silent = false } = {}) {
  const info = clientInfo();
  const payload = {
    samples: results.map((r) => ({ target: r.target, latency: r.latency, ok: r.ok })),
    platform: info.platform,
    browser: info.browser,
    token: ui.runToken || undefined,
  };

  localStore.push({
    created_at: Date.now(),
    isp: ui.ipinfo?.isp || null,
    samples: payload.samples,
  });

  try {
    await api('/api/runs', { method: 'POST', body: payload });
    loadAverages();
    loadLeaderboard();
  } catch {
    if (!silent) toast('The server did not take this run, so it is saved on this device only.', 'bad');
  }
}

async function loadConnectionInfo() {
  const isp = $('#chip-isp');
  const ip = $('#chip-ip');
  try {
    ui.ipinfo = await api('/api/ipinfo');
  } catch {
  }
  if (isp) {
    isp.innerHTML = ui.ipinfo?.isp
      ? `<span class="dot live"></span>${esc(ui.ipinfo.isp)}`
      : '<span class="dot"></span>Provider unknown';
  }
  if (ip) ip.innerHTML = ui.ipinfo?.ip ? `Your address <b class="num">${esc(ui.ipinfo.ip)}</b>` : '';
}

/** Underlines the menu entry of the section you are reading. */
function initSectionSpy() {
  const links = new Map($$('#nav a[href^="#"]').map((a) => [a.getAttribute('href').slice(1), a]));
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const link = links.get(e.target.id);
        if (!link) continue;
        if (e.isIntersecting) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-45% 0px -50% 0px' }
  );
  $$('main section[id]').forEach((s) => seen.observe(s));
}
