import { buildCircuit, type Circuit } from '../../sim/circuit/build.ts';
import { buildAxons, buildDendrites, type NeuriteDetail, type TubeMesh } from './neurites.ts';
import { Occlusion } from './occlusion.ts';
import { buildSomata, type SomaMesh } from './somata.ts';
import { buildSpines, type SpineBlock } from './spines.ts';

export interface SceneGeometry {
  dendrites: TubeMesh;
  axons: TubeMesh;
  somata: SomaMesh;
  /** ambient and key light at each bouton, two bytes per synapse */
  boutonBake: Uint8Array;
  spines: SpineBlock[];
}

export interface GeometryDetail extends NeuriteDetail {
  /** Surface-net voxel size for cell bodies, micrometres */
  voxel: number;
  /** Spines per micrometre of excitatory dendrite */
  spines: number;
}

export const DETAIL: Record<'low' | 'medium' | 'high', GeometryDetail> = {
  low: { sides: 0.6, stride: 3, voxel: 2.6, spines: 0 },
  medium: { sides: 0.85, stride: 2, voxel: 1.9, spines: 0.16 },
  high: { sides: 1, stride: 1, voxel: 1.45, spines: 0.3 },
};

export interface Assets {
  circuit: Circuit;
  geometry: SceneGeometry;
}

/** Named stages of the build, in order, for the loading screen */
export const STAGES = ['Placing cells and wiring synapses', 'Tracing light through the tissue', 'Growing dendrites', 'Growing axons', 'Shaping cell bodies', 'Adding spines'] as const;
export type OnStage = (stage: number) => void;

export function buildGeometry(circuit: Circuit, detail: GeometryDetail, onStage: OnStage = () => {}): SceneGeometry {
  onStage(1);
  const occ = new Occlusion(circuit);
  const { synapses: s } = circuit;
  const boutonBake = new Uint8Array(s.count * 2);
  for (let k = 0; k < s.count; k++) {
    boutonBake[k * 2] = Math.round(255 * occ.ambient(s.x[k], s.y[k], s.z[k]));
    boutonBake[k * 2 + 1] = Math.round(255 * occ.key(s.x[k], s.y[k], s.z[k]));
  }
  onStage(2);
  const dendrites = buildDendrites(circuit, occ, detail);
  onStage(3);
  const axons = buildAxons(circuit, occ, detail);
  onStage(4);
  const somata = buildSomata(circuit, occ, detail.voxel);
  onStage(5);
  return { dendrites, axons, somata, boutonBake, spines: buildSpines(circuit, occ, detail.spines) };
}

export function buildAssets(seed: number, detail: GeometryDetail, onStage: OnStage = () => {}): Assets {
  onStage(0);
  const circuit = buildCircuit(seed);
  return { circuit, geometry: buildGeometry(circuit, detail, onStage) };
}

/** Buffers that can be moved, not copied, out of a worker. */
export function transferables(g: SceneGeometry): ArrayBuffer[] {
  const out: ArrayBuffer[] = [g.boutonBake.buffer as ArrayBuffer];
  for (const m of [g.dendrites, g.axons, g.somata, ...g.spines]) {
    for (const v of Object.values(m)) if (ArrayBuffer.isView(v)) out.push(v.buffer as ArrayBuffer);
  }
  return out;
}
