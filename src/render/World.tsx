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
import { present, visibleCells } from './present.ts';
import { RenderScale, withinBudget, type Quality } from './quality.ts';
import { FOV, fitDistance, overview, posePosition, type Insets } from './view.ts';
import { viewport } from './viewport.ts';
import { wiringGeometry } from './wiring.ts';

export interface WorldProps {
  insets: Insets;
  quality: Quality;
  /** Skip camera flourishes */
  still: boolean;
  onReady?: () => void;
  onLost?: () => void;
}

export default function World({ insets, quality, still, onReady, onLost }: WorldProps) {
  const assets = useLab((s) => s.assets);
  return (
    <Canvas
      className="world"
      dpr={[1, quality.maxDpr]}
      flat
      linear
      gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: FOV, near: 6, far: 9000 }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          // Unmounting loses the context on purpose; only report real losses.
          if (gl.domElement.isConnected) onLost?.();
        });
      }}
    >
      {assets && <Tissue key={assets.circuit.seed} assets={assets} insets={insets} quality={quality} still={still} onReady={onReady} />}
    </Canvas>
  );
}

function Tissue({ assets, insets, quality, still, onReady }: { assets: Assets } & Omit<WorldProps, 'onLost'>) {
  const { circuit, geometry } = assets;
  const data = useMemo(() => new SceneData(circuit), [circuit]);
  const materials = useMemo(() => createMaterials(data.uniforms), [data]);
  const meshes = useMemo(() => createMeshes(circuit, geometry, quality.bouton), [circuit, geometry, quality.bouton]);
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
      <Rig insets={insets} still={still} />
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
        quality={quality}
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

const SMOOTH = 0.32;

/** Camera: damped orbit, bounded so the tissue cannot be lost. */
function Rig({ insets, still }: { insets: Insets; still: boolean }) {
  const ref = useRef<CameraControlsImpl>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const shift = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.mouseButtons.wheel = 16; // dolly
    const p = overview(size.width, size.height, insets);
    void c.setLookAt(...posePosition(p), ...p.target, false);
    if (still) return;
    // Settle into the opening view from a little further out.
    void c.setLookAt(...posePosition({ ...p, yaw: p.yaw + 15, pitch: p.pitch + 7, distance: p.distance * 1.24 }), ...p.target, false);
    c.smoothTime = 1.15;
    void c.setLookAt(...posePosition(p), ...p.target, true);
    const calm = (): void => {
      c.smoothTime = SMOOTH;
    };
    c.addEventListener('controlstart', calm);
    const timer = setTimeout(calm, 5000);
    return () => {
      clearTimeout(timer);
      c.removeEventListener('controlstart', calm);
      calm();
    };
    // Runs once per circuit. Later changes of size or layout must not move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const s = (shift.current ??= { x: tx, y: ty });
    const k = still ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 7);
    s.x += (tx - s.x) * k;
    s.y += (ty - s.y) * k;
    if (Math.abs(tx - s.x) < 0.05) s.x = tx;
    if (Math.abs(ty - s.y) < 0.05) s.y = ty;
    camera.setViewOffset(size.width, size.height, -s.x, -s.y, size.width, size.height);
  }, -1);

  return <CameraControls ref={ref} makeDefault smoothTime={SMOOTH} draggingSmoothTime={0.1} minDistance={70} maxDistance={4200} minPolarAngle={0.4} maxPolarAngle={2.6} />;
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
      const lab = useLab.getState();
      const shown = lab.isolated ? visibleCells(lab) : null;
      return picker.at(e.clientX - r.left, e.clientY - r.top, r.width, r.height, camera, (id) => !shown || shown.has(id), slop);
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
  quality: Quality;
  onReady?: () => void;
}

/** Copies recorded state to the GPU and draws. Runs last in every frame. */
function Output({ data, boutonScale, marks, backdrop, quality, onReady }: OutputProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const { samples, adaptive, maxPixels } = quality;
  const pipeline = useMemo(() => new Pipeline(gl, samples), [gl, samples]);
  const scale = useMemo(() => new RenderScale(), []);
  const last = useRef({ view: -1, revision: -1, epoch: -1, ready: false, drawn: false, w: 0, h: 0 });
  const eye = useMemo(() => ({ now: new Matrix4(), before: new Matrix4(), inverse: new Matrix4(), target: new Vector3() }), []);

  useEffect(() => () => pipeline.dispose(), [pipeline]);
  useEffect(() => {
    // One frame is several passes: count them together.
    gl.info.autoReset = false;
    viewport.renderer = gl;
    return () => {
      viewport.renderer = null;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const lab = useLab.getState();
    const { session, playback, assets } = lab;
    if (!session || !playback || !assets) return;
    const l = last.current;
    const u = data.uniforms;
    let dirty = false;

    if (playback.view !== l.view || lab.revision !== l.revision) {
      encodeFrame(session.rec, playback.view, data.frame);
      const epoch = session.weightsAt(playback.view);
      if (epoch.step !== l.epoch || lab.revision !== l.revision) {
        l.epoch = epoch.step;
        (boutonScale.array as Float32Array).set(epoch.scale);
        boutonScale.needsUpdate = true;
      }
      l.view = playback.view;
      l.revision = lab.revision;
      dirty = true;
    }
    dirty = present(data, marks.array as Float32Array, lab, Math.min(delta, 0.1)) || dirty;
    if (dirty) marks.needsUpdate = true;

    if (adaptive && l.drawn) scale.sample(delta * 1000);
    const full = gl.domElement;
    const share = scale.value * withinBudget(full.width, full.height, maxPixels);
    const w = Math.max(2, Math.round(full.width * share));
    const h = Math.max(2, Math.round(full.height * share));
    if (w !== l.w || h !== l.h) {
      l.w = w;
      l.h = h;
      pipeline.setSize(w, h);
      dirty = true;
    }
    camera.updateMatrixWorld();
    eye.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = !eye.now.equals(eye.before);
    l.drawn = dirty || moved;
    if (l.drawn) {
      eye.before.copy(eye.now);
      data.touch();
      u.uDpr.value = gl.getPixelRatio() * share;
      u.uPixels.value = (camera.projectionMatrix.elements[5] * h) / 2;
      controls?.getTarget(eye.target);
      const dist = camera.position.distanceTo(eye.target);
      u.uHaze.value.set(Math.max(0, dist - Math.min(dist * 0.35, 230)), 0.00165, 0, 0);
      backdrop.uniforms.uInverse.value = eye.inverse.copy(eye.now).invert();
      gl.info.reset();
      pipeline.render(scene, camera);
      viewport.drawn++;
      viewport.scale = share;
      viewport.targets = pipeline.memory;
      if (!l.ready) {
        l.ready = true;
        onReady?.();
      }
    }
    for (const f of viewport.afterFrame) f();
  }, 1);
  return null;
}
