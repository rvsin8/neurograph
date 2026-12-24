import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { brightFragment, downFragment, finalFragment, screenVertex, upFragment } from './shaders/post.ts';

const LEVELS = 6;

export interface PipelineOptions {
  /** MSAA samples for the scene pass */
  samples: number;
  bloom: boolean;
}

/**
 * Scene -> multisampled HDR target -> bloom pyramid -> display.
 *
 * The scene is lit in linear HDR so that a spike can be many times brighter
 * than lit tissue. Bloom starts above tissue brightness, which means a halo is
 * always evidence of a signal.
 */
export class Pipeline {
  private readonly gl: WebGLRenderer;
  private scene: WebGLRenderTarget;
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private readonly quad: Mesh;
  private readonly quadScene = new Scene();
  private readonly camera = new Camera();
  private readonly bright: RawShaderMaterial;
  private readonly downsample: RawShaderMaterial;
  private readonly upsample: RawShaderMaterial;
  private readonly final: RawShaderMaterial;
  private width = 0;
  private height = 0;
  readonly options: PipelineOptions;
  bloomGain = 1;
  exposure = 1;

  constructor(gl: WebGLRenderer, options: PipelineOptions) {
    this.gl = gl;
    this.options = options;
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
    this.bright = pass(brightFragment, { uSource: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 0.62 } });
    this.downsample = pass(downFragment, { uSource: { value: null }, uTexel: { value: new Vector2() } });
    this.upsample = pass(upFragment, { uSource: { value: null }, uFine: { value: null }, uTexel: { value: new Vector2() }, uSpread: { value: 0.62 } });
    this.final = pass(finalFragment, {
      uSource: { value: null },
      uBloom: { value: null },
      uBloomGain: { value: 1 },
      uExposure: { value: 1 },
      uAspect: { value: new Vector2(1, 1) },
    });
    this.quad = new Mesh(triangle, this.final);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.scene = this.makeScene(4, 4);
  }

  private makeScene(w: number, h: number): WebGLRenderTarget {
    return new WebGLRenderTarget(w, h, {
      samples: this.options.samples,
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
  }

  /** Size in device pixels. */
  setSize(w: number, h: number): void {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.scene.setSize(w, h);
    for (const t of [...this.down, ...this.up]) t.dispose();
    this.down = [];
    this.up = [];
    let bw = w;
    let bh = h;
    for (let i = 0; i < LEVELS; i++) {
      bw = Math.max(2, Math.round(bw / 2));
      bh = Math.max(2, Math.round(bh / 2));
      const make = (): WebGLRenderTarget =>
        new WebGLRenderTarget(bw, bh, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
      this.down.push(make());
      if (i < LEVELS - 1) this.up.push(make());
    }
    const a = w / h;
    (this.final.uniforms.uAspect.value as Vector2).set(a > 1 ? 1 : a, a > 1 ? 1 / a : 1).multiplyScalar(a > 1 ? 1.5 : 1.8);
  }

  private draw(m: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.gl.setRenderTarget(target);
    this.gl.render(this.quadScene, this.camera);
  }

  render(scene: Scene, camera: Camera): void {
    const { gl } = this;
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(this.scene);
    gl.clear(true, true, false);
    gl.render(scene, camera);

    if (this.options.bloom && this.bloomGain > 0) {
      const u = this.bright.uniforms;
      u.uSource.value = this.scene.texture;
      (u.uTexel.value as Vector2).set(1 / this.width, 1 / this.height);
      this.draw(this.bright, this.down[0]);
      for (let i = 1; i < LEVELS; i++) {
        const src = this.down[i - 1];
        this.downsample.uniforms.uSource.value = src.texture;
        (this.downsample.uniforms.uTexel.value as Vector2).set(1 / src.width, 1 / src.height);
        this.draw(this.downsample, this.down[i]);
      }
      for (let i = LEVELS - 2; i >= 0; i--) {
        const src = i === LEVELS - 2 ? this.down[LEVELS - 1] : this.up[i + 1];
        this.upsample.uniforms.uSource.value = src.texture;
        this.upsample.uniforms.uFine.value = this.down[i].texture;
        (this.upsample.uniforms.uTexel.value as Vector2).set(1 / src.width, 1 / src.height);
        this.draw(this.upsample, this.up[i]);
      }
    }
    this.final.uniforms.uSource.value = this.scene.texture;
    this.final.uniforms.uBloom.value = this.up[0].texture;
    this.final.uniforms.uBloomGain.value = this.options.bloom ? this.bloomGain : 0;
    this.final.uniforms.uExposure.value = this.exposure;
    this.draw(this.final, null);
    gl.autoClear = auto;
  }

  /** Bytes held by render targets, for the performance panel. */
  get memory(): number {
    const px = this.width * this.height;
    const scene = px * 8 + px * (this.options.samples || 1) * 12;
    return scene + [...this.down, ...this.up].reduce((s, t) => s + t.width * t.height * 8, 0);
  }

  dispose(): void {
    this.scene.dispose();
    for (const t of [...this.down, ...this.up]) t.dispose();
    for (const m of [this.bright, this.downsample, this.upsample, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
