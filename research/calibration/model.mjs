// Command-only forecast. Units are pA, pF, nS, mV relative to rest and ms.
// Each event is timed at the right edge. The reset sample enters voltage RMSE.
export function predict(model, current) {
  const { C, G, theta, reset, hold, increment = 0, decay = 100 } = model;
  if (![C, G, theta, reset, hold, increment, decay].every(Number.isFinite)
      || C <= 0 || G <= 0 || theta <= 0 || reset >= theta || increment < 0
      || decay <= 0 || !Number.isInteger(hold) || hold < 0 || current.length !== 10000) {
    throw new RangeError('Invalid neuron or command duration');
  }
  const fraction = -Math.expm1(-0.1 * G / C);
  const retain = Math.exp(-0.1 / decay);
  const events = [], voltage = [];
  let v = 0, boost = 0, remaining = 0, sum = 0;
  for (let i = 0; i < 10000; i++) {
    const drive = current[i];
    if (!Number.isFinite(drive) || Math.abs(drive) > 2000) throw new RangeError('Bad drive');
    boost *= retain;
    if (remaining > 0) {
      remaining--;
    } else {
      v += fraction * (drive / G - v);
      if (v >= theta + boost) {
        events.push((i + 1) / 10);
        boost += increment;
        remaining = hold;
        v = reset;
      }
    }
    if (!Number.isFinite(v + boost) || events.length > 500) throw new RangeError('Unstable neuron');
    sum += v;
    if (i % 10 === 9) {
      voltage.push(sum / 10);
      sum = 0;
    }
  }
  return { events, voltage };
}

export function candidate(index, adaptive) {
  if (!Number.isInteger(index) || index < 1 || index > 512) throw new RangeError('Design index');
  function coordinate(base) {
    let n = index, x = 0, unit = 1;
    while (n > 0) {
      unit /= base;
      x += unit * (n % base);
      n = Math.floor(n / base);
    }
    return x;
  }
  const log = (a, b, base) => a * (b / a) ** coordinate(base);
  return {
    C: log(40, 300, 2), G: log(2, 24, 3), theta: 4 + 28 * coordinate(5),
    reset: -8 + 10 * coordinate(7), hold: Math.round(10 + 30 * coordinate(11)),
    increment: adaptive ? log(0.5, 12, 13) : 0,
    decay: adaptive ? log(20, 250, 17) : 100,
  };
}

// For sorted trains with symmetric tolerance, the earliest feasible pairing
// leaves the largest possible remaining suffixes. One event can match once.
export function matches(actual, predicted) {
  let i = 0, j = 0, count = 0;
  while (i < actual.length && j < predicted.length) {
    const delta = predicted[j] - actual[i];
    if (delta < -5 - 1e-10) j++;
    else if (delta > 5 + 1e-10) i++;
    else {
      count++;
      i++;
      j++;
    }
  }
  return count;
}

export function score(recorded, predicted) {
  const a = recorded.events, b = predicted.events;
  const hit = matches(a, b), count = Math.abs(a.length - b.length);
  const f1 = a.length + b.length ? 2 * hit / (a.length + b.length) : 1;
  const first = a.length && b.length ? Math.abs(a[0] - b[0]) : null;
  const latency = first === null ? Number(Boolean(a.length + b.length)) : Math.min(first / 50, 1);
  let squares = 0;
  for (let i = 0; i < 1000; i++) squares += (recorded.voltage[i] - predicted.voltage[i]) ** 2;
  const rmse = Math.sqrt(squares / 1000);
  if (!Number.isFinite(rmse)) throw new RangeError('Invalid trace');
  return {
    hit, count, f1, first, rmse, old: rmse + 0.1 * count,
    joint: rmse / 10 + count / 10 + (1 - f1) + latency,
  };
}

export function shiftedF1(actual, predicted) {
  if (!actual.length) return null;
  let hits = 0;
  for (let offset = 10; offset < 1000; offset += 10) {
    const shifted = predicted.map(t => (t + offset) % 1000).sort((a, b) => a - b);
    hits += matches(actual, shifted);
  }
  return 2 * hits / (99 * (actual.length + predicted.length));
}
