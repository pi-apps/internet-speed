import site from '../config/site.config.js';
import { db, readSettings, writeSetting, clearSetting } from './db.js';

export const SCHEMA = [
  { key: 'rewards.enabled', group: 'Reward', label: 'Daily reward enabled', type: 'bool',
    help: 'Requires PI_API_KEY and PI_WALLET_PRIVATE_SEED to be set on the server.' },
  { key: 'rewards.mode', group: 'Reward', label: 'Payout mode', type: 'enum',
    options: ['winner-claims', 'admin-pays'],
    optionLabels: { 'winner-claims': 'The winner claims it', 'admin-pays': 'I send it' },
    help: 'If you send it, the winner sees no button and you pay each day from the Rewards page.' },
  { key: 'rewards.amount', group: 'Reward', label: 'Amount per day (π)', type: 'number', min: 0.0001, max: 1000, step: 0.0001 },
  { key: 'rewards.memo', group: 'Reward', label: 'Payment memo', type: 'text', max: 60 },
  { key: 'rewards.minReachable', group: 'Qualifying', label: 'Services that must answer', type: 'number', min: 1, max: 20, step: 1,
    help: 'A run below this never ranks. Higher makes a fabricated run more work.' },
  { key: 'rewards.minLatencyMs', group: 'Qualifying', label: 'Fastest believable reply (ms)', type: 'number', min: 0, max: 200, step: 1,
    help: 'A run with any target answering faster than this is stored but never ranks. Real round trips to these services are rarely under 3 ms.' },
  { key: 'rewards.minRunSeconds', group: 'Qualifying', label: 'Minimum run duration (s)', type: 'number', min: 1, max: 600, step: 1 },
  { key: 'rewards.maxRunSeconds', group: 'Qualifying', label: 'Maximum run duration (s)', type: 'number', min: 30, max: 7200, step: 10 },
  { key: 'rewards.dayOffsetMinutes', group: 'Schedule', label: 'Day boundary offset from UTC (min)', type: 'number', min: -720, max: 840, step: 15,
    help: '210 is UTC+3:30. The leaderboard day starts and ends at this offset.' },
  { key: 'rewards.claimWindowDays', group: 'Schedule', label: 'Claim window (days)', type: 'number', min: 1, max: 90, step: 1 },
  { key: 'rewards.leaderboardSize', group: 'Schedule', label: 'Leaderboard rows', type: 'number', min: 3, max: 50, step: 1 },

  { key: 'donations.enabled', group: 'Donations', label: 'Donations enabled', type: 'bool' },
  { key: 'donations.min', group: 'Donations', label: 'Minimum donation (π)', type: 'number', min: 0.0001, max: 1000, step: 0.0001 },
  { key: 'donations.max', group: 'Donations', label: 'Maximum donation (π)', type: 'number', min: 0.01, max: 100000, step: 0.01 },
  { key: 'donations.memoMaxLength', group: 'Donations', label: 'Message length limit', type: 'number', min: 10, max: 200, step: 1 },
  { key: 'donations.mainnetUrl', group: 'Donations', label: 'Mainnet site URL', type: 'text', max: 200 },
  { key: 'donations.mainnetLabel', group: 'Donations', label: 'Mainnet button label', type: 'text', max: 60 },

  { key: 'ads.enabled', group: 'Ads', label: 'Show ads', type: 'bool',
    help: 'Needs the app to be approved for the Pi Developer Ad Network, and PI_API_KEY set so rewarded views can be verified.' },
  { key: 'ads.beforeSignIn', group: 'Ads', label: 'Ad before sign-in', type: 'bool' },
  { key: 'ads.beforeLatency', group: 'Ads', label: 'Ad before the latency test', type: 'bool' },
  { key: 'ads.cooldownSeconds', group: 'Ads', label: 'Seconds between ads at the same gate', type: 'number', min: 0, max: 86400, step: 30 },
  { key: 'ads.blockOnFailure', group: 'Ads', label: 'Block the action if no ad is available', type: 'bool',
    help: 'Off by default. A visitor should not lose the feature because an advert failed to load.' },

  { key: 'ping.samples', group: 'Latency test', label: 'Requests per service', type: 'number', min: 3, max: 10, step: 1,
    help: 'The first one opens the connection and is thrown away. More requests give a steadier jitter figure and a longer test.' },
  { key: 'ping.timeoutMs', group: 'Latency test', label: 'Give up after (ms)', type: 'number', min: 1000, max: 15000, step: 500 },
  { key: 'features.saveResults', group: 'Latency test', label: 'Store latency runs', type: 'bool',
    help: 'Off means no history on the server, no statistics and no leaderboard.' },
  { key: 'features.publicStats', group: 'Latency test', label: 'Public statistics', type: 'bool',
    help: 'Off hides the numbers on the Statistics and Service status pages.' },

  { key: 'notice.enabled', group: 'Notice', label: 'Show the notice', type: 'bool',
    help: 'A bar above the header on every page. Each visitor can dismiss it once.' },
  { key: 'notice.tone', group: 'Notice', label: 'Kind', type: 'enum', options: ['info', 'warning'],
    optionLabels: { info: 'News or information', warning: 'Warning' } },
  { key: 'notice.text', group: 'Notice', label: 'Message', type: 'text', max: 160 },
  { key: 'notice.url', group: 'Notice', label: 'Link', type: 'text', max: 300, format: 'link',
    help: 'Optional. A page on this site such as /news, or an https:// address.' },
  { key: 'notice.urlLabel', group: 'Notice', label: 'Link text', type: 'text', max: 40 },

  { key: 'promo.enabled', group: 'Our other project', label: 'Show it on the site', type: 'bool',
    help: 'A section on the home page and a link in the footer of every page.' },
  { key: 'promo.name', group: 'Our other project', label: 'Name', type: 'text', max: 40 },
  { key: 'promo.url', group: 'Our other project', label: 'Address', type: 'text', max: 300, format: 'https' },
  { key: 'promo.title', group: 'Our other project', label: 'Headline', type: 'text', max: 80 },
  { key: 'promo.text', group: 'Our other project', label: 'Description', type: 'text', max: 220 },
  { key: 'promo.button', group: 'Our other project', label: 'Button text', type: 'text', max: 30 },
  { key: 'promo.esimName', group: 'Our other project', label: 'eSIM: name', type: 'text', max: 40,
    help: 'Leave the name empty to hide this product.' },
  { key: 'promo.esimText', group: 'Our other project', label: 'eSIM: description', type: 'text', max: 140 },
  { key: 'promo.esimUrl', group: 'Our other project', label: 'eSIM: address', type: 'text', max: 300, format: 'https',
    help: 'Empty means the main address above.' },
  { key: 'promo.vpnName', group: 'Our other project', label: 'VPN: name', type: 'text', max: 40 },
  { key: 'promo.vpnText', group: 'Our other project', label: 'VPN: description', type: 'text', max: 140 },
  { key: 'promo.vpnUrl', group: 'Our other project', label: 'VPN: address', type: 'text', max: 300, format: 'https',
    help: 'Empty means the main address above.' },
  { key: 'promo.giftName', group: 'Our other project', label: 'Gift cards: name', type: 'text', max: 40 },
  { key: 'promo.giftText', group: 'Our other project', label: 'Gift cards: description', type: 'text', max: 140 },
  { key: 'promo.giftUrl', group: 'Our other project', label: 'Gift cards: address', type: 'text', max: 300, format: 'https',
    help: 'Empty means the main address above.' },

  { key: 'appearance.defaultTheme', group: 'Appearance', label: 'Theme for new visitors', type: 'enum',
    options: ['system', 'daylight', 'neon', 'synthwave', 'toxic'],
    optionLabels: { system: 'Follow their device', daylight: 'Day chart', neon: 'Night chart', synthwave: 'Dusk', toxic: 'Terrain' },
    help: 'Anyone who picks a theme from the menu keeps their own choice.' },
  { key: 'appearance.motion', group: 'Appearance', label: 'Animations', type: 'bool',
    help: 'People who ask their device for reduced motion never see them, whatever this says.' },

  { key: 'brand.tagline', group: 'Brand', label: 'Tagline', type: 'text', max: 120, help: 'Shown in the footer.' },
  { key: 'brand.email', group: 'Brand', label: 'Contact email', type: 'text', max: 120, format: 'email' },
  { key: 'brand.telegram', group: 'Brand', label: 'Telegram link', type: 'text', max: 200, format: 'https' },
];

