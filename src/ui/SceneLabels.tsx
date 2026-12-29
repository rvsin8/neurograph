'use client';

import { useEffect } from 'react';
import { Matrix4, Vector3 } from 'three';
import { FOV } from '../render/view.ts';
import { viewport } from '../render/viewport.ts';
import { LAYERS, POPULATIONS, SLICE } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { CH, FRAME_STEPS } from '../sim/recorder.ts';
import { useLab } from '../state/store.ts';
import { layout } from './camera.ts';
import { FONT, TEXT, usePainter, type Surface } from './canvas.ts';
import { num } from './format.ts';

const projection = new Matrix4();
const p = new Vector3();

interface Point {
  x: number;
  y: number;
  /** Distance in front of the camera */
  depth: number;
}

function project(x: number, y: number, z: number, w: number, h: number): Point {
  const e = viewport.camera!.matrixWorldInverse.elements;
  const depth = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
  p.set(x, y, z).applyMatrix4(projection);
  return { x: (p.x * 0.5 + 0.5) * w, y: (0.5 - p.y * 0.5) * h, depth };
}

/** Text legible over anything: a dark halo, then the glyphs. */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string): void {
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,13,16,0.78)';
  g.strokeText(text, x, y);
  g.fillStyle = colour;
  g.fillText(text, x, y);
}

/**
 * Annotations tied to the 3D view: cortical depth, a scale bar measured at the
 * point the camera looks at, and the name of the cell under the pointer.
 */
export function SceneLabels() {
  const { ref, paint } = usePainter(
    () => {
      const { camera } = viewport;
      const s = useLab.getState();
      const named = s.hover ?? (s.selection?.kind === 'cell' ? s.selection.id : null);
      const m = camera ? camera.matrixWorldInverse.elements : [];
      const q = camera ? camera.projectionMatrix.elements : [];
      return [s.labels, s.hover, s.selection, named === null ? 0 : s.playback?.view, s.revision, q[8], q[9], layout.insets, ...m];
    },
    draw,
  );
  // Painted right after the scene, so labels never trail the camera.
  useEffect(() => {
    viewport.afterFrame.add(paint);
    return () => {
      viewport.afterFrame.delete(paint);
    };
  }, [paint]);
  return <canvas ref={ref} className="scene-labels" aria-hidden="true" />;
}

function draw({ g, w, h }: Surface): void {
  const { camera, controls } = viewport;
  const { labels, assets, hover, selection } = useLab.getState();
  if (!camera || !controls || !assets) return;
  projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  if (labels) {
    ruler(g, w, h);
    scaleBar(g, w, h, controls.distance);
  }
  const chosen = selection?.kind === 'cell' ? selection.id : null;
  if (chosen !== null) nameCell(g, w, h, chosen, false);
  if (hover !== null && hover !== chosen) nameCell(g, w, h, hover, true);
}

