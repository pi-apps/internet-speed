// Queries behind the admin panel and the service status page. The tables
// themselves, and everything the public site writes, are in db.js.
import fs from 'node:fs';
import { db, getUser, listRuns } from './db.js';

/* ---------- service status ---------- */

const hourlyReach = db.prepare(`
  SELECT s.target AS target,
         CAST((r.created_at - @from) / 3600000 AS INTEGER) AS slot,
         COUNT(*) AS samples, SUM(s.ok) AS reached,
         ROUND(AVG(CASE WHEN s.ok = 1 THEN s.latency END), 1) AS latency
  FROM runs r JOIN samples s ON s.run_id = r.id
  WHERE r.created_at >= @from
  GROUP BY s.target, slot`);

export const reachByHour = (from) => hourlyReach.all({ from });

/* ---------- audit trail ---------- */

const auditStmt = {
  add: db.prepare(`INSERT INTO audit_log (at, actor, area, action, detail) VALUES (?, ?, ?, ?, ?)`),
  list: db.prepare(`
    SELECT * FROM audit_log
    WHERE (@area = '' OR area = @area) AND (@before = 0 OR id < @before)
    ORDER BY id DESC LIMIT @limit`),
};

export const audit = (actor, area, action, detail = null) =>
  auditStmt.add.run(Date.now(), actor ?? null, area, action, detail === null ? null : JSON.stringify(detail));

export const auditTrail = ({ area = '', before = 0, limit = 50 } = {}) =>
  auditStmt.list
    .all({ area, before, limit })
    .map((r) => ({ ...r, detail: r.detail ? JSON.parse(r.detail) : null }));

/* ---------- numbers over time ---------- */

// `offset` shifts the day boundary the same way the leaderboard does.
const DAY = (column) => `date((${column} + @offset) / 1000, 'unixepoch')`;
const seriesStmt = [
  `SELECT ${DAY('created_at')} AS day, COUNT(*) AS runs,
          COUNT(DISTINCT client_id) AS visitors, COUNT(DISTINCT user_id) AS accounts
   FROM runs WHERE created_at >= @from AND created_at < @to GROUP BY day`,
  `SELECT ${DAY('r.created_at')} AS day, ROUND(AVG(CASE WHEN s.ok = 1 THEN s.latency END), 1) AS latency
   FROM runs r JOIN samples s ON s.run_id = r.id
   WHERE r.created_at >= @from AND r.created_at < @to GROUP BY day`,
  `SELECT ${DAY('first_seen')} AS day, COUNT(*) AS users
   FROM users WHERE first_seen >= @from AND first_seen < @to GROUP BY day`,
  `SELECT ${DAY('created_at')} AS day, ROUND(SUM(amount), 4) AS donated
   FROM donations WHERE status = 'completed' AND created_at >= @from AND created_at < @to GROUP BY day`,
].map((sql) => db.prepare(sql));

/** One row per day, days without activity included. */
export function dailySeries({ from, to, offset }) {
  const days = new Map();
  for (let t = from; t < to; t += 86_400_000) {
    const day = new Date(t + offset).toISOString().slice(0, 10);
    days.set(day, { day, runs: 0, visitors: 0, accounts: 0, latency: null, users: 0, donated: 0 });
  }
  for (const query of seriesStmt) {
    for (const row of query.all({ from, to, offset })) {
      if (days.has(row.day)) Object.assign(days.get(row.day), row);
    }
  }
  return [...days.values()];
}

const periodStmt = db.prepare(`
  SELECT
    (SELECT COUNT(*) FROM runs WHERE created_at >= @from AND created_at < @to) AS runs,
    (SELECT COUNT(DISTINCT client_id) FROM runs WHERE created_at >= @from AND created_at < @to) AS visitors,
    (SELECT ROUND(AVG(s.latency), 1) FROM samples s JOIN runs r ON r.id = s.run_id
      WHERE s.ok = 1 AND r.created_at >= @from AND r.created_at < @to) AS latency,
    (SELECT COUNT(*) FROM users WHERE first_seen >= @from AND first_seen < @to) AS users,
    (SELECT COALESCE(ROUND(SUM(amount), 4), 0) FROM donations
      WHERE status = 'completed' AND created_at >= @from AND created_at < @to) AS donated,
    (SELECT COALESCE(ROUND(SUM(amount), 4), 0) FROM rewards
      WHERE status = 'paid' AND paid_at >= @from AND paid_at < @to) AS paid`);

export const periodTotals = (from, to) => periodStmt.get({ from, to });

/* ---------- people ---------- */

const like = (q) => `%${String(q).replace(/^@/, '').replace(/[\\%_]/g, '\\$&')}%`;
const matches = (column) => `COALESCE(${column}, '') LIKE @q ESCAPE '\\'`;

const USER_ORDER = {
  recent: 'u.last_seen DESC',
  newest: 'u.first_seen DESC',
  runs: 'runs DESC, u.last_seen DESC',
  name: 'u.username COLLATE NOCASE ASC',
};

