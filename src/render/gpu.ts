import { Color, DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3, Vector4, type IUniform } from 'three';
import { CONDUCTION_VELOCITY, SYNAPSE } from '../sim/cells.ts';
import type { Circuit } from '../sim/circuit/build.ts';
import { cellParams, createFrame, type FrameData } from './encode.ts';
import { LIGHT, TISSUE } from './palette.ts';

function dataTexture(data: Float32Array, width: number, height: number): DataTexture {
  const t = new DataTexture(data, width, height, RGBAFormat, FloatType);
  t.minFilter = NearestFilter;
  t.magFilter = NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/**
 * All per-cell data the shaders read, and the uniforms every material shares.
 *
 * `frame` is filled by `encodeFrame` from the recorder. `display` holds
 * presentation state only: which cells are shown, dimmed or emphasised.
 */
export class SceneData {
  readonly cells: number;
  readonly frame: FrameData;
  /** visibility, emphasis, firing-rate field value, unused */
  readonly display: Float32Array;
  readonly uniforms: Record<string, IUniform>;
  private readonly textures: DataTexture[];

  constructor(circuit: Circuit) {
    const n = circuit.cells.length;
    this.cells = n;
    this.frame = createFrame(n);
    this.display = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.display[i * 4] = 1;
    const state = dataTexture(this.frame.state, n, 1);
    const ages = dataTexture(this.frame.ages, n, 2);
    const params = dataTexture(cellParams(circuit), n, 1);
    const display = dataTexture(this.display, n, 1);
    this.textures = [state, ages, params, display];
    this.uniforms = {
      uState: { value: state },
      uAges: { value: ages },
      uParams: { value: params },
      uDisplay: { value: display },
      uActivity: { value: 1 },
      uStructure: { value: 1 },
      uField: { value: 1 },
      uFocus: { value: -1 },
      uReveal: { value: new Vector4(0, 0, 0, 0) },
      uExcitatory: { value: new Vector3(...LIGHT.excitatory) },
      uInhibitory: { value: new Vector3(...LIGHT.inhibitory) },
      uTissue: { value: new Color().setRGB(...TISSUE) },
      uKeyDir: { value: new Vector3(-0.56, 0.58, 0.6).normalize() },
      uHaze: { value: new Vector4(1500, 0.0009, 0, 0) },
      uPixels: { value: 1000 },
      uDpr: { value: 1 },
      uVelocity: { value: CONDUCTION_VELOCITY },
      uTauE: { value: SYNAPSE.tauE },
      uTauI: { value: SYNAPSE.tauI },
    };
  }

  /** Mark the per-frame textures for upload. */
  touch(): void {
    for (let i = 0; i < this.cells; i++) this.display[i * 4 + 2] = this.frame.rate[i];
    this.textures[0].needsUpdate = true;
    this.textures[1].needsUpdate = true;
    this.textures[3].needsUpdate = true;
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
  }
}
