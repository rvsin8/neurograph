import type { CameraControlsImpl } from '@react-three/drei';
import type { PerspectiveCamera, WebGLRenderer } from 'three';
import { posePosition, type Pose } from './view.ts';

interface Viewport {
  controls: CameraControlsImpl | null;
  camera: PerspectiveCamera | null;
  renderer: WebGLRenderer | null;
  /** Frames actually drawn. Stands still while nothing on screen changes. */
  drawn: number;
  /** Internal resolution in use, per side, as a share of the full one */
  scale: number;
  /** GPU memory held by render targets, bytes */
  targets: number;
  /** Called after every frame of the 3D view, with the camera it was drawn from */
  readonly afterFrame: Set<() => void>;
}

/** Live handles to the 3D view, for interface code that moves or annotates it. */
export const viewport: Viewport = { controls: null, camera: null, renderer: null, drawn: 0, scale: 1, targets: 0, afterFrame: new Set() };

export function goTo(p: Pose, animate = true): void {
  void viewport.controls?.setLookAt(...posePosition(p), ...p.target, animate);
}
