import type { CameraControlsImpl } from '@react-three/drei';
import type { PerspectiveCamera } from 'three';
import { posePosition, type Pose } from './view.ts';

interface Viewport {
  controls: CameraControlsImpl | null;
  camera: PerspectiveCamera | null;
  /** Called after every frame of the 3D view, with the camera it was drawn from */
  readonly afterFrame: Set<() => void>;
}

/** Live handles to the 3D view, for interface code that moves or annotates it. */
export const viewport: Viewport = { controls: null, camera: null, afterFrame: new Set() };

export function goTo(p: Pose, animate = true): void {
  void viewport.controls?.setLookAt(...posePosition(p), ...p.target, animate);
}
