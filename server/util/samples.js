import { num } from './net.js';

/**
 * Turn the samples a browser posted into the rows we store.
 *
 * - Only known targets are kept, and each target at most once (the first
 *   entry wins). Without this, ten copies of one target would count as ten
 *   reachable targets on the leaderboard.
 * - A latency is only kept for a sample marked ok, and must be a finite
 *   number between 0 and 60 s.
 *
 * Returns the cleaned samples and whether any reachable sample is faster
 * than minLatencyMs, which no real round trip over the internet is.
 */
export function sanitizeSamples(incoming, allowedTargets, minLatencyMs = 0) {
  const list = Array.isArray(incoming) ? incoming : [];
  const seen = new Set();
  const samples = [];

  for (const s of list) {
    const target = s?.target;
    if (typeof target !== 'string' || !allowedTargets.has(target) || seen.has(target)) continue;
    seen.add(target);

    const latency = s.ok ? num(s.latency, 0, 60_000) : null;
    const ok = Boolean(s.ok) && latency !== null;
    samples.push({ target, latency: ok ? latency : null, ok });
  }

  const floor = Number(minLatencyMs) || 0;
  const implausible = samples.some((s) => s.ok && s.latency < floor);

  return { samples, implausible };
}
