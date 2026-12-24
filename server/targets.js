// The services the latency test measures. The list in config/site.config.js is
// the default; an administrator can switch services off, reorder them or add
// their own, and that version is kept in the settings table.
import site, { safeOrigin } from '../config/site.config.js';
import { readSettings, writeSetting, clearSetting } from './db.js';

const KEY = 'ping.targets';
const MAX = 24;
const builtIn = new Map(site.pingTargets.map((t) => [t.id, t]));

let cache = null;

function load() {
  const stored = readSettings()[KEY];
  if (!Array.isArray(stored)) return site.pingTargets.map((t) => ({ ...t, enabled: true, custom: false }));

  const list = stored
    // A built-in service keeps the address from the config file, so a later
    // correction there reaches sites that only changed the order.
    .map((t) => (builtIn.has(t.id) ? { ...t, ...builtIn.get(t.id), enabled: t.enabled !== false, custom: false } : { ...t, custom: true }))
    .filter((t) => t.url);
  for (const t of site.pingTargets) {
    if (!list.some((x) => x.id === t.id)) list.push({ ...t, enabled: false, custom: false });
  }
  return list;
}

export const allTargets = () => (cache ||= load());
export const refreshTargets = () => (cache = null);
export const activeTargets = () =>
  allTargets().filter((t) => t.enabled).map(({ id, name, hint, url }) => ({ id, name, hint, url }));
export const targetsCustomised = () => Array.isArray(readSettings()[KEY]);

/** Ids a run may contain. Switched-off services still count: a page opened a
 *  minute before the change is allowed to finish. */
export const knownTargetIds = () => new Set(allTargets().map((t) => t.id));

export function targetNames() {
  return Object.fromEntries(allTargets().map((t) => [t.id, t.name]));
}

export function targetOrigins() {
  return [...new Set(activeTargets().map((t) => safeOrigin(t.url)).filter(Boolean))];
}

function checkUrl(raw, name) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw new Error(`${name}: that address is not a valid URL.`);
  }
  if (url.protocol !== 'https:') throw new Error(`${name}: the address must start with https://`);
  if (url.username || url.password) throw new Error(`${name}: the address must not contain a password.`);
  // The origin ends up inside the Content-Security-Policy header.
  if (!/^[a-z0-9.-]+$/i.test(url.hostname) || !url.hostname.includes('.')) {
    throw new Error(`${name}: use a normal public hostname.`);
  }
  if (url.href.length > 300) throw new Error(`${name}: that address is too long.`);
  return url.href;
}

/** Check a list sent by the admin panel. Throws with a message people can act on. */
export function validateTargets(input) {
  if (!Array.isArray(input)) throw new Error('Expected a list of services.');
  if (input.length > MAX) throw new Error(`At most ${MAX} services.`);
  const seen = new Set();
  const list = input.map((raw) => {
    const id = String(raw?.id || '').trim().toLowerCase();
    const known = builtIn.get(id);
    const name = (known?.name || String(raw?.name || '').trim()).slice(0, 30);
    if (!name) throw new Error('Every service needs a name.');
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(id)) throw new Error(`${name}: the short id may only use a-z, 0-9 and dashes.`);
    if (seen.has(id)) throw new Error(`${name}: "${id}" is in the list twice.`);
    seen.add(id);
    return known
      ? { id, enabled: Boolean(raw.enabled) }
      : { id, name, hint: String(raw?.hint || '').trim().slice(0, 30), url: checkUrl(raw?.url, name), enabled: Boolean(raw?.enabled) };
  });
  if (list.filter((t) => t.enabled).length < 3) throw new Error('Keep at least three services switched on.');
  return list;
}

export function saveTargets(input, by) {
  const before = allTargets();
  writeSetting(KEY, validateTargets(input), by);
  refreshTargets();
  return { before, after: allTargets() };
}

export function resetTargets() {
  clearSetting(KEY);
  refreshTargets();
  return allTargets();
}
