import { calibrateCell } from './cell.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predict, candidate, matches, score, shiftedF1 } from './model.mjs';
import { partition, interval } from './experiment.mjs';
import { development, published } from './data.mjs';

const constant = x => Array(10000).fill(x);
const neuron = { C: 100, G: 10, theta: 10, reset: 0, hold: 20 };

test('right-edge crossing, 20 full reset ticks and fresh state', () => {
  // tau 10 ms, crossing at 10 ln 2 ms. First tick at or after this is tick 70.
  const run = predict(neuron, constant(200));
  assert.deepEqual(run.events.slice(0, 3), [7, 16, 25]);
  assert.equal(run.voltage[7], 0);
  assert.equal(run.voltage[8], 0);
  assert.equal(run.voltage.length, 1000);
  assert.deepEqual(predict(neuron, constant(200)), run);
  assert.equal(predict(neuron, constant(100)).events.length, 0);
  assert.equal(predict(published, constant(210)).events.length, 0);
  assert.deepEqual(predict(published, constant(230)).events, [137.7, 284.7, 431.7, 578.7, 725.7, 872.7]);
});

test('adaptation acts only after first crossing and decays during reset', () => {
  const model = { ...neuron, increment: 5, decay: 10 };
  const run = predict(model, constant(200));
  let tick = 1;
  while (20 * (1 - Math.exp(-tick / 100)) < 10 + 5 * Math.exp(-(tick + 20) / 100)) tick++;
  assert.deepEqual(run.events.slice(0, 2), [7, (90 + tick) / 10]);
  assert.ok(run.events.length < predict(neuron, constant(200)).events.length);
  for (let i = 1; i <= 512; i++) {
    const plain = candidate(i, false), adaptive = candidate(i, true);
    assert.deepEqual(plain, { ...adaptive, increment: 0, decay: 100 });
  }
});

test('inclusive one-to-one timing and active denominators', () => {
  assert.equal(matches([10, 12], [15]), 1);
  assert.equal(matches([10, 20], [5, 25]), 2);
  assert.equal(matches([10], [15.005]), 0);
  const silent = { events: [], voltage: Array(1000).fill(0) };
  assert.equal(score(silent, silent).joint, 0);
  assert.equal(score({ ...silent, events: [20] }, silent).joint, 2.1);
  assert.equal(shiftedF1([], []), null);
  assert.equal(shiftedF1([20], []), 0);
  assert.equal(shiftedF1([5], [995]), 1 / 99);
  assert.equal(interval([0.5]).low, 0.5);
  // A 50:50 binary sample of two has 25% mass at each endpoint.
  assert.deepEqual(interval([0, 1]), { n: 2, mean: 0.5, low: 0, high: 1 });
});

test('manifest is complete, selection depends only on commands and rejects test splits', () => {
  const data = development();
  const blind = data.map(t => ({ ...t,
    get voltage() { throw Error('read voltage'); }, get events() { throw Error('read events'); },
  }));
  const { pairs, targets } = partition(blind);
  assert.equal(targets.flat().length, 21);
  for (const [i, [negative, high]] of pairs.entries()) {
    assert.ok(negative.amplitude < 0);
    for (const t of targets[i]) {
      assert.equal(t.donor, high.donor);
      assert.ok(t.amplitude > 0 && t.amplitude < high.amplitude);
      assert.ok(![negative.sweep, high.sweep].includes(t.sweep));
    }
  }
  data[0].split = 'test';
  assert.throws(() => partition(data), /Development/);
  assert.throws(() => predict(neuron, constant(NaN)), RangeError);
  assert.throws(() => predict(neuron, []), RangeError);
  assert.throws(() => predict({ ...neuron, hold: -1 }, constant(0)), RangeError);
});

test('standalone cell API returns all three fits and accepts only a distinct drive', () => {
  const { pairs, targets } = partition(development());
  const interpolate = calibrateCell(...pairs[0]);
  const result = interpolate(targets[0][0].current);
  assert.deepEqual(Object.keys(result).sort(), ['cellAdaptive', 'cellLIF', 'cellOld']);
  assert.deepEqual(result.cellAdaptive.model, candidate(454, true));
  assert.throws(() => interpolate(pairs[0][1].current), /intermediate/);
  assert.throws(() => interpolate(targets[0][0]), /Square/);
  assert.throws(() => calibrateCell(pairs[0][0], { ...pairs[0][1], events: [4, 3] }), /ordered/);
});
