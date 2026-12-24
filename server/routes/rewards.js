import { Router } from 'express';
import { asyncRoute } from '../util/async-route.js';
import rateLimit from 'express-rate-limit';
import site from '../../config/site.config.js';
import { get as setting } from '../settings.js';
import { requireAdmin } from '../util/auth-token.js';
import { a2uConfigured } from '../util/a2u.js';
import { leaderboard, rewardForDay, recentRewards, getUser } from '../db.js';
import { dayKey, dayRange, today, lastCompletedDay, isClaimable } from '../util/period.js';
import { currentSession } from './auth.js';
import { startPayout } from '../payout.js';

const router = Router();

function rewardsLive() {
  return Boolean(setting('rewards.enabled')) && a2uConfigured();
}

const claimLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many claim attempts. Please try again later.' },
});

export function boardFor(day, limit = setting('rewards.leaderboardSize')) {
  const { from, to } = dayRange(day);
  const reward = rewardForDay(day);
  const cutoff = reward?.paid_at ? Math.min(to, reward.paid_at) : to;

  return leaderboard({
    from,
    to: cutoff,
    minReachable: setting('rewards.minReachable'),
    minLatency: setting('rewards.minLatencyMs'),
    limit,
  });
}

function publicRow(row, index) {
  return {
    rank: index + 1,
    username: row.username,
    score: row.score,
    runs: row.qualifying_runs,
  };
}

router.get('/leaderboard', (req, res) => {
  const requested = typeof req.query.day === 'string' ? req.query.day : today();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today();

  // Everyone who qualified, so a signed-in visitor outside the published
  // rows still learns where they stand.
  const rows = boardFor(day, 1000);
  const session = currentSession(req);
  const winner = rows[0] || null;
  const reward = rewardForDay(day);

  const isWinner = Boolean(session && winner && rows[0] && session.user_id === rows[0].user_id);
  const settled = day < today();

  res.set('Cache-Control', 'no-store');
  res.json({
    day,
    today: today(),
    lastCompletedDay: lastCompletedDay(),
    settled,
    frozenAt: rewardForDay(day)?.paid_at || null,
    ranked: rows.length,
    entries: rows.slice(0, setting('rewards.leaderboardSize')).map(publicRow),
    you: session
      ? {
          username: session.username,
          rank: rows.findIndex((r) => r.user_id === session.user_id) + 1 || null,
          isWinner,
          score: rows.find((r) => r.user_id === session.user_id)?.score ?? null,
          behind: gapAhead(rows, session.user_id),
          excluded: Boolean(getUser(session.user_id)?.excluded),
          canReceivePayments: (getUser(session.user_id)?.scopes || '').includes('wallet_address'),
        }
      : null,
    reward: {
      enabled: rewardsLive(),
      amount: setting('rewards.amount'),
      status: reward?.status || null,
      txid: reward?.txid || null,
      claimedBy: reward?.username || null,
      mode: setting('rewards.mode'),
      claimable:
        rewardsLive() &&
        setting('rewards.mode') === 'winner-claims' &&
        isWinner &&
        isClaimable(day) &&
        (!reward || reward.status === 'failed'),
      claimableFrom: settled ? null : lastCompletedDay(),
    },
  });
});

/** Milliseconds between someone and the place above them. */
function gapAhead(rows, userId) {
  const i = rows.findIndex((r) => r.user_id === userId);
  return i > 0 ? Math.round((rows[i].score - rows[i - 1].score) * 10) / 10 : null;
}

const ARCHIVE_DAYS = 14;
let archive = { at: 0, key: '', items: [] };

// Winners of the last two weeks. Finished days barely change, so this is
// worked out at most once a minute.
router.get('/archive', (req, res) => {
  if (Date.now() - archive.at > 60_000 || archive.key !== today()) {
    const start = dayRange(today()).from;
    const items = [];
    for (let i = 1; i <= ARCHIVE_DAYS; i += 1) {
      const day = dayKey(start - i * 86_400_000 + 1000);
      const winner = boardFor(day, 1)[0];
      const reward = rewardForDay(day);
      const paid = reward?.status === 'paid';
      if (!winner && !paid) continue;
      items.push({
        day,
        username: paid ? reward.username : winner.username,
        score: paid ? reward.score : winner.score,
        paid: paid ? { amount: reward.amount, txid: reward.txid } : null,
      });
    }
    archive = { at: Date.now(), key: today(), items };
  }
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ items: archive.items });
});

router.post('/claim', claimLimit, asyncRoute(async (req, res) => {
  if (!rewardsLive()) {
    return res.status(503).json({ error: 'Rewards are not enabled on this server.' });
  }
  if (setting('rewards.mode') !== 'winner-claims') {
    return res.status(403).json({ error: 'Rewards on this site are released by an administrator.' });
  }

  const session = currentSession(req);
  if (!session) return res.status(401).json({ error: 'Sign in with Pi to claim a reward.' });

  const requested = typeof req.body?.day === 'string' ? req.body.day : lastCompletedDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested)) {
    return res.status(400).json({ error: 'Invalid day.' });
  }
  if (!isClaimable(requested)) {
    return res.status(400).json({
      error: `That day is not claimable. A day can be claimed once it has finished, for ${setting('rewards.claimWindowDays')} days.`,
    });
  }

  const rows = boardFor(requested);
  const winner = rows[0];
  if (!winner) return res.status(404).json({ error: 'No qualifying results for that day.' });
  if (winner.user_id !== session.user_id) {
    return res.status(403).json({ error: 'You are not the winner for that day.' });
  }

  // startPayout takes the claim lock itself. Taking it here as well made the
  // second attempt inside startPayout fail, so every claim answered 409 and
  // left the reward stuck in "processing".
  const result = startPayout({
    day: requested,
    winner,
    amount: setting('rewards.amount'),
    memo: setting('rewards.memo'),
    by: session.username,
  });

  if (!result.started) {
    const error =
      result.reason === 'paid'
        ? 'That reward has already been paid.'
        : result.reason === 'other-winner'
          ? 'A payout for that day was already started for another account. An administrator needs to look at it.'
          : 'That reward is already being processed.';
    return res.status(409).json({ error });
  }

  res.status(202).json({
    started: true,
    day: requested,
    amount: setting('rewards.amount'),
    note: 'The payment is being sent. This page will show the result shortly.',
  });
}));

router.get('/status', (req, res) => {
  const day = typeof req.query.day === 'string' ? req.query.day : lastCompletedDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return res.status(400).json({ error: 'Invalid day.' });

  const row = rewardForDay(day);
  res.set('Cache-Control', 'no-store');
  res.json({ day, status: row?.status || null, txid: row?.txid || null, error: row?.error || null });
});

router.get('/history', (req, res) => {
  if (!requireAdmin(req, res, site.server.adminToken)) return;
  res.json({ items: recentRewards(60) });
});

export default router;