const KEYS = new Set(SCHEMA.map((f) => f.key));

// What each group is for, in the order the admin panel shows them.
export const GROUPS = [
  { name: 'Reward', about: 'What the daily winner gets and who presses the button.' },
  { name: 'Qualifying', about: 'Which latency runs may rank on the leaderboard.' },
  { name: 'Schedule', about: 'When a leaderboard day starts and how long a win can be claimed.' },
  { name: 'Donations', about: 'Payments from visitors to the app wallet.' },
  { name: 'Ads', about: 'Pi ads shown before an action.' },
  { name: 'Latency test', about: 'How the test measures and what is kept.' },
  { name: 'Notice', about: 'A message to everyone, for example about maintenance.' },
  { name: 'Our other project', about: 'Sends visitors of this site to another one of yours.' },
  { name: 'Appearance', about: 'How the site looks to someone who has not chosen for themselves.' },
  { name: 'Brand', about: 'Contact details used across the site.' },
];

let overrides = {};

export function refreshSettings() {
  const stored = readSettings();
  overrides = Object.fromEntries(Object.entries(stored).filter(([k]) => KEYS.has(k)));
  return overrides;
}

function defaultFor(key) {
  const [group, name] = key.split('.');
  if (key === 'rewards.mode') return 'winner-claims';
  return site[group]?.[name];
}

