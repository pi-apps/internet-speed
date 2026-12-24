// The admin API: who may use it, that settings are checked before anything is
// stored, that services and accounts can be managed, and that it all leaves a
// trail.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'internet-speed-admin-'));
Object.assign(process.env, {
  DB_FILE: path.join(tmp, 'admin.db'),
  HASH_SALT: 'test-salt',
  GEO_PROVIDER: 'none',
  ADMIN_USERNAMES: 'captain',
  PI_API_KEY: 'secret-api-key',
  PI_WALLET_PRIVATE_SEED: 'secret-wallet-seed',
  REWARDS_ENABLED: 'true',
});

const express = (await import('express')).default;
const cookieParser = (await import('cookie-parser')).default;
const db = await import('../server/db.js');
const { hashToken } = await import('../server/util/pi.js');
const { dayRange, lastCompletedDay } = await import('../server/util/period.js');
const { get: setting } = await import('../server/settings.js');
const targets = await import('../server/targets.js');
const admin = (await import('../server/routes/admin.js')).default;
const rewards = (await import('../server/routes/rewards.js')).default;
const stats = (await import('../server/routes/stats.js')).default;
const core = (await import('../server/routes/core.js')).default;
const homePage = (await import('../server/routes/home.js')).default;

const TARGETS = ['google', 'cloudflare', 'youtube', 'github', 'wikipedia', 'amazon'];
let server;
let base;
let captain;
let sailor;

function account(username, n) {
  const uid = `uid-${username}`;
  db.upsertUser(uid, username, ['username', 'wallet_address']);
  const token = String(n).padStart(64, 'b');
  db.createSession(hashToken(token), uid, 3_600_000);
  return { uid, cookie: `ng_session=${token}` };
}

const addRun = (uid, at, ms) =>
  db.insertRun(
    {
      client_id: uid.padEnd(32, '0').slice(0, 32), user_id: uid, created_at: at,
      isp: 'Harbour Net', asn: null, country: 'Portugal', city: null, ip_hash: null,
      platform: null, browser: null, duration_ms: 20_000,
    },
    TARGETS.map((target) => ({ target, latency: ms, ok: true }))
  );

async function call(method, url, { as = captain, body, type = 'application/json' } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(type && method !== 'GET' ? { 'Content-Type': type } : {}), ...(as ? { Cookie: as.cookie } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* csv */ }
  return { status: res.status, data, text };
}

before(async () => {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(homePage);
  app.use('/api', core);
  app.use('/api/admin', admin);
  app.use('/api/rewards', rewards);
  app.use('/api/stats', stats);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  captain = account('captain', 1);
  sailor = account('sailor', 2);
});

