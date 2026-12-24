import type { CameraControlsImpl } from '@react-three/drei';
import type { PerspectiveCamera } from 'three';
import { posePosition, type Pose } from './view.ts';

/** Live handles to the 3D view, for interface controls that move the camera. */
export const viewport: { controls: CameraControlsImpl | null; camera: PerspectiveCamera | null } = { controls: null, camera: null };

export function goTo(p: Pose, animate = true): void {
  void viewport.controls?.setLookAt(...posePosition(p), ...p.target, animate);
}