export function listUsers({ q = '', sort = 'recent', only = '', limit = 25, offset = 0 } = {}) {
  const where = [matches('u.username')];
  if (only === 'excluded') where.push('u.excluded = 1');
  if (only === 'wallet') where.push(`u.scopes LIKE '%wallet_address%'`);
  const params = { q: like(q) };
  const filter = where.join(' AND ');
  return {
    total: db.prepare(`SELECT COUNT(*) AS n FROM users u WHERE ${filter}`).get(params).n,
    items: db
      .prepare(`
        SELECT u.id, u.username, u.scopes, u.first_seen, u.last_seen, u.excluded,
               (SELECT COUNT(*) FROM runs r WHERE r.user_id = u.id) AS runs,
               (SELECT COUNT(*) FROM rewards w WHERE w.user_id = u.id AND w.status = 'paid') AS wins
        FROM users u WHERE ${filter}
        ORDER BY ${USER_ORDER[sort] || USER_ORDER.recent} LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset }),
  };
}

const personStmt = {
  sessions: db.prepare(`SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?`),
  rewards: db.prepare(`SELECT * FROM rewards WHERE user_id = ? ORDER BY day DESC LIMIT 20`),
  donations: db.prepare(`SELECT * FROM donations WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`),
  exclude: db.prepare(`UPDATE users SET excluded = ? WHERE id = ?`),
  signOut: db.prepare(`DELETE FROM sessions WHERE user_id = ?`),
};

export function userDetail(id) {
  const user = getUser(id);
  if (!user) return null;
  return {
    ...user,
    sessions: personStmt.sessions.get(id, Date.now()).n,
    rewards: personStmt.rewards.all(id),
    donations: personStmt.donations.all(id),
    recentRuns: listRuns({ userId: id }, 15),
  };
}

export const setExcluded = (id, on) => personStmt.exclude.run(on ? 1 : 0, id).changes === 1;
export const signOutEverywhere = (id) => personStmt.signOut.run(id).changes;

/* ---------- runs ---------- */

const samplesFor = db.prepare(
  `SELECT run_id, target, latency, ok FROM samples WHERE run_id IN (SELECT value FROM json_each(?))`
);

export function browseRuns({ q = '', only = '', limit = 25, offset = 0 } = {}) {
  const where = [`(${['u.username', 'r.isp', 'r.country'].map(matches).join(' OR ')})`];
  if (only === 'signed-in') where.push('r.user_id IS NOT NULL');
  if (only === 'unranked') where.push('r.user_id IS NOT NULL AND r.duration_ms IS NULL');
  const filter = where.join(' AND ');
  const params = { q: like(q) };
  const from = 'FROM runs r LEFT JOIN users u ON u.id = r.user_id';

  const items = db
    .prepare(`
      SELECT r.id, r.created_at, r.user_id, u.username, r.isp, r.country, r.city, r.platform, r.browser, r.duration_ms
      ${from} WHERE ${filter} ORDER BY r.created_at DESC LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit, offset })
    .map((r) => ({ ...r, samples: [] }));
  const byRun = new Map(items.map((r) => [r.id, r]));
  for (const s of samplesFor.all(JSON.stringify([...byRun.keys()]))) {
    byRun.get(s.run_id).samples.push({ target: s.target, latency: s.latency, ok: Boolean(s.ok) });
  }
  return { total: db.prepare(`SELECT COUNT(*) AS n ${from} WHERE ${filter}`).get(params).n, items };
}

const runStmt = {
  get: db.prepare(`SELECT * FROM runs WHERE id = ?`),
  samples: db.prepare(`DELETE FROM samples WHERE run_id = ?`),
  run: db.prepare(`DELETE FROM runs WHERE id = ?`),
};

export const removeRun = db.transaction((id) => {
  const run = runStmt.get.get(id);
  if (!run) return null;
  runStmt.samples.run(id);
  runStmt.run.run(id);
  return run;
});

/* ---------- donations ---------- */

export function browseDonations({ status = '', q = '', limit = 25, offset = 0 } = {}) {
  const where = [`(${['username', 'memo', 'txid', 'payment_id'].map(matches).join(' OR ')})`];
  const params = { q: like(q) };
  if (status) {
    where.push('status = @status');
    params.status = status;
  }
  const filter = where.join(' AND ');
  return {
    total: db.prepare(`SELECT COUNT(*) AS n FROM donations WHERE ${filter}`).get(params).n,
    items: db
      .prepare(`SELECT * FROM donations WHERE ${filter} ORDER BY created_at DESC LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset }),
  };
}

export const donationsByStatus = () =>
  db.prepare(`SELECT status, COUNT(*) AS n, ROUND(SUM(amount), 4) AS amount FROM donations GROUP BY status`).all();

export const staleDonations = (olderThanMs) =>
  db
    .prepare(`SELECT COUNT(*) AS n FROM donations WHERE status IN ('pending', 'approved') AND updated_at < ?`)
    .get(Date.now() - olderThanMs).n;

/* ---------- system ---------- */

const TABLES = ['runs', 'samples', 'users', 'sessions', 'donations', 'rewards', 'posts', 'ad_views', 'audit_log'];

export function storage() {
  const size = (suffix) => {
    try {
      return fs.statSync(db.name + suffix).size;
    } catch {
      return 0;
    }
  };
  return {
    bytes: size('') + size('-wal'),
    tables: Object.fromEntries(TABLES.map((t) => [t, db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n])),
    expiredSessions: db.prepare(`SELECT COUNT(*) AS n FROM sessions WHERE expires_at < ?`).get(Date.now()).n,
    oldestRun: db.prepare(`SELECT MIN(created_at) AS t FROM runs`).get().t,
  };
}
