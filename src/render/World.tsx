'use client';

import { CameraControls, type CameraControlsImpl } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Matrix4, Vector3, type BufferGeometry, type Group, type InstancedBufferAttribute, type Material, type Mesh, type PerspectiveCamera } from 'three';
import { useLab } from '../state/store.ts';
import { encodeFrame } from './encode.ts';
import type { Assets } from './geometry/assets.ts';
import { Occlusion } from './geometry/occlusion.ts';
import { SceneData } from './gpu.ts';
import { createMaterials, createMeshes, SPINE_REACH } from './meshes.ts';
import { Picker } from './pick.ts';
import { Pipeline } from './pipeline.ts';
import { FOV, fitDistance, overview, posePosition, type Insets } from './view.ts';
import { viewport } from './viewport.ts';
import { wiringGeometry } from './wiring.ts';

export interface WorldProps {
  insets: Insets;
  onReady?: () => void;
}

export default function World({ insets, onReady }: WorldProps) {
  const assets = useLab((s) => s.assets);
  return (
    <Canvas
      className="world"
      dpr={[1, 2]}
      flat
      linear
      gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: FOV, near: 6, far: 9000 }}
    >
      {assets && <Tissue key={assets.circuit.seed} assets={assets} insets={insets} onReady={onReady} />}
    </Canvas>
  );
}

function Tissue({ assets, insets, onReady }: { assets: Assets; insets: Insets; onReady?: () => void }) {
  const { circuit, geometry } = assets;
  const data = useMemo(() => new SceneData(circuit), [circuit]);
  const materials = useMemo(() => createMaterials(data.uniforms), [data]);
  const meshes = useMemo(() => createMeshes(circuit, geometry, 2), [circuit, geometry]);
  const light = useMemo(() => new Occlusion(circuit), [circuit]);
  const selection = useLab((s) => s.selection);
  const cell = selection?.kind === 'cell' ? selection.id : null;
  const wiring = useMemo(() => (cell === null ? null : wiringGeometry(circuit, cell, light, null)), [circuit, cell, light]);

  useEffect(
    () => () => {
      data.dispose();
      for (const m of Object.values(materials)) m.dispose();
      for (const g of Object.values(meshes).flat()) g.dispose();
    },
    [data, materials, meshes],
  );
  useEffect(() => () => wiring?.dispose(), [wiring]);

  return (
    <>
      <Rig insets={insets} />
      <Pointer assets={assets} />
      <mesh geometry={meshes.dendrites} material={materials.dendrite} frustumCulled={false} renderOrder={0} />
      <mesh geometry={meshes.somata} material={materials.soma} frustumCulled={false} renderOrder={0} />
      <mesh geometry={meshes.boutons} material={materials.bouton} frustumCulled={false} renderOrder={1} />
      <mesh geometry={meshes.axons} material={materials.axonSolid} frustumCulled={false} renderOrder={1} />
      {wiring && <mesh geometry={wiring} material={materials.wiringSolid} frustumCulled={false} renderOrder={1} />}
      <Spines geometries={meshes.spines} material={materials.spine} />
      <mesh geometry={meshes.backdrop} material={materials.backdrop} frustumCulled={false} renderOrder={2} />
      <mesh geometry={meshes.field} material={materials.field} frustumCulled={false} renderOrder={3} />
      <mesh geometry={meshes.axons} material={materials.axon} frustumCulled={false} renderOrder={4} />
      {wiring && <mesh geometry={wiring} material={materials.wiring} frustumCulled={false} renderOrder={5} />}
      <mesh geometry={meshes.markers} material={materials.marker} frustumCulled={false} renderOrder={6} />
      <Output
        data={data}
        boutonScale={meshes.boutons.getAttribute('aScale') as InstancedBufferAttribute}
        marks={meshes.markers.getAttribute('aMark') as InstancedBufferAttribute}
        backdrop={materials.backdrop}
        onReady={onReady}
      />
    </>
  );
}

