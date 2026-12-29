import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LatheGeometry,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
  type IUniform,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOUTON_RADIUS, DT, type Circuit } from '../sim/circuit/build.ts';
import type { SceneGeometry } from './geometry/assets.ts';
import type { TubeMesh } from './geometry/neurites.ts';
import type { SomaMesh } from './geometry/somata.ts';
import type { SpineBlock } from './geometry/spines.ts';
import { boutonFragment, boutonVertex } from './shaders/bouton.ts';
import { backdropFragment, backdropVertex, fieldFragment, fieldVertex, markerFragment, markerVertex } from './shaders/field.ts';
import { axonFragment, axonVertex, dendriteFragment, dendriteVertex } from './shaders/neurite.ts';
import { somaFragment, somaVertex } from './shaders/soma.ts';
import { spineFragment, spineVertex } from './shaders/spine.ts';

export function tubeGeometry(m: TubeMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.center, 3));
  g.setAttribute('aNormal', new BufferAttribute(m.normal, 4, true));
  g.setAttribute('aTangent', new BufferAttribute(m.tangent, 4, true));
  g.setAttribute('aShape', new BufferAttribute(m.shape, 2));
  g.setAttribute('aCell', new BufferAttribute(m.cell, 1));
  g.setAttribute('aBake', new BufferAttribute(m.bake, 4, true));
  g.setIndex(new BufferAttribute(m.index, 1));
  return g;
}

export function somaGeometry(m: SomaMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.position, 3));
  g.setAttribute('aNormal', new BufferAttribute(m.normal, 4, true));
  g.setAttribute('aCell', new BufferAttribute(m.cell, 1));
  g.setAttribute('aBake', new BufferAttribute(m.bake, 4, true));
  g.setIndex(new BufferAttribute(m.index, 1));
  return g;
}

/** Median contact conductance, used to scale bouton size with synaptic strength. */
function medianWeight(c: Circuit): number {
  const g = Array.from(c.synapses.g).sort((a, b) => a - b);
  return g[g.length >> 1] || 1;
}

export function boutonGeometry(c: Circuit, bake: Uint8Array, detail: number): InstancedBufferGeometry {
  const { synapses: s } = c;
  const ico = new IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const ball = mergeVertices(ico);
  ico.dispose();
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', ball.getAttribute('position'));
  g.setIndex(ball.getIndex());
  const seat = new Float32Array(s.count * 3);
  const info = new Float32Array(s.count * 4);
  const mid = medianWeight(c);
  for (let k = 0; k < s.count; k++) {
    seat.set([s.x[k], s.y[k], s.z[k]], k * 3);
    const size = Math.min(1.35, Math.max(0.78, Math.cbrt(s.g[k] / mid)));
    info.set([s.pre[k], s.post[k], s.delay[k] * DT, size], k * 4);
  }
  g.setAttribute('aSeat', new InstancedBufferAttribute(seat, 3));
  g.setAttribute('aSynapse', new InstancedBufferAttribute(info, 4));
  g.setAttribute('aScale', new InstancedBufferAttribute(new Float32Array(s.count).fill(1), 1));
  g.setAttribute('aBake', new InstancedBufferAttribute(bake, 2, true));
  g.instanceCount = s.count;
  return g;
}

/** Beyond the second distance spines are not drawn at all, micrometres. */
export const SPINE_REACH: [number, number] = [260, 520];

/** One mushroom spine, unit length along +y: thin neck, bulbous head. */
function spineShape(): LatheGeometry {
  const profile = [[0.19, 0], [0.095, 0.28], [0.095, 0.5], [0.2, 0.6], [0.265, 0.72], [0.26, 0.83], [0.17, 0.95], [0, 1]];
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 8);
}

export function spineGeometries(blocks: SpineBlock[]): InstancedBufferGeometry[] {
  const shape = spineShape();
  return blocks.map((b) => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', shape.getAttribute('position'));
    g.setAttribute('normal', shape.getAttribute('normal'));
    g.setIndex(shape.getIndex());
    g.setAttribute('aSeat', new InstancedBufferAttribute(b.seat, 4));
    g.setAttribute('aDirection', new InstancedBufferAttribute(b.direction, 4, true));
    g.setAttribute('aCell', new InstancedBufferAttribute(b.cell, 1));
    g.setAttribute('aBake', new InstancedBufferAttribute(b.bake, 2, true));
    g.instanceCount = b.count;
    g.boundingSphere = new Sphere(new Vector3(...b.center), b.radius);
    return g;
  });
}

