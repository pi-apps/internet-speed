// Exercises the routes that move money or decide who gets it, against a
// throwaway SQLite file and with the Pi payment calls stubbed out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'internet-speed-test-'));
Object.assign(process.env, {
  DB_FILE: path.join(tmp, 'test.db'),
  HASH_SALT: 'test-salt',
  GEO_PROVIDER: 'none',
  PI_API_KEY: 'test-key',
  PI_WALLET_PRIVATE_SEED: 'S-test-seed',
  REWARDS_ENABLED: 'true',
  REWARD_MIN_RUN_SECONDS: '0',
  REWARD_MIN_REACHABLE: '6',
  REWARD_MIN_LATENCY_MS: '3',
});

const express = (await import('express')).default;
const cookieParser = (await import('cookie-parser')).default;
const db = await import('../server/db.js');
const { hashToken } = await import('../server/util/pi.js');
const { dayRange, lastCompletedDay, today } = await import('../server/util/period.js');
const payout = await import('../server/payout.js');
const runs = (await import('../server/routes/runs.js')).default;
const rewards = (await import('../server/routes/rewards.js')).default;
const payments = (await import('../server/routes/payments.js')).default;
const core = (await import('../server/routes/core.js')).default;

const TARGETS = ['google', 'cloudflare', 'youtube', 'github', 'wikipedia', 'amazon'];
let server;
let base;

