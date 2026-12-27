/**
 * Deterministic elementary functions.
 *
 * ECMAScript leaves Math.sin, Math.exp and friends implementation-defined, so
 * V8, SpiderMonkey and JavaScriptCore may disagree in the last bit. In a
 * spiking network that is enough to change which neuron fires first. IEEE-754
 * add, multiply, divide and sqrt *are* exactly specified, so everything the
 * circuit or the simulation depends on is built from those alone.
 */

const PI_2_HI = 1.5707963267341256;
const PI_2_LO = 6.077100506506192e-11;
const LN2_HI = 0.6931471803691238;
const LN2_LO = 1.9082149292705877e-10;

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

function sinPoly(r: number): number {
  const z = r * r;
  return (
    r *
    (1 +
      z *
        (-1 / 6 +
          z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800)))))))
  );
}

function cosPoly(r: number): number {
  const z = r * r;
  return (
    1 +
    z *
      (-1 / 2 +
        z * (1 / 24 + z * (-1 / 720 + z * (1 / 40320 + z * (-1 / 3628800 + z * (1 / 479001600))))))
  );
}

export function dsin(x: number): number {
  const k = Math.round(x / (PI / 2));
  const r = x - k * PI_2_HI - k * PI_2_LO;
  switch (((k % 4) + 4) % 4) {
    case 0:
      return sinPoly(r);
    case 1:
      return cosPoly(r);
    case 2:
      return -sinPoly(r);
    default:
      return -cosPoly(r);
  }
}

export function dcos(x: number): number {
  const k = Math.round(x / (PI / 2));
  const r = x - k * PI_2_HI - k * PI_2_LO;
  switch (((k % 4) + 4) % 4) {
    case 0:
      return cosPoly(r);
    case 1:
      return -sinPoly(r);
    case 2:
      return -cosPoly(r);
    default:
      return sinPoly(r);
  }
}

export function dexp(x: number): number {
  if (x < -700) return 0;
  const k = Math.round(x / (LN2_HI + LN2_LO));
  const r = x - k * LN2_HI - k * LN2_LO;
  let term = 1;
  let sum = 1;
  for (let i = 1; i <= 14; i++) {
    term = (term * r) / i;
    sum += term;
  }
  if (k >= 0) for (let i = 0; i < k; i++) sum *= 2;
  else for (let i = 0; i < -k; i++) sum *= 0.5;
  return sum;
}

export function dlog(x: number): number {
  if (!(x > 0)) return -Infinity;
  let e = 0;
  let m = x;
  while (m > 1.4142135623730951) {
    m *= 0.5;
    e++;
  }
  while (m < 0.7071067811865476) {
    m *= 2;
    e--;
  }
  const s = (m - 1) / (m + 1);
  const z = s * s;
  let term = s;
  let sum = 0;
  for (let i = 1; i <= 25; i += 2) {
    sum += term / i;
    term *= z;
  }
  return 2 * sum + e * LN2_HI + e * LN2_LO;
}

export function dpow(x: number, y: number): number {
  return x <= 0 ? 0 : dexp(y * dlog(x));
}