export function get(key) {
  return key in overrides ? overrides[key] : defaultFor(key);
}

export function all() {
  return Object.fromEntries(SCHEMA.map((f) => [f.key, get(f.key)]));
}

export function fields() {
  return SCHEMA.map((f) => ({
    ...f,
    value: get(f.key),
    isDefault: !(f.key in overrides),
    default: defaultFor(f.key),
  }));
}

export function coerce(field, raw) {
  if (field.type === 'bool') return Boolean(raw);
  if (field.type === 'number') {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error(`${field.label} must be a number.`);
    if (field.min !== undefined && n < field.min) throw new Error(`${field.label} must be at least ${field.min}.`);
    if (field.max !== undefined && n > field.max) throw new Error(`${field.label} must be at most ${field.max}.`);
    return n;
  }
  if (field.type === 'enum') {
    if (!field.options.includes(raw)) throw new Error(`${field.label} has an unexpected value.`);
    return raw;
  }
  const text = String(raw ?? '').trim();
  if (text && field.format) checkFormat(field, text);
  if (field.max && text.length > field.max) throw new Error(`${field.label} is too long.`);
  return text;
}

const FORMATS = {
  email: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'must be an email address'],
  https: [/^https:\/\/[^\s"'<>]+$/, 'must start with https://'],
  link: [/^(https:\/\/|\/(?!\/))[^\s"'<>]*$/, 'must be a path such as /news or an https:// address'],
};

function checkFormat(field, text) {
  const [pattern, message] = FORMATS[field.format] || [];
  if (pattern && !pattern.test(text)) throw new Error(`${field.label} ${message}.`);
}

/** Apply a set of changes. Everything is checked first, so a mistake in one
 *  field never leaves the others half saved. */
export function update(patch, by) {
  const next = {};
  for (const [key, raw] of Object.entries(patch || {})) {
    const field = SCHEMA.find((f) => f.key === key);
    if (field) next[key] = coerce(field, raw);
  }
  checkTogether((key) => (key in next ? next[key] : get(key)), next);

  const changed = Object.entries(next).filter(([key, value]) => value !== get(key));
  const before = Object.fromEntries(changed.map(([key]) => [key, get(key)]));
  db.transaction(() => changed.forEach(([key, value]) => writeSetting(key, value, by)))();
  refreshSettings();
  return { applied: Object.fromEntries(changed), before };
}

// Pairs that make no sense against each other.
function checkTogether(value, touched) {
  const pair = (low, high, message) => {
    if ((low in touched || high in touched) && value(low) > value(high)) throw new Error(message);
  };
  pair('rewards.minRunSeconds', 'rewards.maxRunSeconds', 'The minimum run duration is longer than the maximum.');
  pair('donations.min', 'donations.max', 'The minimum donation is larger than the maximum.');
  if (touched['notice.enabled'] && !value('notice.text')) throw new Error('Write the notice before switching it on.');
  if (Object.keys(touched).some((k) => k.startsWith('promo.')) && value('promo.enabled')) {
    for (const key of ['promo.name', 'promo.url', 'promo.title', 'promo.button']) {
      if (!value(key)) throw new Error('Your other project needs a name, an address, a headline and a button text while it is shown.');
    }
  }
}

export function reset(key) {
  if (!KEYS.has(key)) return false;
  clearSetting(key);
  refreshSettings();
  return true;
}

refreshSettings();
