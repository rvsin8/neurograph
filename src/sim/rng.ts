import { dcos, dlog, TAU } from './detmath.ts';

/**
 * Integer mixer with near-ideal avalanche ("triple32", C. Wellons).
 * Only 32-bit integer operations, so identical on every engine.
 */
export function mix32(x: number): number {
  x = x | 0;
  x ^= x >>> 17;
  x = Math.imul(x, 0xed5ad4bb);
  x ^= x >>> 11;
  x = Math.imul(x, 0xac4c1b51);
  x ^= x >>> 15;
  x = Math.imul(x, 0x31848bab);
  x ^= x >>> 14;
  return x >>> 0;
}

/**
 * Counter-based noise: a pure function of (seed, channel, step).
 *
 * There is no generator state to advance, so an intervention can never shift
 * the noise that later steps receive. Two runs with the same seed see exactly
 * the same background input, and any difference between them is caused by what
 * was changed. This is what makes the paired control valid.
 */
export function noiseU32(seed: number, channel: number, step: number): number {
  const a = mix32((seed | 0) + Math.imul(channel + 1, 0x9e3779b9));
  return mix32((a ^ Math.imul(step + 1, 0x85ebca6b)) + 0x6d2b79f5);
}

const INV32 = 1 / 4294967296;

/** Sequential generator (sfc32) for building the circuit. */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number, stream = 0) {
    this.a = mix32(seed ^ 0x243f6a88);
    this.b = mix32(seed + 0x85a308d3);
    this.c = mix32(stream ^ 0x13198a2e);
    this.d = 1;
    for (let i = 0; i < 16; i++) this.u32();
  }

  u32(): number {
    const t = (this.a + this.b + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.u32() * INV32;
  }

  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  int(loInclusive: number, hiInclusive: number): number {
    return loInclusive + Math.floor(this.next() * (hiInclusive - loInclusive + 1));
  }

  normal(): number {
    let u = this.next();
    if (u < 1e-12) u = 1e-12;
    return Math.sqrt(-2 * dlog(u)) * dcos(TAU * this.next());
  }
}
