import { Router } from 'express';
import { asyncRoute } from '../util/async-route.js';
import rateLimit from 'express-rate-limit';
import site from '../../config/site.config.js';
import { requireAdminSession, isAdminUsername } from '../util/admin.js';
import { fields, update, reset, get as setting, GROUPS, SCHEMA } from '../settings.js';
import {
  allTargets, activeTargets, saveTargets, resetTargets, targetsCustomised, targetNames,
} from '../targets.js';
import { a2uConfigured, a2uPreflight, settleIncompleteServerPayments } from '../util/a2u.js';
import { paymentsConfigured } from '../util/pi.js';
import {
  rewardForDay, recentRewards, releaseClaim, overview, countUsers, donationTotals, settingsAudit, getUser,
  adTotals, adsByPlacement, createPost, updatePost, deletePost, postById, postBySlug, allPosts,
  exportAll, purgeSessions,
} from '../db.js';
import {
  audit, auditTrail, dailySeries, periodTotals, listUsers, userDetail, setExcluded, signOutEverywhere,
  browseRuns, removeRun, browseDonations, donationsByStatus, staleDonations, storage,
} from '../db-admin.js';
import { today, lastCompletedDay, dayRange, dayKey, isClaimable } from '../util/period.js';
import { reachStatus } from './stats.js';
import { toCsv } from './runs.js';
import { boardFor } from './rewards.js';
import { slugify, autoSummary, renderPostBody } from '../util/markup.js';
import { startPayout, payoutInFlight } from '../payout.js';
import { currentSession } from './auth.js';

const router = Router();

const writeLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

// Changes must arrive as JSON. A form on another site cannot send that without
// a preflight, which this server never answers, so a signed-in administrator
// cannot be made to press a button from somewhere else.
router.use((req, res, next) => {
  // req.is() answers null when there is no body, as in a DELETE, so read the header.
  const isJson = /^application\/json\b/i.test(req.get('content-type') || '');
  if (req.method === 'GET' || req.method === 'HEAD' || isJson) return next();
  res.status(415).json({ error: 'Send changes as application/json.' });
});

const paging = (req) => ({
  limit: Math.min(100, Math.max(1, Number(req.query.limit) || 25)),
  offset: Math.max(0, Number(req.query.offset) || 0),
  q: String(req.query.q || '').trim().slice(0, 80),
});

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

router.get('/session', (req, res) => {
  const session = currentSession(req);
  res.set('Cache-Control', 'no-store');
  res.json({
    signedIn: Boolean(session),
    username: session?.username || null,
    isAdmin: Boolean(session && isAdminUsername(session.username)),
    configured: site.server.adminUsernames.length > 0,
  });
});

router.get('/state', (req, res) => {
  if (!requireAdminSession(req, res)) return;

  const stats = overview();
  const donations = donationTotals();

  res.set('Cache-Control', 'no-store');
  res.json({
    settings: fields(),
    groups: GROUPS,
    audit: settingsAudit(),
    server: {
      apiKey: paymentsConfigured(),
      wallet: a2uConfigured(),
      adminUsernames: site.server.adminUsernames,
      network: site.pi.networkPassphrase || 'chosen by the SDK',
      today: today(),
      lastCompletedDay: lastCompletedDay(),
    },
    ads: {
      enabled: Boolean(setting('ads.enabled')),
      totals: adTotals(),
      byPlacement: adsByPlacement(30),
    },
    totals: {
      runs: stats?.runs || 0,
      runs24h: stats?.last_24h || 0,
      avgLatency: stats?.avg_latency || null,
      users: countUsers(),
      donations: donations?.count || 0,
      donated: donations?.total || 0,
    },
    rewards: recentRewards(30),
  });
});

router.put('/settings', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const { applied, before } = update(req.body?.settings || {}, session.username);
    for (const [key, value] of Object.entries(applied)) {
      const field = SCHEMA.find((f) => f.key === key);
      audit(session.username, 'settings', `Changed "${field.label}"`, { key, before: before[key], after: value });
    }
    console.log(`[admin] @${session.username} updated ${Object.keys(applied).join(', ') || 'nothing'}`);
    res.json({ saved: true, applied, settings: fields() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/settings/reset', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  const key = String(req.body?.key || '');
  const before = setting(key);
  if (!reset(key)) return res.status(400).json({ error: 'Unknown setting.' });
  const field = SCHEMA.find((f) => f.key === key);
  audit(session.username, 'settings', `Reset "${field.label}" to its default`, { key, before, after: setting(key) });
  res.json({ reset: true, settings: fields() });
});

router.post('/rewards/release', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  const day = String(req.body?.day || '');
  if (!isDay(day)) return res.status(400).json({ error: 'Invalid day.' });

  const row = rewardForDay(day);
  if (!row) return res.status(404).json({ error: 'No payout recorded for that day.' });
  if (row.status === 'paid') return res.status(409).json({ error: 'That payout already completed.' });

  const changed = releaseClaim(day, `released by @${session.username}`);
  audit(session.username, 'rewards', `Released the payout lock for ${day}`, { day, paymentId: row.payment_id });
  console.log(`[admin] @${session.username} released the stuck payout for ${day}`);
  res.json({
    released: changed > 0,
    paymentId: row.payment_id,
    txid: row.txid,
    note: row.payment_id
      ? 'A payment already exists on the Pi side. Retrying resumes it rather than creating a second one.'
      : 'No payment was created, so retrying starts from scratch.',
  });
});

