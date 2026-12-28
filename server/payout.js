import {
  recordReward, rewardForDay, beginClaim, releaseStuckClaims, dropUnpaidReward,
} from './db.js';
import {
  createA2UPayment, submitA2UPayment, completeA2UPayment,
  describeA2UError, settleIncompleteServerPayments,
} from './util/a2u.js';
import { getPayment } from './util/pi.js';

const running = new Map();

// Swappable so tests can run a payout without talking to Pi.
const defaultApi = {
  createA2UPayment, submitA2UPayment, completeA2UPayment,
  settleIncompleteServerPayments, getPayment,
};
let api = defaultApi;
export function _setPayoutApi(overrides) {
  api = overrides ? { ...defaultApi, ...overrides } : defaultApi;
}

export function recoverInterruptedPayouts() {
  const n = releaseStuckClaims('interrupted by a server restart');
  if (n) console.warn(`[a2u] released ${n} payout(s) left mid-flight by a restart`);
  return n;
}

export const payoutInFlight = (day) => running.has(day);
export const payoutTask = (day) => running.get(day) || null;

/**
 * Start paying the reward for a day in the background.
 *
 * This is the only place that takes the claim lock, so callers must not call
 * beginClaim themselves (doing so made every winner claim fail with 409).
 *
 * Returns { started: true } or { started: false, reason, ... } where reason is
 * one of: running, paid, other-winner, locked.
 */
export function startPayout({ day, winner, amount, memo, by }) {
  if (running.has(day)) return { started: false, reason: 'running' };

  let existing = rewardForDay(day);
  if (existing?.status === 'paid') return { started: false, reason: 'paid' };

  if (existing && existing.user_id !== winner.user_id) {
    // An earlier attempt was for someone else. If nothing was ever created on
    // the Pi side it is safe to drop and start over for the current winner.
    // If a payment exists, money may already be moving to that person.
    if (existing.payment_id || !dropUnpaidReward(day)) {
      return { started: false, reason: 'other-winner', username: existing.username };
    }
    existing = null;
  }

  recordReward({
    day,
    userId: winner.user_id,
    username: winner.username,
    score: winner.score,
    amount,
    memo,
    status: existing ? existing.status : 'pending',
  });

  if (!beginClaim(day, winner.user_id)) return { started: false, reason: 'locked' };

  const task = run({ day, winner, amount, memo, by, existing }).finally(() => running.delete(day));
  running.set(day, task);
  return { started: true };
}

async function run({ day, winner, amount, memo, by, existing }) {
  let paymentId = existing?.payment_id || null;
  let txid = existing?.txid || null;

  const save = (patch) =>
    recordReward({ day, userId: winner.user_id, amount, paymentId, txid, ...patch });

  try {
    if (!paymentId) {
      const settled = await api.settleIncompleteServerPayments();
      const blocked = settled.find((h) => !h.resolved);
      if (settled.length) {
        console.log(`[a2u] settled ${settled.length} stale server payment(s) before ${day}`);
      }
      if (blocked) {
        throw new Error(
          `A previous payout (${blocked.id}) is still open on the Pi side and could not be settled: ${blocked.error}. ` +
          'Pi allows one open server payment at a time.'
        );
      }

      save({ status: 'creating' });
      paymentId = await api.createA2UPayment({
        uid: winner.user_id,
        amount,
        memo,
        metadata: { kind: 'daily-latency-reward', day, score: winner.score, by: by || null },
      });
      save({ status: 'submitting' });
      console.log(`[a2u] created payment ${paymentId} for ${day}`);
    } else if (!txid) {
      // A retry of a payment we created before. The earlier submit may have
      // reached the blockchain even though we never saw the txid (a timeout,
      // a restart). Submitting again would send the Pi a second time, so ask
      // Pi first and only submit when no transaction is linked.
      const known = await api.getPayment(paymentId);
      const linked = known?.transaction?.txid || null;
      if (linked) {
        txid = linked;
        console.log(`[a2u] ${paymentId} already has txid ${txid}; completing instead of resubmitting`);
        save({ status: 'completing' });
      }
    }

    if (!txid) {
      save({ status: 'submitting' });
      txid = await api.submitA2UPayment(paymentId);
      console.log(`[a2u] submitted ${paymentId} txid ${txid}`);
      save({ status: 'completing' });
    }

    await api.completeA2UPayment(paymentId, txid);
    save({ status: 'paid', error: null, paidAt: Date.now() });
    console.log(`[a2u] paid ${amount} Pi to @${winner.username} for ${day}`);
  } catch (err) {
    const detail = describeA2UError(err);
    console.error(`[a2u] payout failed for ${day}: ${detail}`);
    save({ status: 'failed', error: detail.slice(0, 400) });
  }
}
