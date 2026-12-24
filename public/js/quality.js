// Turns a latency run into the numbers people actually ask about: how
// steady the connection is, how many requests failed, an overall grade and
// whether it is good enough for calls, games and streaming.
//
// Display only. Nothing here is sent to the server or used for the
// leaderboard, which ranks on latency alone.
//
// Thresholds are for browser-measured round trips (a full HTTPS request),
// which read higher than command-line ping; they match the colour bands the
// rest of the site uses (under 80 ms good, over 200 ms slow).

const median = (values) => {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

export function runJitter(results) {
  const j = median(results.filter((r) => r.ok).map((r) => r.jitter));
  return j === null ? null : Math.round(j * 10) / 10;
}

/**
 * Share of requests that failed, as a percentage, counted only across the
 * services that answered at least once. A service that never answers is
 * usually blocked or filtered on the visitor's network, which says nothing
 * about the stability of their connection; it shows up in "reachable".
 */
export function runLoss(results) {
  const answered = results.filter((r) => r.ok);
  const sent = answered.reduce((n, r) => n + (r.sent || 0), 0);
  if (!sent) return null;
  const lost = answered.reduce((n, r) => n + (r.lost || 0), 0);
  return Math.round((lost / sent) * 1000) / 10;
}

// Linear score between a "perfect" and a "useless" value.
const scale = (value, best, worst) => {
  if (value === null || value === undefined) return null;
  if (value <= best) return 100;
  if (value >= worst) return 0;
  return 100 * (1 - (value - best) / (worst - best));
};

export function grade({ median: med, jitter, loss }) {
  if (med === null || med === undefined) return null;
  const parts = [
    [scale(med, 25, 400), 0.6],
    [scale(jitter, 3, 60), 0.25],
    [scale(loss, 0, 20), 0.15],
  ].filter(([score]) => score !== null);
  const weight = parts.reduce((w, [, k]) => w + k, 0);
  const score = Math.round(parts.reduce((s, [v, k]) => s + v * k, 0) / weight);

  const letter =
    score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 72 ? 'B' : score >= 58 ? 'C' : score >= 42 ? 'D' : 'F';
  const tone = score >= 72 ? 'ok' : score >= 42 ? 'warn' : 'bad';
  return { score, letter, tone };
}

// Loss limits are loose on purpose: a run sends only a few dozen requests,
// so one timed-out request is already a couple of percent.
const USE_CASES = [
  { id: 'browsing', label: 'Web browsing', good: { med: 200, jit: 60, loss: 10 }, fair: { med: 400, jit: 120, loss: 25 } },
  { id: 'streaming', label: 'HD and 4K streaming', good: { med: 300, jit: 80, loss: 5 }, fair: { med: 500, jit: 150, loss: 15 } },
  { id: 'calls', label: 'Video calls', good: { med: 150, jit: 30, loss: 3 }, fair: { med: 250, jit: 50, loss: 8 } },
  { id: 'gaming', label: 'Online gaming', good: { med: 80, jit: 15, loss: 2 }, fair: { med: 150, jit: 30, loss: 5 } },
  { id: 'competitive', label: 'Competitive and cloud gaming', good: { med: 40, jit: 8, loss: 1 }, fair: { med: 80, jit: 15, loss: 3 } },
];

const within = (value, limit) => value === null || value === undefined || value <= limit;

export function useCases({ median: med, jitter, loss }) {
  if (med === null || med === undefined) return [];
  return USE_CASES.map((u) => {
    const fits = (t) => within(med, t.med) && within(jitter, t.jit) && within(loss, t.loss);
    const rating = fits(u.good) ? 'good' : fits(u.fair) ? 'fair' : 'poor';
    return { id: u.id, label: u.label, rating };
  });
}

export const RATING_TEXT = { good: 'Great', fair: 'Usable', poor: 'Struggles' };