function quads(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

export function fieldGeometry(c: Circuit): InstancedBufferGeometry {
  const g = quads(c.cells.length);
  g.setAttribute('aSeat', new InstancedBufferAttribute(new Float32Array(c.cells.flatMap((q) => [q.soma.x, q.soma.y, q.soma.z])), 3));
  g.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(c.cells.map((q) => q.id)), 1));
  return g;
}

export function markerGeometry(c: Circuit): InstancedBufferGeometry {
  const g = quads(c.cells.length);
  g.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(c.cells.map((q) => q.id)), 1));
  g.setAttribute('aSeat', new InstancedBufferAttribute(new Float32Array(c.cells.flatMap((q) => [q.soma.x, q.soma.y, q.soma.z, q.radius])), 4));
  g.setAttribute('aMark', new InstancedBufferAttribute(new Float32Array(c.cells.length * 4), 4));
  return g;
}

export function backdropGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

type Uniforms = Record<string, IUniform>;

const glsl3 = (vertexShader: string, fragmentShader: string, uniforms: Uniforms): RawShaderMaterial =>
  new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms });

/** Premultiplied alpha: at zero alpha this is purely additive. */
function premultiplied(m: RawShaderMaterial): RawShaderMaterial {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = CustomBlending;
  m.blendEquation = AddEquation;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  return m;
}

export interface Materials {
  dendrite: RawShaderMaterial;
  axon: RawShaderMaterial;
  axonSolid: RawShaderMaterial;
  wiring: RawShaderMaterial;
  wiringSolid: RawShaderMaterial;
  soma: RawShaderMaterial;
  bouton: RawShaderMaterial;
  spine: RawShaderMaterial;
  field: RawShaderMaterial;
  marker: RawShaderMaterial;
  backdrop: RawShaderMaterial;
}

export function createMaterials(shared: Uniforms): Materials {
  const backdrop = glsl3(backdropVertex, backdropFragment, { ...shared, uInverse: { value: null } });
  backdrop.depthWrite = false;
  const field = premultiplied(glsl3(fieldVertex, fieldFragment, { ...shared, uSigma: { value: 46 } }));
  const marker = premultiplied(glsl3(markerVertex, markerFragment, shared));
  marker.depthTest = false;
  return {
    dendrite: glsl3(dendriteVertex, dendriteFragment, shared),
    axon: premultiplied(glsl3(axonVertex, axonFragment, { ...shared, uEmphasis: { value: 0 }, uSolid: { value: 0 } })),
    axonSolid: glsl3(axonVertex, axonFragment, { ...shared, uEmphasis: { value: 0 }, uSolid: { value: 1 } }),
    wiring: premultiplied(glsl3(axonVertex, axonFragment, { ...shared, uStructure: { value: 1 }, uEmphasis: { value: 1 }, uSolid: { value: 0 } })),
    wiringSolid: glsl3(axonVertex, axonFragment, { ...shared, uStructure: { value: 1 }, uEmphasis: { value: 1 }, uSolid: { value: 1 } }),
    soma: glsl3(somaVertex, somaFragment, shared),
    bouton: glsl3(boutonVertex, boutonFragment, { ...shared, uRadius: { value: BOUTON_RADIUS } }),
    spine: glsl3(spineVertex, spineFragment, { ...shared, uReach: { value: new Vector2(...SPINE_REACH) } }),
    field,
    marker,
    backdrop,
  };
}

export interface SceneMeshes {
  dendrites: BufferGeometry;
  axons: BufferGeometry;
  somata: BufferGeometry;
  boutons: InstancedBufferGeometry;
  field: InstancedBufferGeometry;
  markers: InstancedBufferGeometry;
  backdrop: BufferGeometry;
  spines: InstancedBufferGeometry[];
}

export function createMeshes(c: Circuit, g: SceneGeometry, boutonDetail: number): SceneMeshes {
  return {
    dendrites: tubeGeometry(g.dendrites),
    axons: tubeGeometry(g.axons),
    somata: somaGeometry(g.somata),
    boutons: boutonGeometry(c, g.boutonBake, boutonDetail),
    field: fieldGeometry(c),
    markers: markerGeometry(c),
    backdrop: backdropGeometry(),
    spines: spineGeometries(g.spines),
  };
}
