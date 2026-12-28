/** Constant-current LIF calibration control. Units mV, pA, pF, nS and ms.
 * Optional voltage jump, then threshold and reset at the right grid edge, no absolute refractory period.
 */
export function lifStep(v: number, input: number, dt: number, model: {
  leak: number; capacitance: number; rest: number; threshold: number; reset: number;
}, method: 'exact' | 'backward', jump = 0) {
  const { leak, capacitance, rest, threshold, reset } = model;
  if (!(leak > 0 && capacitance > 0 && dt > 0 && reset < threshold) ||
      ![v, input, dt, jump, leak, capacitance, rest, threshold, reset].every(Number.isFinite)) {
    throw new RangeError('Invalid LIF state or parameters');
  }
  const x = dt * leak / capacitance;
  const fraction = method === 'exact' ? -Math.expm1(-x) : x / (1 + x);
  const next = v + fraction * (rest + input / leak - v) + jump;
  const fired = next >= threshold;
  return { v: fired ? reset : next, fired };
}
