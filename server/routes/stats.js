import { Router } from 'express';
import { get as setting } from '../settings.js';
import { overview, byTarget, byIsp, hourly, countUsers } from '../db.js';
import { reachByHour } from '../db-admin.js';
import { activeTargets } from '../targets.js';

const router = Router();

let cache = { at: 0, data: null };
const TTL = 60_000;

router.get('/', (req, res) => {
  if (!setting('features.publicStats')) {
    return res.status(503).json({ error: 'Public statistics are disabled on this server.' });
  }

  if (cache.data && Date.now() - cache.at < TTL) {
    res.set('Cache-Control', 'public, max-age=60');
    return res.json(cache.data);
  }

  const data = {
    overview: { ...overview(), pi_users: countUsers() },
    targets: byTarget(30),
    isps: byIsp(30, 3),
    hourly: hourly(7),
    generatedAt: Date.now(),
  };

  cache = { at: Date.now(), data };
  res.set('Cache-Control', 'public, max-age=60');
  res.json(data);
});

// Reach of every service over the last 24 hours, one figure per hour, from the
// runs visitors made. It describes their networks as much as the services.
let statusCache = { at: 0, data: null };
const HOUR = 3_600_000;

export function reachStatus(now = Date.now()) {
  const from = now - 24 * HOUR;
  const byTargetId = new Map();
  for (const row of reachByHour(from)) {
    if (row.slot < 0 || row.slot > 23) continue;
    if (!byTargetId.has(row.target)) byTargetId.set(row.target, new Array(24).fill(null));
    byTargetId.get(row.target)[row.slot] = { samples: row.samples, reached: row.reached, latency: row.latency };
  }
  return activeTargets().map(({ id, name, hint }) => {
    const hours = byTargetId.get(id) || new Array(24).fill(null);
    const seen = hours.filter(Boolean);
    const samples = seen.reduce((n, h) => n + h.samples, 0);
    const reached = seen.reduce((n, h) => n + h.reached, 0);
    return {
      id, name, hint, hours, samples,
      reach: samples ? Math.round((1000 * reached) / samples) / 10 : null,
      latency: reached
        ? Math.round((10 * seen.reduce((n, h) => n + (h.latency || 0) * h.reached, 0)) / reached) / 10
        : null,
    };
  });
}

router.get('/status', (req, res) => {
  const open = Boolean(setting('features.publicStats'));
  if (open && Date.now() - statusCache.at > TTL) {
    statusCache = { at: Date.now(), data: { from: Date.now() - 24 * HOUR, targets: reachStatus() } };
  }
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    uptime: Math.round(process.uptime()),
    generatedAt: Date.now(),
    public: open,
    ...(open ? statusCache.data : { targets: [] }),
  });
});

export default router;