router.post('/rewards/settle-pending', writeLimit, asyncRoute(async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  if (!a2uConfigured()) {
    return res.status(503).json({ error: 'PI_API_KEY and PI_WALLET_PRIVATE_SEED must both be set.' });
  }

  try {
    const handled = await settleIncompleteServerPayments();
    if (handled.length) audit(session.username, 'rewards', `Settled ${handled.length} open Pi payment(s)`, { handled });
    console.log(`[admin] @${session.username} settled ${handled.length} pending Pi payment(s)`);
    res.json({
      found: handled.length,
      handled,
      note: handled.length
        ? 'Anything marked resolved is now closed on the Pi side, so a new payout can be created.'
        : 'Pi reports no open server payment, so nothing was blocking a new payout.',
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
}));

router.get('/payout-check', asyncRoute(async (req, res) => {
  if (!requireAdminSession(req, res)) return;
  res.set('Cache-Control', 'no-store');
  res.json(await a2uPreflight());
}));

router.get('/leaderboard', (req, res) => {
  if (!requireAdminSession(req, res)) return;

  const requested = typeof req.query.day === 'string' ? req.query.day : lastCompletedDay();
  if (!isDay(requested)) return res.status(400).json({ error: 'Invalid day.' });

  const rows = boardFor(requested);

  res.set('Cache-Control', 'no-store');
  res.json({
    day: requested,
    today: today(),
    reward: rewardForDay(requested) || null,
    entries: rows.map((r, i) => ({
      rank: i + 1,
      userId: r.user_id,
      username: r.username,
      score: r.score,
      runs: r.qualifying_runs,
      canReceivePayments: (getUser(r.user_id)?.scopes || '').includes('wallet_address'),
    })),
  });
});

router.post('/rewards/pay', writeLimit, asyncRoute(async (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  if (!a2uConfigured()) {
    return res.status(503).json({
      error: 'PI_API_KEY and PI_WALLET_PRIVATE_SEED must both be set before a payout can be made.',
    });
  }

  const day = String(req.body?.day || lastCompletedDay());
  if (!isDay(day)) return res.status(400).json({ error: 'Invalid day.' });
  if (day > today()) return res.status(400).json({ error: 'That day has not started yet.' });

  const rows = boardFor(day, 1);
  const winner = rows[0];
  if (!winner) return res.status(404).json({ error: 'No qualifying results for that day.' });

  const existing = rewardForDay(day);
  if (existing?.status === 'paid') return res.status(409).json({ error: 'Already paid.' });

  const amount = Number(req.body?.amount ?? setting('rewards.amount'));
  if (!(amount > 0 && amount <= 1000)) return res.status(400).json({ error: 'Invalid amount.' });

  const result = startPayout({
    day,
    winner,
    amount,
    memo: setting('rewards.memo'),
    by: session.username,
  });

  if (!result.started) {
    const error =
      result.reason === 'paid'
        ? 'Already paid.'
        : result.reason === 'other-winner'
          ? `A payment for that day was already created for @${result.username || 'another account'}. ` +
            'Settle or cancel it on the Pi side before paying someone else.'
          : 'A payout for that day is already running. Watch its status, or release it if it is stale.';
    return res.status(409).json({ error });
  }

  audit(session.username, 'rewards', `Started a payout of ${amount} Pi to @${winner.username} for ${day}`, { day, amount });
  console.log(`[admin] @${session.username} started a payout of ${amount} Pi for ${day}`);
  res.status(202).json({
    started: true,
    day,
    amount,
    username: winner.username,
    early: day === today(),
    note: 'The payment runs in the background. Poll the status endpoint for the result.',
  });
}));

router.get('/rewards/status', (req, res) => {
  if (!requireAdminSession(req, res)) return;

  const day = String(req.query.day || lastCompletedDay());
  if (!isDay(day)) return res.status(400).json({ error: 'Invalid day.' });

  const row = rewardForDay(day);
  res.set('Cache-Control', 'no-store');
  res.json({
    day,
    running: payoutInFlight(day),
    status: row?.status || null,
    amount: row?.amount ?? null,
    username: row?.username || null,
    txid: row?.txid || null,
    paymentId: row?.payment_id || null,
    error: row?.error || null,
    paidAt: row?.paid_at || null,
  });
});

function readPost(body) {
  const title = String(body?.title || '').trim().slice(0, 160);
  if (!title) throw new Error('A title is required.');

  const text = String(body?.body || '').trim().slice(0, 40_000);
  if (!text) throw new Error('The body cannot be empty.');

  const requested = String(body?.slug || '').trim();
  return {
    title,
    body: text,
    slug: slugify(requested || title),
    summary: String(body?.summary || '').trim().slice(0, 300) || autoSummary(text),
    published: body?.published ? 1 : 0,
    pinned: body?.pinned ? 1 : 0,
  };
}

router.get('/news', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  res.set('Cache-Control', 'no-store');
  res.json({ items: allPosts(200) });
});

router.post('/news', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  try {
    const post = readPost(req.body);

    let slug = post.slug;
    for (let n = 2; postBySlug(slug); n += 1) slug = `${post.slug}-${n}`;

    const created = createPost({ ...post, slug, author: session.username });
    audit(session.username, 'news', `${created.published ? 'Published' : 'Drafted'} "${created.title}"`, { id: created.id });
    console.log(`[news] @${session.username} created "${created.title}"`);
    res.status(201).json({ post: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/news/:id', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  const id = Number(req.params.id);
  const existing = postById(id);
  if (!existing) return res.status(404).json({ error: 'No such post.' });

  try {
    const post = readPost(req.body);

    let slug = post.slug;
    for (let n = 2; ; n += 1) {
      const clash = postBySlug(slug);
      if (!clash || clash.id === id) break;
      slug = `${post.slug}-${n}`;
    }

    const updated = updatePost({ ...post, slug, id });
    const change = updated.published === existing.published ? 'Edited' : updated.published ? 'Published' : 'Unpublished';
    audit(session.username, 'news', `${change} "${updated.title}"`, { id });
    console.log(`[news] @${session.username} updated "${updated.title}"`);
    res.json({ post: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/news/:id', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;

  const post = postById(Number(req.params.id));
  if (!post || !deletePost(post.id)) return res.status(404).json({ error: 'No such post.' });
  // The text is kept in the trail, so a mistaken delete can be undone by hand.
  audit(session.username, 'news', `Deleted "${post.title}"`, { post });
  console.log(`[news] @${session.username} deleted post ${req.params.id}`);
  res.json({ deleted: true });
});

router.post('/news/preview', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const text = String(req.body?.body || '').slice(0, 40_000);
  res.json({ html: renderPostBody(text), summary: autoSummary(text), slug: slugify(String(req.body?.title || '')) });
});

/* ---------- overview ---------- */

const DAY_MS = 86_400_000;

/** Things that need a person, most urgent first. */
function attention() {
  const list = [];
  const add = (tone, title, text, href) => list.push({ tone, title, text, href });

  const rewardsOn = Boolean(setting('rewards.enabled'));
  if (rewardsOn && !a2uConfigured()) {
    add('bad', 'Rewards are on but cannot be paid', 'PI_API_KEY and PI_WALLET_PRIVATE_SEED must both be set on the server.', '/admin/system');
  }
  if (setting('donations.enabled') && !paymentsConfigured()) {
    add('bad', 'Donations are on but cannot be received', 'PI_API_KEY is not set on the server.', '/admin/system');
  }

  if (rewardsOn) {
    const start = dayRange(today()).from;
    const byHand = setting('rewards.mode') === 'admin-pays';
    for (let i = 1; i <= Number(setting('rewards.claimWindowDays')); i += 1) {
      const day = dayKey(start - i * DAY_MS + 1000);
      if (!isClaimable(day)) continue;
      const reward = rewardForDay(day);
      if (reward?.status === 'paid') continue;
      if (reward?.status === 'failed') {
        add('bad', `The payout for ${day} failed`, reward.error || 'No reason was recorded.', `/admin/rewards?day=${day}`);
      } else if (reward && !payoutInFlight(day)) {
        add('warn', `The payout for ${day} is stuck`, `It has been "${reward.status}" since ${new Date(reward.updated_at).toISOString().slice(0, 16).replace('T', ' ')} UTC.`, `/admin/rewards?day=${day}`);
      } else if (!reward && byHand) {
        const winner = boardFor(day, 1)[0];
        if (winner) add('warn', `@${winner.username} is waiting for the reward of ${day}`, `Payouts are set to be sent by you.`, `/admin/rewards?day=${day}`);
      }
    }
  }

  const stale = staleDonations(3_600_000);
  if (stale) add('warn', `${stale} donation${stale === 1 ? '' : 's'} never finished`, 'Approved more than an hour ago without a transaction. Usually the donor closed the wallet.', '/admin/donations?status=approved');

  for (const t of reachStatus()) {
    if (t.samples >= 10 && t.reach < 60) {
      add('warn', `${t.name} answers only ${t.reach}% of the time`, `From ${t.samples} measurements in the last 24 hours. It may be blocked for many of your visitors.`, '/admin/services');
    }
  }

  const active = activeTargets().length;
  if (active < Number(setting('rewards.minReachable'))) {
    add('bad', 'No run can qualify for the leaderboard', `A run must reach ${setting('rewards.minReachable')} services, but only ${active} are switched on.`, '/admin/services');
  }
  if (/@example\.com$/.test(setting('brand.email')) || /t\.me\/example$/.test(setting('brand.telegram'))) {
    add('warn', 'Contact details are still the examples', 'Visitors see hello@example.com or t.me/example on the About page.', '/admin/settings#Brand');
  }
  if (/example\.com/.test(site.brand.url)) {
    add('warn', 'SITE_URL is still the example address', 'Search engines and shared links will point at the wrong site until it is set.', '/admin/system');
  }
  return list;
}

router.get('/overview', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const offset = Number(setting('rewards.dayOffsetMinutes') || 0) * 60_000;
  const to = dayRange(today()).to;
  const from = to - days * DAY_MS;

  res.set('Cache-Control', 'no-store');
  res.json({
    days,
    series: dailySeries({ from, to, offset }),
    previousSeries: dailySeries({ from: from - days * DAY_MS, to: from, offset }),
    now: periodTotals(from, to),
    before: periodTotals(from - days * DAY_MS, from),
    services: reachStatus(),
    attention: attention(),
    leader: boardFor(today(), 1)[0] || null,
    activity: auditTrail({ limit: 6 }),
  });
});

/* ---------- services ---------- */

const servicesState = () => ({
  items: allTargets(),
  customised: targetsCustomised(),
  minReachable: setting('rewards.minReachable'),
});

router.get('/services', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  res.set('Cache-Control', 'no-store');
  res.json({ ...servicesState(), status: reachStatus() });
});

router.put('/services', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  try {
    const { before, after } = saveTargets(req.body?.items, session.username);
    const brief = (list) => list.filter((t) => t.enabled).map((t) => t.name);
    audit(session.username, 'services', 'Changed the list of measured services', { before: brief(before), after: brief(after) });
    res.json(servicesState());
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/services/reset', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  resetTargets();
  audit(session.username, 'services', 'Restored the default services');
  res.json(servicesState());
});

/* ---------- runs ---------- */

router.get('/runs', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  res.set('Cache-Control', 'no-store');
  res.json({ ...browseRuns({ ...paging(req), only: String(req.query.only || '') }), names: targetNames() });
});

router.delete('/runs/:id', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  const run = removeRun(Number(req.params.id));
  if (!run) return res.status(404).json({ error: 'That run is already gone.' });
  const who = run.user_id ? '@' + (getUser(run.user_id)?.username || 'unknown') : 'a visitor without an account';
  audit(session.username, 'runs', `Deleted a run by ${who}`, { id: run.id, at: run.created_at });
  res.json({ deleted: true });
});

const csv = (res, name, rows, cols) => {
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send('\uFEFF' + toCsv(rows, cols));
};

router.get('/runs.csv', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const cols = ['run_id', 'created_at', 'isp', 'asn', 'country', 'city', 'platform', 'browser', 'target', 'latency', 'ok'];
  csv(res, 'latency-runs', exportAll(20_000).map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() })), cols);
});

