// The latency-run summary shown under the latency test: jitter, failed
// requests, the grade and the use-case ratings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jitterOf } from '../public/js/globalping.js';
import { runJitter, runLoss, grade, useCases } from '../public/js/quality.js';

test('jitter is the mean absolute difference between consecutive samples', () => {
  assert.equal(jitterOf([10, 20, 15]), 7.5);
  assert.equal(jitterOf([30, 30, 30]), 0);
  assert.equal(jitterOf([42]), null);
  assert.equal(jitterOf([]), null);
});

test('run jitter is the median over services that answered', () => {
  const results = [
    { ok: true, jitter: 2 },
    { ok: true, jitter: 50 },
    { ok: true, jitter: 4 },
    { ok: false, jitter: 999 },
  ];
  assert.equal(runJitter(results), 4);
  assert.equal(runJitter([{ ok: false, jitter: null }]), null);
});

test('a service that never answers does not count as failed requests', () => {
  // One blocked service (4 of 4 lost) and one lost request on an answering one.
  const results = [
    { ok: true, sent: 4, lost: 0 },
    { ok: true, sent: 4, lost: 1 },
    { ok: false, sent: 4, lost: 4 },
  ];
  assert.equal(runLoss(results), 12.5);
  assert.equal(runLoss([{ ok: false, sent: 4, lost: 4 }]), null);
});

test('grade rewards low, steady latency and punishes high, unstable latency', () => {
  assert.equal(grade({ median: 20, jitter: 2, loss: 0 }).letter, 'A+');
  assert.equal(grade({ median: 20, jitter: 2, loss: 0 }).tone, 'ok');
  assert.equal(grade({ median: 450, jitter: 80, loss: 30 }).letter, 'F');
  assert.equal(grade({ median: 450, jitter: 80, loss: 30 }).tone, 'bad');
  const mid = grade({ median: 150, jitter: 20, loss: 2 });
  assert.ok(['B', 'C'].includes(mid.letter), mid.letter);
  assert.equal(grade({ median: null, jitter: 1, loss: 0 }), null);
  // Missing jitter (too few samples) is left out rather than counted as zero.
  assert.equal(grade({ median: 20, jitter: null, loss: null }).letter, 'A+');
});

test('use cases get stricter from browsing to competitive gaming', () => {
  const byId = (q) => Object.fromEntries(useCases(q).map((u) => [u.id, u.rating]));

  const fast = byId({ median: 30, jitter: 4, loss: 0 });
  assert.ok(Object.values(fast).every((r) => r === 'good'));

  const ok = byId({ median: 120, jitter: 20, loss: 0 });
  assert.equal(ok.browsing, 'good');
  assert.equal(ok.calls, 'good');
  assert.equal(ok.gaming, 'fair');
  assert.equal(ok.competitive, 'poor');

  assert.deepEqual(useCases({ median: null }), []);
});