/** Layer boundaries along whichever edge of the slice is leftmost on screen. */
function ruler(g: CanvasRenderingContext2D, w: number, h: number): void {
  const { insets, compact } = layout;
  const X = SLICE.width / 2 + 34;
  const Z = SLICE.thickness / 2 + 10;
  let edge: [number, number] | null = null;
  let best = Infinity;
  for (const x of [-X, X]) {
    for (const z of [-Z, Z]) {
      const q = project(x, -SLICE.depth / 2, z, w, h);
      if (q.depth > 40 && q.x < best) {
        best = q.x;
        edge = [x, z];
      }
    }
  }
  if (!edge) return;
  const at = (depth: number): Point => project(edge[0], -depth, edge[1], w, h);
  const top = at(0);
  const bottom = at(SLICE.depth);
  if (top.depth < 40 || bottom.depth < 40) return;
  // Seen from above, the edge shortens and its labels would collide.
  const length = Math.hypot(bottom.x - top.x, bottom.y - top.y);
  const free = h - insets.top - insets.bottom;
  // In close-ups the ruler would only cross the view.
  const alpha = Math.min(1, Math.max(0, (2.1 - length / free) / 0.5));
  if (length < 190 || alpha === 0 || free < 260) return;
  // Keep the ruler in the open part of the screen when the slice runs under a panel.
  const shift = Math.max(0, insets.left + 92 - Math.min(top.x, bottom.x));
  const line = (a: Point, b: Point): void => {
    g.beginPath();
    g.moveTo(a.x + shift, a.y);
    g.lineTo(b.x + shift, b.y);
    g.stroke();
  };
  // Stay clear of the title block, which sits above the left edge of the slice.
  const under = Math.min(top.x, bottom.x) + shift - 80 < 380;
  const ceiling = compact ? insets.top : insets.left === 0 && under ? 154 : 0;
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.rect(insets.left, ceiling, w - insets.left - insets.right, h - ceiling - insets.bottom);
  g.clip();
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(174,217,238,0.48)';
  line(top, bottom);
  g.font = `550 14px ${FONT}`;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  for (const l of LAYERS) {
    const a = at(l.top);
    const b = at(l.bottom);
    g.fillStyle = 'rgba(189,227,244,0.8)';
    for (const q of l.bottom === SLICE.depth ? [a, b] : [a]) g.fillRect(Math.round(q.x + shift) - 5, Math.round(q.y), 11, 1);
    if (Math.abs(b.y - a.y) < 17) continue;
    write(g, `Layer ${l.name.slice(1)}`, (a.x + b.x) / 2 + shift - 12, (a.y + b.y) / 2, TEXT.primary);
  }
  g.restore();
}

const BARS = [5, 10, 20, 50, 100, 200, 500];

function scaleBar(g: CanvasRenderingContext2D, w: number, h: number, distance: number): void {
  const { insets } = layout;
  const perUnit = h / (2 * Math.tan((FOV * Math.PI) / 360) * distance);
  const size = BARS.find((b) => b * perUnit > 56) ?? BARS[BARS.length - 1];
  const px = size * perUnit;
  const right = w - insets.right - 28;
  const y = h - insets.bottom - 14;
  if (right - px < insets.left + 20) return;
  g.fillStyle = TEXT.primary;
  g.fillRect(right - px, y, px, 1.5);
  g.fillRect(right - px, y - 4, 1.5, 5.5);
  g.fillRect(right - 1.5, y - 4, 1.5, 5.5);
  g.font = `13px ${FONT}`;
  g.textAlign = 'right';
  g.textBaseline = 'alphabetic';
  write(g, `${size} µm`, right, y - 9, TEXT.primary);
}

function nameCell(g: CanvasRenderingContext2D, w: number, h: number, id: number, detail: boolean): void {
  const { assets, session, playback } = useLab.getState();
  if (!assets || !session || !playback) return;
  const c = assets.circuit.cells[id];
  const q = project(c.soma.x, c.soma.y, c.soma.z, w, h);
  if (q.depth < 20) return;
  const perUnit = h / (2 * Math.tan((FOV * Math.PI) / 360) * q.depth);
  const r = Math.max(c.radius * 1.7 * perUnit, 9) + 9;
  if (r > h * 0.4) return;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `600 14px ${FONT}`;
  write(g, c.label, q.x + r, q.y - (detail ? 9 : 0), TEXT.primary);
  if (!detail) return;
  const f = Math.min(session.rec.frameCount - 1, Math.max(session.rec.firstFrame, Math.floor(playback.view / FRAME_STEPS)));
  const k = session.rec.spikesUpTo(id, playback.view);
  const last = k > 0 ? (playback.view - session.rec.byCell[id][k - 1]) * DT : Infinity;
  g.font = `13px ${FONT}`;
  write(g, `${POPULATIONS[c.pop].name}, ${last < 2 ? 'firing' : `${num(session.rec.sample(id, CH.v, f), 0)} mV`}`, q.x + r, q.y + 9, TEXT.secondary);
}
