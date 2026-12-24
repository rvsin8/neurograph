import { Vector3 } from 'three';
import { clearTurn, fitDistance, FOV, overview, type Insets, type Pose } from '../render/view.ts';
import { goTo, viewport } from '../render/viewport.ts';
import { SLICE } from '../sim/cells.ts';
import { useLab } from '../state/store.ts';
import { STILL } from './media.ts';

/**
 * Interface margins the scene is centred between, kept current by `Lab`.
 * `frame` asks it to frame the selection once the panels have settled.
 */
export const layout: { insets: Insets; compact: boolean; frame: boolean } = { insets: { top: 0, right: 0, bottom: 0, left: 0 }, compact: false, frame: false };

const still = (): boolean => matchMedia(STILL).matches;

export type Preset = 'slice' | 'front' | 'pia' | 'edge';

export function frameSlice(preset: Preset = 'slice'): void {
  const p = overview(innerWidth, innerHeight, layout.insets);
  const pose: Record<Preset, Pose> = {
    slice: p,
    front: { ...p, yaw: 0, pitch: 0 },
    pia: { ...p, target: [0, -SLICE.depth * 0.3, 0], yaw: 12, pitch: 58 },
    edge: { ...p, yaw: 78, pitch: 4 },
  };
  goTo(pose[preset], !still());
}

/** Move to what is selected, keeping the direction of view unless another cell body is in the way. */
export function frameSelection(): void {
  const { selection, assets } = useLab.getState();
  const { controls } = viewport;
  if (!selection || !assets || !controls) return;
  const cells = assets.circuit.cells.filter((c) => (selection.kind === 'cell' ? c.id === selection.id : c.pop === selection.pop));
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const { soma } of cells) {
    const p = [soma.x, soma.y, soma.z];
    min = min.map((v, i) => Math.min(v, p[i]));
    max = max.map((v, i) => Math.max(v, p[i]));
  }
  const size = selection.kind === 'cell' ? 300 : 340;
  const w = max[0] - min[0] + size;
  const h = max[1] - min[1] + size;
  const animate = !still();
  const distance = fitDistance(w, h, innerWidth, innerHeight, layout.insets);
  void controls.moveTo((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2, animate);
  void controls.dollyTo(distance, animate);
  if (selection.kind !== 'cell') return;
  const bodies = assets.circuit.cells.map((c) => ({ ...c.soma, radius: c.radius }));
  const degrees = 180 / Math.PI;
  const turn = clearTurn(bodies[selection.id], bodies, controls.azimuthAngle * degrees, 90 - controls.polarAngle * degrees, distance);
  if (turn) void controls.rotate(turn / degrees, 0, animate);
}

/** Slide the view just far enough to bring the selected cell out from behind a panel. */
export function revealSelection(): void {
  const { selection, assets } = useLab.getState();
  const { controls, camera } = viewport;
  if (selection?.kind !== 'cell' || !assets || !controls || !camera) return;
  const { soma } = assets.circuit.cells[selection.id];
  const { insets: i } = layout;
  const eye = new Vector3(soma.x, soma.y, soma.z).applyMatrix4(camera.matrixWorldInverse);
  if (eye.z > -1) return void controls.moveTo(soma.x, soma.y, soma.z, !still());
  const perUnit = innerHeight / (2 * Math.tan((FOV * Math.PI) / 360) * -eye.z);
  // Where it will be once the optical centre has moved to the free area.
  const x = (innerWidth + i.left - i.right) / 2 + eye.x * perUnit;
  const y = (innerHeight + i.top - i.bottom) / 2 - eye.y * perUnit;
  const beyond = (at: number, from: number, to: number): number => {
    const margin = Math.min(130, (to - from) * 0.3);
    return at < from + margin ? at - from - margin : at > to - margin ? at - to + margin : 0;
  };
  const dx = beyond(x, i.left, innerWidth - i.right);
  const dy = beyond(y, i.top, innerHeight - i.bottom);
  if (dx || dy) void controls.truck(dx / perUnit, dy / perUnit, !still());
}

export function orbit(yaw: number, pitch: number): void {
  void viewport.controls?.rotate((yaw * Math.PI) / 180, (pitch * Math.PI) / 180, !still());
}

export function zoom(factor: number): void {
  const { controls } = viewport;
  if (controls) void controls.dollyTo(controls.distance * factor, !still());
}