/* ---------- accounts ---------- */

const person = (u) => ({
  id: u.id,
  username: u.username,
  firstSeen: u.first_seen,
  lastSeen: u.last_seen,
  excluded: Boolean(u.excluded),
  canReceivePayments: (u.scopes || '').includes('wallet_address'),
  isAdmin: isAdminUsername(u.username),
});

router.get('/users', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const { total, items } = listUsers({
    ...paging(req),
    sort: String(req.query.sort || 'recent'),
    only: String(req.query.only || ''),
  });
  res.set('Cache-Control', 'no-store');
  res.json({ total, items: items.map((u) => ({ ...person(u), runs: u.runs, wins: u.wins })) });
});

router.get('/users/:id', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const u = userDetail(req.params.id);
  if (!u) return res.status(404).json({ error: 'No such account.' });
  res.set('Cache-Control', 'no-store');
  res.json({
    user: { ...person(u), scopes: u.scopes, sessions: u.sessions },
    runs: u.recentRuns.map((r) => ({
      id: r.id, created_at: r.created_at, isp: r.isp, country: r.country, city: r.city,
      duration_ms: r.duration_ms, samples: r.samples,
    })),
    rewards: u.rewards,
    donations: u.donations,
    names: targetNames(),
  });
});

router.post('/users/:id/exclude', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  const user = getUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'No such account.' });
  const on = Boolean(req.body?.excluded);
  const reason = String(req.body?.reason || '').trim().slice(0, 200);
  setExcluded(user.id, on);
  audit(session.username, 'users', on ? `Took @${user.username} off the leaderboard` : `Put @${user.username} back on the leaderboard`, reason ? { reason } : null);
  res.json({ user: person(getUser(user.id)) });
});

