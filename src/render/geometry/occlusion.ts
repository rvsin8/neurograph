import type { Circuit } from '../../sim/circuit/build.ts';

const CELL = 18;
const NX = 88;
const NY = 62;
const NZ = 32;
const X0 = -(NX * CELL) / 2;
const Y0 = -1010;
const Z0 = -(NZ * CELL) / 2;

/**
 * Lighting baked from the tissue itself.
 *
 * All neurites and somata are splatted into a coarse density grid. Ambient
 * light falls off with the density around a point; the key light, which comes
 * from the pial side, falls off with the material above it. The geometry is
 * static, so this costs nothing per frame and never flickers.
 */
export class Occlusion {
  private readonly near: Float32Array;
  private readonly above: Float32Array;

  constructor(circuit: Circuit) {
    const rho = new Float32Array(NX * NY * NZ);
    const add = (x: number, y: number, z: number, volume: number): void => {
      const i = Math.floor((x - X0) / CELL);
      const j = Math.floor((y - Y0) / CELL);
      const k = Math.floor((z - Z0) / CELL);
      if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return;
      rho[i + NX * (j + NY * k)] += volume;
    };
    for (const c of circuit.cells) {
      const t = c.dendrites;
      for (let n = 1; n < t.n; n++) {
        const r = t.radius[n] + 0.6;
        add(t.x[n], t.y[n], t.z[n], Math.PI * r * r * (t.path[n] - t.path[t.parent[n]]));
      }
      // A body mostly shades others, not itself, so it counts for a fraction.
      add(c.soma.x, c.soma.y, c.soma.z, 0.7 * c.radius ** 3);
    }
    const inv = 1 / CELL ** 3;
    for (let q = 0; q < rho.length; q++) rho[q] = Math.min(0.3, rho[q] * inv);
    this.near = blur(blur(rho));

    // Transmittance from the pia downward.
    this.above = new Float32Array(rho.length);
    for (let k = 0; k < NZ; k++) {
      for (let i = 0; i < NX; i++) {
        let sum = 0;
        for (let j = NY - 1; j >= 0; j--) {
          const q = i + NX * (j + NY * k);
          this.above[q] = sum + this.near[q] * CELL * 0.5;
          sum += this.near[q] * CELL;
        }
      }
    }
  }

  private sample(f: Float32Array, x: number, y: number, z: number): number {
    const gx = Math.min(NX - 1.001, Math.max(0, (x - X0) / CELL - 0.5));
    const gy = Math.min(NY - 1.001, Math.max(0, (y - Y0) / CELL - 0.5));
    const gz = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / CELL - 0.5));
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const k = Math.floor(gz);
    const u = gx - i;
    const v = gy - j;
    const w = gz - k;
    const at = (a: number, b: number, c: number): number => f[i + a + NX * (j + b + NY * (k + c))];
    const x00 = at(0, 0, 0) * (1 - u) + at(1, 0, 0) * u;
    const x10 = at(0, 1, 0) * (1 - u) + at(1, 1, 0) * u;
    const x01 = at(0, 0, 1) * (1 - u) + at(1, 0, 1) * u;
    const x11 = at(0, 1, 1) * (1 - u) + at(1, 1, 1) * u;
    return (x00 * (1 - v) + x10 * v) * (1 - w) + (x01 * (1 - v) + x11 * v) * w;
  }

  /** Ambient visibility, 0..1 */
  ambient(x: number, y: number, z: number): number {
    return Math.exp(-this.sample(this.near, x, y, z) * 42);
  }

  /** Key-light transmittance, 0..1 */
  key(x: number, y: number, z: number): number {
    return Math.exp(-this.sample(this.above, x, y, z) * 0.34);
  }
}

function blur(a: Float32Array): Float32Array {
  let src = a;
  for (const stride of [1, NX, NX * NY]) {
    const out = new Float32Array(src.length);
    for (let q = 0; q < src.length; q++) {
      out[q] = 0.5 * src[q] + 0.25 * (src[q - stride] ?? 0) + 0.25 * (src[q + stride] ?? 0);
    }
    src = out;
  }
  return src;
}