/** Spine blocks, drawn only where the camera is close enough to resolve them. */
function Spines({ geometries, material }: { geometries: BufferGeometry[]; material: Material }) {
  const group = useRef<Group>(null);
  useFrame(({ camera }) => {
    for (const m of group.current?.children ?? []) {
      const s = (m as Mesh).geometry.boundingSphere;
      m.visible = s !== null && camera.position.distanceTo(s.center) - s.radius < SPINE_REACH[1];
    }
  });
  return (
    <group ref={group}>
      {geometries.map((g) => (
        <mesh key={g.uuid} geometry={g} material={material} renderOrder={1} visible={false} />
      ))}
    </group>
  );
}

/** Camera: damped orbit, bounded so the tissue cannot be lost. */
function Rig({ insets }: { insets: Insets }) {
  const ref = useRef<CameraControlsImpl>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const shift = useRef({ x: 0, y: 0 });
  const placed = useRef(false);

  useEffect(() => {
    const c = ref.current;
    if (!c || placed.current) return;
    placed.current = true;
    c.mouseButtons.wheel = 16; // dolly
    const p = overview(size.width, size.height, insets);
    void c.setLookAt(...posePosition(p), ...p.target, false);
  }, [insets, size]);

  useEffect(() => {
    viewport.controls = ref.current;
    viewport.camera = camera;
    return () => {
      viewport.controls = null;
      viewport.camera = null;
    };
  }, [camera]);

  useFrame((_, dt) => {
    // Slide the optical centre into the uncovered part of the screen.
    const tx = (insets.left - insets.right) / 2;
    const ty = (insets.top - insets.bottom) / 2;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 7);
    const s = shift.current;
    s.x += (tx - s.x) * k;
    s.y += (ty - s.y) * k;
    if (Math.abs(tx - s.x) < 0.05) s.x = tx;
    if (Math.abs(ty - s.y) < 0.05) s.y = ty;
    camera.setViewOffset(size.width, size.height, -s.x, -s.y, size.width, size.height);
  }, -1);

  return <CameraControls ref={ref} makeDefault smoothTime={0.32} draggingSmoothTime={0.1} minDistance={70} maxDistance={4200} minPolarAngle={0.5} maxPolarAngle={2.5} />;
}