router.post('/users/:id/sign-out', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  const user = getUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'No such account.' });
  const ended = signOutEverywhere(user.id);
  audit(session.username, 'users', `Signed @${user.username} out everywhere`, { sessions: ended });
  res.json({ ended });
});

/* ---------- donations ---------- */

const DONATION_STATES = ['pending', 'approved', 'completed', 'cancelled', 'error'];

router.get('/donations', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const status = DONATION_STATES.includes(req.query.status) ? req.query.status : '';
  res.set('Cache-Control', 'no-store');
  res.json({ ...browseDonations({ ...paging(req), status }), byStatus: donationsByStatus() });
});

router.get('/donations.csv', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const { items } = browseDonations({ limit: 20_000 });
  csv(res, 'donations', items.map((d) => ({ ...d, created_at: new Date(d.created_at).toISOString() })),
    ['created_at', 'username', 'amount', 'memo', 'status', 'network', 'txid', 'payment_id']);
});

/* ---------- activity ---------- */

router.get('/activity', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const limit = 40;
  const items = auditTrail({
    area: String(req.query.area || ''),
    before: Math.max(0, Number(req.query.before) || 0),
    limit: limit + 1,
  });
  res.set('Cache-Control', 'no-store');
  res.json({ items: items.slice(0, limit), more: items.length > limit });
});

