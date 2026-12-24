import { fitDistance, overview, type Insets, type Pose } from '../render/view.ts';
import { goTo, viewport } from '../render/viewport.ts';
import { SLICE } from '../sim/cells.ts';
import { useLab } from '../state/store.ts';

/** Interface margins the scene is centred between, kept current by `Lab`. */
export const layout: { insets: Insets } = { insets: { top: 0, right: 0, bottom: 0, left: 0 } };

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/** Move to what is selected, keeping the direction of view. */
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
  void controls.moveTo((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2, animate);
  void controls.dollyTo(fitDistance(w, h, innerWidth, innerHeight, layout.insets), animate);
}

export function orbit(yaw: number, pitch: number): void {
  void viewport.controls?.rotate((yaw * Math.PI) / 180, (pitch * Math.PI) / 180, !still());
}

export function zoom(factor: number): void {
  const { controls } = viewport;
  if (controls) void controls.dollyTo(controls.distance * factor, !still());
}
