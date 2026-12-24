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
