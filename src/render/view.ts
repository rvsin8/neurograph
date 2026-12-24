import { SLICE } from '../sim/cells.ts';

/** Vertical field of view, degrees. A long lens keeps proportions true. */
export const FOV = 24;

/** Pixels covered by interface on each side. The scene is centred in what is left. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Pose {
  /** Point looked at, micrometres */
  target: [number, number, number];
  /** Degrees around the vertical axis, 0 = facing the cut surface */
  yaw: number;
  /** Degrees above the horizontal */
  pitch: number;
  distance: number;
}

const rad = Math.PI / 180;

export function posePosition(p: Pose): [number, number, number] {
  const cy = Math.cos(p.pitch * rad);
  return [
    p.target[0] + p.distance * cy * Math.sin(p.yaw * rad),
    p.target[1] + p.distance * Math.sin(p.pitch * rad),
    p.target[2] + p.distance * cy * Math.cos(p.yaw * rad),
  ];
}

/** Distance at which a width x height rectangle fills the free part of the screen. */
export function fitDistance(width: number, height: number, screenW: number, screenH: number, i: Insets): number {
  const freeW = Math.max(120, screenW - i.left - i.right);
  const freeH = Math.max(120, screenH - i.top - i.bottom);
  const perPixel = Math.max(width / freeW, height / freeH);
  return (perPixel * screenH) / (2 * Math.tan((FOV / 2) * rad));
}

interface Ball {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * Smallest turn, in degrees around the vertical axis, that gives a clear view
 * of one cell body among others. Zero if nothing stands in front of it, and
 * also if no turn up to 40 degrees helps.
 */
export function clearTurn(target: Ball, others: Ball[], yaw: number, pitch: number, distance: number): number {
  const isClear = (turn: number): boolean => {
    const [dx, dy, dz] = posePosition({ target: [0, 0, 0], yaw: yaw + turn, pitch, distance: 1 });
    return others.every((o) => {
      const [x, y, z] = [o.x - target.x, o.y - target.y, o.z - target.z];
      const ahead = x * dx + y * dy + z * dz;
      if (ahead <= 0 || ahead >= distance) return true;
      // Compare the two as they appear on screen: what is nearer looks larger.
      const nearer = distance / (distance - ahead);
      return Math.hypot(x - ahead * dx, y - ahead * dy, z - ahead * dz) * nearer > target.radius + o.radius * nearer;
    });
  };
  for (let turn = 0; turn <= 40; turn += 5) for (const t of [turn, -turn]) if (isClear(t)) return t;
  return 0;
}

/** The opening view: the whole slice, turned enough to show its depth. */
export function overview(screenW: number, screenH: number, insets: Insets): Pose {
  const portrait = screenW < screenH;
  const yaw = portrait ? 24 : 21;
  // On a tall screen the slice is allowed to run off both sides, on a very
  // short one (a phone held sideways) a little off the top and bottom.
  const width = portrait ? SLICE.width * 0.6 : SLICE.width * 0.97;
  const height = screenH - insets.top - insets.bottom < 300 && !portrait ? SLICE.depth * 0.62 : SLICE.depth * 0.9;
  return {
    target: [0, -SLICE.depth * 0.47, 0],
    yaw,
    pitch: 5,
    distance: fitDistance(width, height, screenW, screenH, insets),
  };
}
