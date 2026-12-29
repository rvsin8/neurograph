// Historical diagnostic only. The development experiment never imports this file.
import assert from 'node:assert/strict';
import { frozen, published } from './data.mjs';
import { predict, matches } from './model.mjs';

const byCurrent = {};
const threshold = published.G * published.theta;
const first = [];
const rows = [];
for (const mouse of frozen('research/pilot/results/trace-index.json')) {
  const trials = frozen('public/pilot/' + mouse.donor + '.json.gz');
  for (const t of trials.filter(t => t.family === 'Long Square')) {
    const p = predict(published, t.drive);
    const { events: a } = t.recorded;
    const b = p.events;
    assert.deepEqual(b, t.predictions.lif.events);
    assert.ok(p.voltage.every((v, i) => Math.abs(v - t.predictions.lif.voltage[i]) < 1e-9));
    if (Math.max(...t.drive) <= threshold) assert.equal(b.length, 0);
    const matched = matches(a, b);
    const stats = byCurrent[t.amplitude] ??= { sweeps: 0, active: 0, recorded: 0, emitted: 0, matched: 0 };
    stats.sweeps++;
    stats.active += Number(a.length > 0);
    stats.recorded += a.length;
    stats.emitted += b.length;
    stats.matched += matched;
    if (a.length && b.length) first.push([a[0], b[0]]);
    rows.push({ donor: t.donor, sweep: t.sweep, pA: t.amplitude, recorded: a.length,
      emitted: b.length, matched, firstObserved: a[0] ?? null, firstPrediction: b[0] ?? null });
  }
}
const total = key => rows.reduce((x, t) => x + t[key], 0);
const recorded = total('recorded'), emitted = total('emitted'), matched = total('matched');
assert.deepEqual([rows.length, recorded, emitted, matched], [63, 919, 54, 15]);
assert.equal(rows.filter(t => t.recorded && !t.emitted).length, 25);
assert.equal(rows.filter(t => t.pA < threshold).reduce((s, t) => s + t.recorded, 0), 654);
console.log(JSON.stringify({
  threshold_pA: threshold, tau_ms: published.C / published.G, byCurrent,
  recorded, emitted, matched, precision: matched / emitted, recall: matched / recorded,
  microF1: 2 * matched / (emitted + recorded), first, rows,
}, null, 2));