after(() => {
  server?.close();
  db.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const READS = ['/state', '/overview', '/services', '/runs', '/users', '/users/uid-sailor', '/donations', '/activity', '/system', '/news', '/runs.csv', '/donations.csv', '/payout-check', '/leaderboard', '/rewards/status'];
const WRITES = [
  ['PUT', '/settings'], ['POST', '/settings/reset'], ['PUT', '/services'], ['POST', '/services/reset'],
  ['DELETE', '/runs/1'], ['POST', '/users/uid-sailor/exclude'], ['POST', '/users/uid-sailor/sign-out'],
  ['POST', '/system/clear-sessions'], ['POST', '/news'], ['POST', '/news/preview'], ['PUT', '/news/1'], ['DELETE', '/news/1'],
  ['POST', '/rewards/pay'], ['POST', '/rewards/release'], ['POST', '/rewards/settle-pending'],
];

test('every admin endpoint is closed to visitors and ordinary accounts', async () => {
  for (const as of [null, sailor]) {
    for (const url of READS) assert.equal((await call('GET', '/api/admin' + url, { as })).status, 403, url);
    for (const [m, url] of WRITES) assert.equal((await call(m, '/api/admin' + url, { as })).status, 403, `${m} ${url}`);
  }
});

test('a change that is not JSON is refused, so another site cannot post a form', async () => {
  const res = await call('POST', '/api/admin/services/reset', { type: 'text/plain' });
  assert.equal(res.status, 415);
});

test('secrets are never part of an answer', async () => {
  for (const url of READS.filter((u) => u !== '/payout-check')) {
    const { text } = await call('GET', '/api/admin' + url);
    assert.ok(!/secret-api-key|secret-wallet-seed/.test(text), url);
  }
});

test('one bad value stops the whole save', async () => {
  const before = setting('rewards.amount');
  const res = await call('PUT', '/api/admin/settings', {
    body: { settings: { 'rewards.amount': 0.5, 'rewards.minReachable': 999 } },
  });
  assert.equal(res.status, 400);
  assert.equal(setting('rewards.amount'), before);

  const crossed = await call('PUT', '/api/admin/settings', { body: { settings: { 'rewards.minRunSeconds': 600, 'rewards.maxRunSeconds': 60 } } });
  assert.equal(crossed.status, 400);
  const link = await call('PUT', '/api/admin/settings', { body: { settings: { 'notice.url': 'javascript:alert(1)' } } });
  assert.equal(link.status, 400);
});

test('a saved setting applies at once and is written to the trail', async () => {
  const res = await call('PUT', '/api/admin/settings', { body: { settings: { 'ping.samples': 5, 'brand.tagline': 'Hello' } } });
  assert.equal(res.status, 200);
  const cfg = (await call('GET', '/api/config', { as: null })).data;
  assert.equal(cfg.ping.samples, 5);
  assert.equal(cfg.brand.tagline, 'Hello');

  const { items } = (await call('GET', '/api/admin/activity?area=settings')).data;
  const entry = items.find((i) => i.detail.key === 'ping.samples');
  assert.deepEqual([entry.actor, entry.detail.before, entry.detail.after], ['captain', 4, 5]);
});

test('the link to our other project follows its settings', async () => {
  const home = async () => (await call('GET', '/', { as: null })).text;
  assert.match(await home(), /<a class="btn btn-lg promo-btn" href="https:\/\/veyroam\.top\/"/);
  for (const page of ['esim', 'vpn', 'shop']) assert.ok((await home()).includes(`href="https://veyroam.top/${page}"`), page);

  const put = (settings) => call('PUT', '/api/admin/settings', { body: { settings } });
  assert.equal((await put({ 'promo.url': 'http://veyroam.top/' })).status, 400);
  assert.equal((await put({ 'promo.url': '' })).status, 400);
  assert.equal((await put({ 'promo.title': '<b>Hi</b>' })).status, 200);
  assert.match(await home(), /&lt;b&gt;Hi&lt;\/b&gt;/);

  assert.equal((await put({ 'promo.vpnName': '' })).status, 200);
  assert.ok(!(await home()).includes('veyroam.top/vpn'), 'a product without a name is hidden');

  assert.equal((await put({ 'promo.enabled': false })).status, 200);
  assert.ok(!(await home()).includes('veyroam'));
});

test('services can be switched off, reordered and added, and bad addresses are refused', async () => {
  const list = targets.allTargets().map(({ id, enabled }) => ({ id, enabled }));
  const own = { id: 'harbour', name: 'Harbour', hint: 'Local', url: 'https://harbour.test/ping', enabled: true };

  for (const url of ['http://harbour.test/', 'https://user:pw@harbour.test/', "https://a.test;script-src *", 'nonsense']) {
    const res = await call('PUT', '/api/admin/services', { body: { items: [...list, { ...own, url }] } });
    assert.equal(res.status, 400, url);
  }
  assert.equal((await call('PUT', '/api/admin/services', { body: { items: list.map((t) => ({ ...t, enabled: false })) } })).status, 400);

  const next = [own, ...list.map((t) => (t.id === 'steam' ? { ...t, enabled: false } : t))];
  assert.equal((await call('PUT', '/api/admin/services', { body: { items: next } })).status, 200);
  const shown = (await call('GET', '/api/config', { as: null })).data.pingTargets;
  assert.equal(shown[0].id, 'harbour');
  assert.ok(!shown.some((t) => t.id === 'steam'));
  assert.ok(targets.targetOrigins().includes('https://harbour.test'));
  assert.ok(!targets.targetOrigins().includes('https://store.steampowered.com'));

  assert.equal((await call('POST', '/api/admin/services/reset')).data.customised, false);
  assert.equal(targets.activeTargets().length, 10);
});

test('an excluded account leaves the leaderboard and comes back', async () => {
  const day = lastCompletedDay();
  addRun(sailor.uid, dayRange(day).from + 3_600_000, 12);
  const names = async () => (await call('GET', `/api/rewards/leaderboard?day=${day}`, { as: null })).data.entries.map((e) => e.username);
  assert.deepEqual(await names(), ['sailor']);

  await call('POST', `/api/admin/users/${sailor.uid}/exclude`, { body: { excluded: true, reason: 'made-up numbers' } });
  assert.deepEqual(await names(), []);
  const listed = (await call('GET', '/api/admin/users?only=excluded')).data.items;
  assert.deepEqual(listed.map((u) => u.username), ['sailor']);

  await call('POST', `/api/admin/users/${sailor.uid}/exclude`, { body: { excluded: false } });
  assert.deepEqual(await names(), ['sailor']);
});

test('someone outside the published rows still learns their place', async () => {
  const day = lastCompletedDay();
  await call('PUT', '/api/admin/settings', { body: { settings: { 'rewards.leaderboardSize': 3 } } });
  for (let i = 1; i <= 4; i += 1) addRun(account(`fast${i}`, 10 + i).uid, dayRange(day).from + 3_600_000, 5 + i);
  const { data } = await call('GET', `/api/rewards/leaderboard?day=${day}`, { as: sailor });
  assert.equal(data.entries.length, 3);
  assert.equal(data.ranked, 5);
  assert.deepEqual([data.you.rank, data.you.score, data.you.behind], [5, 12, 3]);

  const { items } = (await call('GET', '/api/rewards/archive', { as: null })).data;
  assert.deepEqual(items.map((i) => [i.day, i.username, i.paid]), [[day, 'fast1', null]]);
});

test('search treats % and _ as plain characters', async () => {
  assert.equal((await call('GET', '/api/admin/users?q=%25')).data.total, 0);
  assert.equal((await call('GET', '/api/admin/users?q=sail')).data.total, 1);
  assert.equal((await call('GET', '/api/admin/runs?q=portugal')).data.items[0].samples.length, 6);
});

test('signing an account out ends its sessions', async () => {
  const drifter = account('drifter', 30);
  assert.equal((await call('POST', '/api/admin/users/uid-drifter/sign-out')).data.ended, 1);
  assert.equal((await call('GET', '/api/admin/session', { as: drifter })).data.signedIn, false);
});

test('overview compares two periods and fills in quiet days', async () => {
  const { data } = await call('GET', '/api/admin/overview?days=7');
  assert.equal(data.series.length, 7);
  assert.equal(data.previousSeries.length, 7);
  assert.equal(data.series.reduce((n, d) => n + d.runs, 0), data.now.runs);
  assert.ok(data.attention.every((a) => a.title && a.text && a.href.startsWith('/admin/')));
});

test('status gives 24 hourly slots per service', async () => {
  addRun(sailor.uid, Date.now() - 60_000, 20);
  const { data } = await call('GET', '/api/stats/status', { as: null });
  const google = data.targets.find((t) => t.id === 'google');
  assert.equal(google.hours.length, 24);
  assert.equal(google.hours[23].reached, 1);
  assert.equal(google.reach, 100);
});

test('a spreadsheet export cannot carry a formula', async () => {
  db.recordDonation({ paymentId: 'p1', username: 'x', amount: 1, memo: '=HYPERLINK("http://bad")', status: 'completed' });
  const { text } = await call('GET', '/api/admin/donations.csv');
  assert.ok(text.includes(`"'=HYPERLINK`));
});

test('a DELETE without a body is accepted, as the panel sends it', async () => {
  const created = await call('POST', '/api/admin/news', { body: { title: 'Short lived', body: 'Text.' } });
  const res = await fetch(`${base}/api/admin/news/${created.data.post.id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: captain.cookie },
  });
  assert.equal(res.status, 200);
});