/* ---------- system ---------- */

router.get('/system', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  const memory = process.memoryUsage();
  res.set('Cache-Control', 'no-store');
  res.json({
    // Only whether a value is present. Secrets never leave the server.
    environment: [
      { name: 'SITE_URL', ok: !/example\.com/.test(site.brand.url), value: site.brand.url, need: 'Canonical links, sitemap and sign-in address' },
      { name: 'PI_CLIENT_ID', ok: Boolean(site.pi.clientId), need: 'Pi sign-in outside the Pi Browser' },
      { name: 'PI_API_KEY', ok: paymentsConfigured(), need: 'Donations, rewards and ad checks' },
      { name: 'PI_WALLET_PRIVATE_SEED', ok: a2uConfigured(), need: 'Sending rewards' },
      { name: 'PI_VALIDATION_KEY', ok: Boolean(site.pi.validationKey), need: 'Domain check in the Pi Developer Portal' },
      { name: 'HASH_SALT', ok: Boolean(process.env.HASH_SALT) && !/^replace/.test(process.env.HASH_SALT), need: 'Keeps hashed addresses and run tokens valid across restarts' },
      { name: 'ADMIN_USERNAMES', ok: site.server.adminUsernames.length > 0, value: site.server.adminUsernames.map((u) => '@' + u).join(', '), need: 'Who may open this panel' },
      { name: 'PI_NETWORK', ok: true, value: site.network.name, need: 'Testnet or Mainnet' },
    ],
    runtime: {
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      uptime: Math.round(process.uptime()),
      memory: memory.rss,
      host: req.get('host'),
      secure: req.secure,
    },
    storage: storage(),
    today: today(),
    lastCompletedDay: lastCompletedDay(),
  });
});

router.post('/system/clear-sessions', writeLimit, (req, res) => {
  const session = requireAdminSession(req, res);
  if (!session) return;
  const removed = purgeSessions();
  audit(session.username, 'system', `Cleared ${removed} expired session${removed === 1 ? '' : 's'}`);
  res.json({ removed });
});

export default router;
