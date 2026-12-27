import { DETAIL, type GeometryDetail } from './geometry/assets.ts';

export type Tier = keyof typeof DETAIL;

export interface Quality {
  tier: Tier;
  detail: GeometryDetail;
  /** MSAA samples */
  samples: number;
  /** Cap on device pixels per CSS pixel */
  maxDpr: number;
  /** Most pixels drawn per frame. Bounds GPU memory on very large screens. */
  maxPixels: number;
  /** Triangles in a bouton: subdivision level of an octahedron */
  bouton: number;
  /** Trade resolution for speed when frames run long */
  adaptive: boolean;
}

const QUALITY: Record<Tier, Omit<Quality, 'tier' | 'detail' | 'adaptive'>> = {
  low: { samples: 2, maxDpr: 1.5, maxPixels: 4e6, bouton: 1 },
  medium: { samples: 4, maxDpr: 2, maxPixels: 4e6, bouton: 1 },
  // 4K. The built-in screen of every MacBook stays below it.
  high: { samples: 4, maxDpr: 2, maxPixels: 3840 * 2160, bouton: 2 },
};

export interface Device {
  /** GPU name reported by the driver, if any. Null when it cannot draw the scene. */
  gpu: string | null;
  cores: number;
  /** Gigabytes, as far as the browser tells */
  memory: number;
  /** Primary pointer is a finger */
  touch: boolean;
}

export function inspectDevice(): Device {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let gpu: string | null = null;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    // The scene is drawn into a half-float target, which WebGL 2 leaves optional.
    if (gl?.getExtension('EXT_color_buffer_float') ?? gl?.getExtension('EXT_color_buffer_half_float')) {
      const info = gl!.getExtension('WEBGL_debug_renderer_info');
      gpu = String((info && gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? '');
    }
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    gpu = null;
  }
  return { gpu, cores: nav.hardwareConcurrency ?? 4, memory: nav.deviceMemory ?? 8, touch: matchMedia('(pointer: coarse)').matches };
}

/** Starting quality. The render scale adapts from there while running. */
export function chooseTier(d: Device): Tier {
  if (/swiftshader|llvmpipe|software|basic render/i.test(d.gpu ?? '')) return 'low';
  if (d.memory <= 2 || d.cores <= 2) return 'low';
  if (d.touch || d.memory <= 4 || d.cores <= 4) return 'medium';
  return 'high';
}

export function qualityFor(tier: Tier, adaptive = true): Quality {
  return { tier, detail: DETAIL[tier], adaptive, ...QUALITY[tier] };
}

let settled: { quality: Quality; supported: boolean } | null = null;

/**
 * Quality for this device, decided once. `?quality=` in the address overrides
 * it and also holds the resolution: who asks for a quality by name gets it.
 */
export function deviceQuality(): { quality: Quality; supported: boolean } {
  if (settled) return settled;
  const device = inspectDevice();
  const wish = new URLSearchParams(location.search).get('quality');
  const asked = wish !== null && Object.hasOwn(DETAIL, wish);
  settled = { quality: qualityFor(asked ? (wish as Tier) : chooseTier(device), !asked), supported: device.gpu !== null };
  return settled;
}

/** Share of the full resolution, per side, that keeps a frame within its pixel budget. */
export function withinBudget(width: number, height: number, maxPixels: number): number {
  return Math.min(1, Math.sqrt(maxPixels / (width * height)));
}

/**
 * Chooses the internal render scale from measured frame times.
 *
 * It drops when frames run long and climbs back slowly, after sustained
 * headroom, so the image does not pump between two resolutions. If a drop does
 * not shorten frames, pixels were not the bottleneck (a browser capped at
 * 30 fps, a busy CPU), and full sharpness is restored and kept.
 */
export class RenderScale {
  static readonly STEPS = [1, 0.85, 0.7, 0.58, 0.48] as const;
  /** Longer than this, a single frame is a hiccup or a hidden tab, ms */
  static readonly HICCUP = 120;
  private stalled = false;
  private index = 0;
  private slow = 0;
  private fast = 0;
  /** Frames since things last ran well: what a drop has to improve on */
  private streak = { sum: 0, frames: 0 };
  private wait = 4000;
  private sinceClimb = Infinity;
  private trial: { before: number; from: number; frames: number; sum: number } | null = null;
  private settled = false;

  get value(): number {
    return RenderScale.STEPS[this.index];
  }

  /** Report one drawn frame. Returns true if the scale changed. */
  sample(frameMs: number): boolean {
    if (!(frameMs > 0)) return false;
    // One very long frame says nothing about the cost of drawing. Several in a row do.
    const long = frameMs > RenderScale.HICCUP;
    const alone = long && !this.stalled;
    this.stalled = long;
    if (alone) return false;
    this.sinceClimb += frameMs;
    if (this.trial) return this.judge(frameMs, this.trial);
    this.slow = frameMs > 24 ? this.slow + frameMs : Math.max(0, this.slow - frameMs * 2);
    if (this.slow === 0) this.streak = { sum: 0, frames: 0 };
    else {
      this.streak.sum += frameMs;
      this.streak.frames++;
    }
    this.fast = frameMs < 17.8 ? this.fast + frameMs : 0;
    if (!this.settled && this.slow > 320 && this.streak.frames > 2 && this.index < RenderScale.STEPS.length - 1) {
      if (this.sinceClimb < 4000) this.wait *= 2;
      this.trial = { before: this.streak.sum / this.streak.frames, from: this.index, frames: 0, sum: 0 };
      this.index++;
      this.slow = 0;
      this.fast = 0;
      this.streak = { sum: 0, frames: 0 };
      return true;
    }
    if (this.index > 0 && this.fast > this.wait) {
      this.index--;
      this.fast = 0;
      this.sinceClimb = 0;
      return true;
    }
    return false;
  }

  private judge(frameMs: number, t: { before: number; from: number; frames: number; sum: number }): boolean {
    t.frames++;
    // Resizing the targets makes the first frames slow.
    if (t.frames <= 4) return false;
    t.sum += frameMs;
    // Sixteen frames, or a second's worth where each one is long.
    if (t.frames < 20 && t.sum < 1000) return false;
    this.trial = null;
    const after = t.sum / (t.frames - 4);
    if (after < t.before * 0.92 || after < 20) return false;
    this.index = t.from;
    this.settled = true;
    return true;
  }
}
