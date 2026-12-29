import { candidate, predict, score, shiftedF1 } from './model.mjs';

const sum = xs => xs.reduce((total, x) => total + x, 0);
const mean = xs => xs.length ? sum(xs) / xs.length : null;
const average = (xs, key) => mean(xs.map(x => x[key]).filter(x => x !== null));

export function partition(trials) {
  const groups = new Map();
  for (const trial of trials) {
    if (!['train', 'validation'].includes(trial.split) || trial.family !== 'Long Square') {
      throw new Error('Development Long Square only');
    }
    if (!groups.has(trial.donor)) groups.set(trial.donor, []);
    groups.get(trial.donor).push(trial);
  }
  const pairs = [], targets = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.amplitude - b.amplitude);
    if (rows.length < 3 || !(rows[0].amplitude < 0 && rows[1].amplitude > 0)
        || new Set(rows.map(x => x.amplitude)).size !== rows.length) {
      throw new Error('Calibration anchors missing or ambiguous');
    }
    pairs.push([rows[0], rows.at(-1)]);
    targets.push(rows.slice(1, -1));
  }
  if (pairs.length !== 12 || trials.length !== 45) throw new Error('Incomplete development set');
  return { pairs, targets };
}

// No forecast response is available to search. Reuse simulations across losses
// and donor folds. Every pooled fit excludes its own mouse's calibration pair.
export function fit(pairs) {
  const winners = pairs.map(() => ({}));
  for (const adaptive of [false, true]) {
    for (let index = 1; index <= 512; index++) {
      const model = candidate(index, adaptive);
      const scores = pairs.map(pair => pair.map(t => score(t, predict(model, t.current))));
      for (const objective of adaptive ? ['joint'] : ['old', 'joint']) {
        const loss = scores.map(pair => average(pair, objective));
        for (let i = 0; i < pairs.length; i++) {
          const other = mean(loss.filter((_, j) => j !== i));
          for (const [scope, value] of [['pool', other], ['cell', loss[i]]]) {
            if (value === null) continue;
            const key = scope + (adaptive ? 'Adaptive' : objective === 'joint' ? 'LIF' : 'Old');
            if (!winners[i][key] || value < winners[i][key].value) {
              winners[i][key] = { index, value };
            }
          }
        }
      }
    }
  }
  return winners.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.index])));
}

export function forecast(indices, published, current) {
  const models = { published };
  for (const [arm, index] of Object.entries(indices)) models[arm] = candidate(index, arm.endsWith('Adaptive'));
  return Object.fromEntries(Object.entries(models).map(([arm, model]) => [arm, predict(model, current)]));
}

export function measure(t, prediction) {
  const { hit, count, first, f1, rmse } = score(t, prediction);
  const actual = t.events.length, events = prediction.events;
  const shifted = shiftedF1(t.events, events);
  return {
    events, hit, count, rmse, f1: actual ? f1 : null, shifted,
    excess: actual ? f1 - shifted : null,
    first5: actual ? Number(first !== null && first <= 5 + 1e-10) : null,
  };
}

function statistics(rows, arm) {
  const scores = rows.map(t => t.arms[arm]);
  const timed = ['f1', 'shifted', 'excess', 'first5', 'count', 'rmse'];
  return Object.fromEntries(timed.map(k => [k, average(scores, k)]));
}

// Keep each mouse intact, including null timing denominators. Reset the
// generator for each contrast so the same donor set gets the same draws.
export function interval(xs) {
  if (!xs.length) return { n: 0, mean: null, low: null, high: null };
  let state = 2417;
  const draws = [];
  for (let b = 0; b < 10000; b++) {
    let total = 0;
    for (let i = 0; i < xs.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      total += xs[Math.floor((state / 4294967296) * xs.length)];
    }
    draws.push(total / xs.length);
  }
  draws.sort((a, b) => a - b);
  return { n: xs.length, mean: mean(xs), low: draws[249], high: draws[9749] };
}

export function summarize(rows) {
  const names = Object.keys(rows[0].arms);
  const donors = [...new Set(rows.map(t => t.donor))].map(donor => {
    const cell = rows.filter(t => t.donor === donor);
    return { donor, arms: Object.fromEntries(names.map(k => [k, statistics(cell, k)])) };
  });
  const summary = {};
  for (const k of names) {
    const stats = donors.map(d => d.arms[k]);
    const scores = rows.map(t => t.arms[k]);
    summary[k] = {
      ...Object.fromEntries(Object.keys(stats[0]).map(m => [m, average(stats, m)])),
      emitted: sum(scores.map(s => s.events.length)),
      matched: sum(scores.map(s => s.hit)),
      missedActive: rows.filter(t => t.recorded && !t.arms[k].events.length).length,
      falseActive: rows.filter(t => !t.recorded && t.arms[k].events.length).length,
    };
  }
  const contrasts = {};
  for (const [a, b] of [
    ['cellAdaptive', 'poolAdaptive'], ['cellAdaptive', 'cellLIF'],
    ['cellAdaptive', 'cellOld'], ['cellLIF', 'poolLIF'], ['cellLIF', 'cellOld'],
    ['poolLIF', 'poolOld'], ['cellOld', 'poolOld'], ['poolAdaptive', 'poolLIF'],
  ]) {
    const pair = contrasts[a + '-' + b] = {};
    for (const m of ['f1', 'count', 'rmse', 'excess', 'first5']) {
      const available = donors.filter(d => d.arms[a][m] !== null && d.arms[b][m] !== null);
      pair[m] = interval(available.map(d => d.arms[a][m] - d.arms[b][m]));
    }
  }
  const timing = donors.filter(d => d.arms.cellAdaptive.f1 !== null);
  const shifts = Object.fromEntries(names.map(k => [k, interval(timing.map(d => d.arms[k].excess))]));
  const passes = x => x.n >= 6 && x.mean > 0.05 && x.low > 0;
  const gates = {
    coverage: timing.length >= 6,
    vsPool: passes(contrasts['cellAdaptive-poolAdaptive'].f1),
    vsLIF: passes(contrasts['cellAdaptive-cellLIF'].f1),
    vsShift: passes(shifts.cellAdaptive),
    count: summary.cellAdaptive.count <= 5,
    voltage: summary.cellAdaptive.rmse <= summary.cellOld.rmse + 1,
  };
  return {
    activeMice: timing.length, activeSweeps: rows.filter(t => t.recorded).length,
    recorded: sum(rows.map(t => t.recorded)), summary, shifts, contrasts, gates,
    advance: Object.values(gates).every(Boolean), donors,
  };
}

export function run(trials, published) {
  const { pairs, targets } = partition(trials);
  const choices = fit(pairs);
  const calibrations = pairs.map((pair, i) => ({
    donor: pair[0].donor, sweeps: pair.map(t => t.sweep), indices: choices[i],
  }));
  const rows = targets.flatMap((cell, i) => cell.map(t => {
    const predictions = forecast(choices[i], published, t.current);
    return {
      donor: t.donor, sweep: t.sweep, pA: t.amplitude, recorded: t.events.length,
      arms: Object.fromEntries(Object.entries(predictions).map(([k, p]) => [k, measure(t, p)])),
    };
  }));
  return { ...summarize(rows), calibrations, rows };
}