/** Hover and selection. */
function Pointer({ assets }: { assets: Assets }) {
  const el = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const picker = useMemo(() => new Picker(assets.circuit), [assets]);

  useEffect(() => {
    let down: { x: number; y: number; t: number } | null = null;
    const pick = (e: PointerEvent | MouseEvent, slop: number): number | null => {
      const r = el.getBoundingClientRect();
      return picker.at(e.clientX - r.left, e.clientY - r.top, r.width, r.height, camera, () => true, slop);
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const id = pick(e, 6);
      useLab.getState().setHover(id);
      el.style.cursor = id === null ? 'grab' : 'pointer';
    };
    const leave = (): void => useLab.getState().setHover(null);
    const press = (e: PointerEvent): void => {
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const release = (e: PointerEvent): void => {
      if (!down) return;
      const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 && e.timeStamp - down.t < 500;
      down = null;
      if (!still) return;
      const id = pick(e, e.pointerType === 'mouse' ? 6 : 16);
      useLab.getState().select(id === null ? null : { kind: 'cell', id });
    };
    const focus = (e: MouseEvent): void => {
      const id = pick(e, 8);
      if (id === null || !controls) return;
      const c = assets.circuit.cells[id];
      void controls.moveTo(c.soma.x, c.soma.y, c.soma.z, true);
      void controls.dollyTo(fitDistance(180, 180, el.clientWidth, el.clientHeight, { top: 0, right: 0, bottom: 0, left: 0 }), true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('dblclick', focus);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('pointerup', release);
      el.removeEventListener('dblclick', focus);
    };
  }, [assets, camera, controls, el, picker]);
  return null;
}

interface OutputProps {
  data: SceneData;
  boutonScale: InstancedBufferAttribute;
  marks: InstancedBufferAttribute;
  backdrop: { uniforms: Record<string, { value: unknown }> };
  onReady?: () => void;
}

/** Copies recorded state to the GPU and draws. Runs last in every frame. */
function Output({ data, boutonScale, marks, backdrop, onReady }: OutputProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const pipeline = useMemo(() => new Pipeline(gl, { samples: 4, bloom: true }), [gl]);
  const last = useRef({ view: -1, revision: -1, epoch: -1, ready: false, w: 0, h: 0 });
  const eye = useMemo(() => ({ matrix: new Matrix4(), inverse: new Matrix4(), target: new Vector3() }), []);

  useEffect(() => () => pipeline.dispose(), [pipeline]);

  useFrame((_, delta) => {
    const lab = useLab.getState();
    const { session, playback, assets } = lab;
    if (!session || !playback || !assets) return;
    const dt = Math.min(delta, 0.1);
    const l = last.current;
    const u = data.uniforms;
    let dirty = false;

    if (playback.view !== l.view || lab.revision !== l.revision) {
      l.view = playback.view;
      l.revision = lab.revision;
      encodeFrame(session.rec, playback.view, data.frame);
      const epoch = session.weightsAt(playback.view);
      if (epoch.step !== l.epoch || lab.revision !== l.revision) {
        l.epoch = epoch.step;
        (boutonScale.array as Float32Array).set(epoch.scale);
        boutonScale.needsUpdate = true;
      }
      dirty = true;
    }
    dirty = present(data, marks, lab, dt) || dirty;

    const w = Math.round(gl.domElement.width);
    const h = Math.round(gl.domElement.height);
    if (w !== l.w || h !== l.h) {
      l.w = w;
      l.h = h;
      pipeline.setSize(w, h);
      dirty = true;
    }
    camera.updateMatrixWorld();
    eye.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = !eye.matrix.equals(eye.inverse);
    if (moved) eye.inverse.copy(eye.matrix);
    if (!dirty && !moved) return;

    data.touch();
    const dpr = gl.getPixelRatio();
    u.uDpr.value = dpr;
    u.uPixels.value = (camera.projectionMatrix.elements[5] * h) / 2;
    controls?.getTarget(eye.target);
    const dist = camera.position.distanceTo(eye.target);
    u.uHaze.value.set(Math.max(0, dist - Math.min(dist * 0.35, 230)), 0.00165, 0, 0);
    backdrop.uniforms.uInverse.value = new Matrix4().copy(eye.matrix).invert();
    pipeline.render(scene, camera);
    if (!l.ready) {
      l.ready = true;
      onReady?.();
    }
  }, 1);
  return null;
}

/** Ease visibility and emphasis toward what the selection calls for. */
function present(data: SceneData, marks: InstancedBufferAttribute, lab: ReturnType<typeof useLab.getState>, dt: number): boolean {
  const { selection, hover, isolated, assets } = lab;
  const { display } = data;
  const c = assets!.circuit;
  const k = 1 - Math.exp(-dt * 9);
  let moving = false;
  const linked = new Set<number>();
  if (selection?.kind === 'cell') {
    for (const q of c.incoming[selection.id]) linked.add(c.connections[q].pre);
    for (const q of c.outgoing[selection.id]) linked.add(c.connections[q].post);
  }
  const m = marks.array as Float32Array;
  for (const cell of c.cells) {
    const i = cell.id;
    const chosen = selection ? (selection.kind === 'cell' ? selection.id === i : selection.pop === cell.pop) : false;
    const near = linked.has(i);
    const vis = !selection || chosen ? 1 : near ? (isolated ? 1 : 0.8) : isolated ? 0 : 0.24;
    const emph = Math.max(chosen ? 1 : 0, hover === i ? 0.55 : 0);
    const o = i * 4;
    for (const [at, goal] of [[o, vis], [o + 1, emph]] as const) {
      const d = goal - display[at];
      if (d === 0) continue;
      display[at] = Math.abs(d) < 0.004 ? goal : display[at] + d * k;
      moving = true;
    }
    const stim = data.frame.state[o + 3];
    const mark = [stim > 0 ? 0.35 + 0.65 * Math.min(1, stim / 400) : 0, selection?.kind === 'cell' && chosen ? 1 : 0, hover === i && !chosen ? 1 : 0];
    for (let j = 0; j < 3; j++) {
      if (m[o + j] !== mark[j]) {
        m[o + j] = mark[j];
        marks.needsUpdate = true;
        moving = true;
      }
    }
  }
  const u = data.uniforms;
  const focus = selection?.kind === 'cell' ? selection.id : -1;
  if (u.uFocus.value !== focus) {
    u.uFocus.value = focus;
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
