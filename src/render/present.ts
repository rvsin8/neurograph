import type { Vector4 } from 'three';
import type { LabState } from '../state/store.ts';
import type { SceneData } from './gpu.ts';

/** The parts of the interface state that decide how cells are shown. */
export type Presentation = Pick<LabState, 'assets' | 'selection' | 'hover' | 'isolated' | 'activity' | 'structure' | 'field'>;

/** Cells connected to the selected one. */
function partners(lab: Presentation): Set<number> {
  const out = new Set<number>();
  const c = lab.assets?.circuit;
  if (!c || lab.selection?.kind !== 'cell') return out;
  for (const q of c.incoming[lab.selection.id]) out.add(c.connections[q].pre);
  for (const q of c.outgoing[lab.selection.id]) out.add(c.connections[q].post);
  return out;
}

/** What remains on screen while a subnetwork is isolated. */
export function visibleCells(lab: Presentation): Set<number> {
  const { selection, assets } = lab;
  if (!selection || !assets) return new Set(assets?.circuit.cells.map((c) => c.id));
  if (selection.kind === 'population') return new Set(assets.circuit.cells.filter((c) => c.pop === selection.pop).map((c) => c.id));
  return partners(lab).add(selection.id);
}

/** How strongly unselected cells are drawn */
const CONNECTED = 0.8;
const OTHER = 0.24;

/**
 * Ease visibility and emphasis toward what the selection calls for, and set
 * the markers around cell bodies. Returns whether anything is still changing,
 * so that a settled scene is not drawn again.
 *
 * `marks` holds four values per cell: injected current, selected, hovered, unused.
 */
export function present(data: Pick<SceneData, 'display' | 'frame' | 'uniforms'>, marks: Float32Array, lab: Presentation, dt: number): boolean {
  const { selection, hover, isolated, assets } = lab;
  const { display } = data;
  if (!assets) return false;
  const k = 1 - Math.exp(-dt * 9);
  let moving = false;
  // Buffers are 32 bit, so goals must be rounded before they are compared.
  const ease = (at: number, goal: number): void => {
    const to = Math.fround(goal);
    const d = to - display[at];
    if (d === 0) return;
    display[at] = Math.abs(d) < 0.004 ? to : display[at] + d * k;
    moving = true;
  };
  const mark = (at: number, value: number): void => {
    const to = Math.fround(value);
    if (marks[at] === to) return;
    marks[at] = to;
    moving = true;
  };
  const linked = partners(lab);
  for (const cell of assets.circuit.cells) {
    const i = cell.id;
    const o = i * 4;
    const chosen = selection ? (selection.kind === 'cell' ? selection.id === i : selection.pop === cell.pop) : false;
    const rest = linked.has(i) ? (isolated ? 1 : CONNECTED) : isolated ? 0 : OTHER;
    ease(o, !selection || chosen ? 1 : rest);
    ease(o + 1, Math.max(chosen ? 1 : 0, hover === i ? 0.55 : 0));
    const stim = Math.abs(data.frame.state[o + 3]);
    mark(o, stim > 0 ? 0.35 + 0.65 * Math.min(1, stim / 400) : 0);
    mark(o + 1, chosen && selection?.kind === 'cell' ? 1 : 0);
    mark(o + 2, hover === i && !chosen ? 1 : 0);
  }
  const { uniforms: u } = data;
  const focus = selection?.kind === 'cell' ? selection.id : -1;
  const reveal = u.uReveal.value as Vector4;
  if (u.uFocus.value !== focus) {
    u.uFocus.value = focus;
    if (focus >= 0) {
      const { soma } = assets.circuit.cells[focus];
      reveal.set(soma.x, soma.y, soma.z, 0);
    }
    moving = true;
  }
  const open = focus >= 0 ? 1 : 0;
  if (reveal.w !== open) {
    reveal.w = Math.abs(open - reveal.w) < 0.004 ? open : reveal.w + (open - reveal.w) * k;
    moving = true;
  }
  for (const [name, on] of [['uActivity', lab.activity], ['uStructure', lab.structure], ['uField', lab.field && lab.activity]] as const) {
    const goal = on ? 1 : 0;
    const d = goal - (u[name].value as number);
    if (d === 0) continue;
    u[name].value = Math.abs(d) < 0.004 ? goal : (u[name].value as number) + d * k;
    moving = true;
  }
  return moving;
}