before(async () => {
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', core);
  app.use('/api/runs', runs);
  app.use('/api/rewards', rewards);
  app.use('/api/payments', payments);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  payout._setPayoutApi(null);
  server?.close();
  db.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

let userCount = 0;
function signIn(username) {
  userCount += 1;
  const uid = `uid-${username}-${userCount}`;
  db.upsertUser(uid, username, ['username', 'payments', 'wallet_address']);
  const token = `${userCount}`.padStart(64, 'a');
  db.createSession(hashToken(token), uid, 3_600_000);
  return { uid, cookie: `ng_session=${token}` };
}

function addRun(uid, createdAt, latencies) {
  return db.insertRun(
    {
      client_id: `c-${uid}`.padEnd(32, '0').slice(0, 32),
      user_id: uid,
      created_at: createdAt,
      isp: null, asn: null, country: null, city: null, ip_hash: null,
      platform: null, browser: null,
      duration_ms: 20_000,
    },
    latencies.map(([target, latency]) => ({ target, latency, ok: true }))
  );
}

const honest = (ms) => TARGETS.map((t) => [t, ms]);

async function call(method, url, { cookie, body, headers = {} } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

test('client IP comes from the trusted proxy chain, not the spoofable left-most entry', async () => {
  // Nginx appends the real address on the right; the left part is whatever
  // the visitor sent.
  const { data } = await call('GET', '/api/ipinfo', {
    headers: { 'X-Forwarded-For': '1.2.3.4, 5.6.7.8' },
  });
  assert.equal(data.ip, '5.6.7.8');
});

test('a forged run (one target repeated, 0 ms) is stored but never ranks', async () => {
  const cheat = signIn('cheater');

  // The run token is bound to the browser cookie, so reuse the one it set.
  const tokenRes = await fetch(base + '/api/runs/token', { headers: { Cookie: cheat.cookie } });
  const clientCookie = tokenRes.headers.get('set-cookie').split(';')[0];
  const { token } = await tokenRes.json();

  const forged = Array.from({ length: 10 }, () => ({ target: 'google', ok: true, latency: 0 }));
  const res = await call('POST', '/api/runs', {
    cookie: `${cheat.cookie}; ${clientCookie}`,
    body: { token, samples: forged },
  });
  assert.equal(res.status, 201);

  const board = db.leaderboard({ ...dayRange(today()), minReachable: 6, minLatency: 3, limit: 10 });
  assert.equal(board.find((r) => r.username === 'cheater'), undefined);
});

test('leaderboard counts distinct targets and ignores runs under the latency floor', () => {
  const day = '2026-01-10';
  const at = dayRange(day).from + 3_600_000;
  const fair = signIn('fair');
  const fake = signIn('fake');
  const dup = signIn('dup');

  addRun(fair.uid, at, honest(25));
  addRun(fake.uid, at, honest(1));
  addRun(dup.uid, at, [['google', 10], ['google', 10], ['google', 10], ['google', 10], ['google', 10], ['google', 10]]);

  const board = db.leaderboard({ ...dayRange(day), minReachable: 6, minLatency: 3, limit: 10 });
  assert.deepEqual(board.map((r) => r.username), ['fair']);
});

test('the winner can claim yesterday and the payout completes', async () => {
  const day = lastCompletedDay();
  const at = dayRange(day).from + 3_600_000;
  const winner = signIn('winner');
  const loser = signIn('loser');
  addRun(winner.uid, at, honest(15));
  addRun(loser.uid, at, honest(40));

  const calls = [];
  payout._setPayoutApi({
    settleIncompleteServerPayments: async () => [],
    createA2UPayment: async (p) => { calls.push(['create', p.uid]); return 'pay-1'; },
    submitA2UPayment: async (id) => { calls.push(['submit', id]); return 'tx-1'; },
    completeA2UPayment: async (id, tx) => { calls.push(['complete', id, tx]); },
  });

  const denied = await call('POST', '/api/rewards/claim', { cookie: loser.cookie, body: { day } });
  assert.equal(denied.status, 403);

  // Before the fix this answered 409 and left the row stuck in "processing".
  const res = await call('POST', '/api/rewards/claim', { cookie: winner.cookie, body: { day } });
  assert.equal(res.status, 202, JSON.stringify(res.data));

  await payout.payoutTask(day);
  const row = db.rewardForDay(day);
  assert.equal(row.status, 'paid');
  assert.equal(row.txid, 'tx-1');
  assert.deepEqual(calls, [['create', winner.uid], ['submit', 'pay-1'], ['complete', 'pay-1', 'tx-1']]);

  const again = await call('POST', '/api/rewards/claim', { cookie: winner.cookie, body: { day } });
  assert.equal(again.status, 409);
});

test('a retried payout whose transaction already landed is completed, not paid twice', async () => {
  const day = '2026-01-11';
  const at = dayRange(day).from + 3_600_000;
  const w = signIn('retry');
  addRun(w.uid, at, honest(20));

  db.recordReward({
    day, userId: w.uid, username: 'retry', amount: 1, paymentId: 'pay-9', status: 'failed',
  });

  let submitted = 0;
  payout._setPayoutApi({
    getPayment: async () => ({ identifier: 'pay-9', transaction: { txid: 'tx-already' } }),
    submitA2UPayment: async () => { submitted += 1; return 'tx-second'; },
    completeA2UPayment: async () => {},
  });

  const [winner] = db.leaderboard({ ...dayRange(day), minReachable: 6, minLatency: 3, limit: 1 });
  const result = payout.startPayout({ day, winner, amount: 1, memo: 'm' });
  assert.equal(result.started, true);
  await payout.payoutTask(day);

  assert.equal(submitted, 0);
  const row = db.rewardForDay(day);
  assert.equal(row.status, 'paid');
  assert.equal(row.txid, 'tx-already');
});

test('a failed payout that never reached Pi can be restarted for a new winner', async () => {
  const day = '2026-01-12';
  const old = signIn('old');
  const now = signIn('now');
  db.recordReward({ day, userId: old.uid, username: 'old', amount: 1, status: 'failed' });

  payout._setPayoutApi({
    settleIncompleteServerPayments: async () => [],
    createA2UPayment: async () => 'pay-n',
    submitA2UPayment: async () => 'tx-n',
    completeA2UPayment: async () => {},
  });
  const result = payout.startPayout({
    day, winner: { user_id: now.uid, username: 'now', score: 9 }, amount: 1, memo: 'm',
  });
  assert.equal(result.started, true);
  await payout.payoutTask(day);
  assert.equal(db.rewardForDay(day).user_id, now.uid);
});

test('a payout created for someone else is never redirected', () => {
  const day = '2026-01-13';
  const old = signIn('old2');
  const now = signIn('now2');
  db.recordReward({ day, userId: old.uid, username: 'old2', amount: 1, paymentId: 'pay-x', status: 'failed' });

  const result = payout.startPayout({
    day, winner: { user_id: now.uid, username: 'now2', score: 9 }, amount: 1, memo: 'm',
  });
  assert.deepEqual(result, { started: false, reason: 'other-winner', username: 'old2' });
});

test('donation cancel needs the donor, and never undoes a completed donation', async () => {
  const donor = signIn('donor');
  const other = signIn('other');
  db.recordDonation({ paymentId: 'don-pending', userId: donor.uid, username: 'donor', amount: 1, status: 'approved' });
  db.recordDonation({ paymentId: 'don-done', userId: donor.uid, username: 'donor', amount: 1, status: 'completed' });

  assert.equal((await call('POST', '/api/payments/cancel', { body: { paymentId: 'don-done' } })).status, 401);

  await call('POST', '/api/payments/cancel', { cookie: other.cookie, body: { paymentId: 'don-pending' } });
  assert.equal(db.getDonation('don-pending').status, 'approved');

  await call('POST', '/api/payments/cancel', { cookie: donor.cookie, body: { paymentId: 'don-done' } });
  assert.equal(db.getDonation('don-done').status, 'completed');

  await call('POST', '/api/payments/cancel', { cookie: donor.cookie, body: { paymentId: 'don-pending' } });
  assert.equal(db.getDonation('don-pending').status, 'cancelled');

  await call('POST', '/api/payments/cancel', { cookie: donor.cookie, body: { paymentId: 'made-up' } });
  assert.equal(db.getDonation('made-up'), undefined);
});

test('a completed donation stays completed even if a later write says otherwise', () => {
  db.recordDonation({ paymentId: 'don-final', amount: 2, status: 'completed' });
  db.recordDonation({ paymentId: 'don-final', status: 'error', note: 'late failure' });
  assert.equal(db.getDonation('don-final').status, 'completed');
});
