import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSamples } from '../server/util/samples.js';

const targets = new Set(['google', 'cloudflare', 'github']);

test('keeps each target once, first entry wins', () => {
  const { samples } = sanitizeSamples(
    [
      { target: 'google', ok: true, latency: 40 },
      { target: 'google', ok: true, latency: 1 },
      { target: 'google', ok: true, latency: 1 },
      { target: 'github', ok: true, latency: 55 },
    ],
    targets
  );
  assert.deepEqual(samples.map((s) => s.target), ['google', 'github']);
  assert.equal(samples[0].latency, 40);
});

test('drops unknown targets and junk entries', () => {
  const { samples } = sanitizeSamples(
    [null, 'x', { target: 'evil', ok: true, latency: 5 }, { target: 'cloudflare', ok: false }],
    targets
  );
  assert.deepEqual(samples, [{ target: 'cloudflare', latency: null, ok: false }]);
});

test('a reachable sample with an invalid latency is not counted as reachable', () => {
  const { samples } = sanitizeSamples([{ target: 'google', ok: true, latency: 'fast' }], targets);
  assert.deepEqual(samples, [{ target: 'google', latency: null, ok: false }]);
});

test('flags a latency below the floor as implausible', () => {
  const fast = sanitizeSamples([{ target: 'google', ok: true, latency: 0 }], targets, 3);
  assert.equal(fast.implausible, true);

  const real = sanitizeSamples([{ target: 'google', ok: true, latency: 12 }], targets, 3);
  assert.equal(real.implausible, false);
});

test('non-array input gives no samples', () => {
  assert.deepEqual(sanitizeSamples(undefined, targets), { samples: [], implausible: false });
});
