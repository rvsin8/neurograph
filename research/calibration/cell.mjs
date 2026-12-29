// Experimental within-cell interpolation. Keep separate from the browser circuit.
import { candidate, predict } from './model.mjs';
import { fit } from './experiment.mjs';

function amplitude(current) {
  if (!Array.isArray(current) || current.length !== 10000
      || !current.every(x => Number.isFinite(x) && Math.abs(x) <= 2000
        && Math.abs(x - current[0]) <= 0.1)) {
    throw new RangeError('A one-second Long Square in pA at 10 kHz is required');
  }
  return current[0];
}

export function calibrateCell(negative, high) {
  const lower = amplitude(negative.current), upper = amplitude(high.current);
  if (!(lower < 0 && upper > 0)) throw new RangeError('Expected negative and positive anchors');
  for (const { events, voltage } of [negative, high]) {
    if (!Array.isArray(voltage) || voltage.length !== 1000 || !voltage.every(Number.isFinite)
        || !Array.isArray(events) || !events.every((t, i) => Number.isFinite(t) && t >= 0
          && t < 1000 && (i === 0 || t - events[i - 1] >= 2 - 1e-10))) {
      throw new RangeError('Expected 1000 voltage changes and ordered spike times in ms');
    }
  }
  const [indices] = fit([[negative, high]]);
  const models = Object.fromEntries(Object.entries(indices).map(([key, index]) =>
    [key, candidate(index, key === 'cellAdaptive')]));
  return function interpolate(current) {
    const pA = amplitude(current);
    if (!(pA > 0 && pA < upper - 0.1)) throw new RangeError('Expected a distinct intermediate positive step');
    return Object.fromEntries(Object.entries(models).map(([key, model]) => [key, {
      model: { ...model }, thresholdPA: model.G * model.theta, ...predict(model, current),
    }]));
  };
}
