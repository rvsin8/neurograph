'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { INK } from '../render/palette.ts';
import { LAYERS, POP_INDEX, POPULATIONS } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { EXPERIMENTS } from '../sim/experiments.ts';
import { ms, rateTrace } from '../sim/metrics.ts';
import { FRAME_STEPS, type Recorder } from '../sim/recorder.ts';
import { useLab } from '../state/store.ts';
import { FONT, niceMax, TEXT, useCanvas, type Surface } from './canvas.ts';

const FREE_SPAN = 5000;
const LANE = 11;
const AXIS = 19;
const ROWS = POPULATIONS.reduce((s, p) => s + p.count, 0);

/** Layers that hold cells, with the raster rows they occupy. */
export const BANDS = LAYERS.map((l) => {
  const pops = POPULATIONS.map((p, i) => ({ p, i })).filter((q) => q.p.layer === l.name);
  const before = POPULATIONS.slice(0, pops[0]?.i ?? 0).reduce((s, p) => s + p.count, 0);
  return { name: l.name, pops: pops.map((q) => q.i), first: before, count: pops.reduce((s, q) => s + q.p.count, 0) };
}).filter((b) => b.count > 0);

const EXCITATORY: Record<string, number> = { 'L2/3': POP_INDEX.L23E, L4: POP_INDEX.L4E, L5: POP_INDEX.L5E };

/** The strip of time on screen. It follows the playhead and otherwise stays put. */
function useWindow() {
  const start = useRef(0);
  return (): { a: number; span: number } => {
    const { session, playback, experiment } = useLab.getState();
    const span = experiment ? ms(EXPERIMENTS[experiment].duration) : FREE_SPAN;
    if (!session || !playback) return { a: 0, span };
    if (playback.view > start.current + span) start.current = playback.view - span;
    if (playback.view < start.current) start.current = playback.view;
    start.current = Math.max(session.tail, Math.min(start.current, Math.max(session.tail, Math.max(session.head, span) - span)));
    return { a: start.current, span };
  };
}

export function Timeline() {
  const ready = useLab((s) => s.status === 'ready');
  const live = useLab((s) => s.live);
  const playing = useLab((s) => s.playing);
  const selection = useLab((s) => s.selection);
  const mode = useLab((s) => s.timeline);
  const range = useWindow();
  const pan = useRef(0);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const canvas = useCanvas(
    () => {
      const s = useLab.getState();
      const { a, span } = range();
      return [s.playback?.view, s.session?.head, s.revision, s.timeline, s.compare, s.selection, a, span, hover.current?.x, pan.current];
    },
    (surface) => draw(surface, range(), hover.current?.x ?? null),
  );

  const stepAt = (e: PointerEvent): { step: number; x: number; y: number; h: number } => {
    const r = e.currentTarget.getBoundingClientRect();
    const { a, span } = range();
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    return { step: a + (x / r.width) * span, x, y: e.clientY - r.top, h: r.height };
  };

  const describe = (e: PointerEvent): void => {
    const { session, assets, timeline } = useLab.getState();
    if (!session || !assets) return;
    const { step, x, y, h } = stepAt(e);
    hover.current = { x, y };
    const row = Math.floor(((y - LANE) / (h - LANE - AXIS)) * ROWS);
    const cell = timeline === 'spikes' && row >= 0 && row < ROWS ? `  ${assets.circuit.cells[row].label}` : '';
    setTip({ x, text: `${(step * DT).toFixed(1)} ms${cell}` });
  };

  const keys = (e: KeyboardEvent): void => {
    const { playback, session, seek } = useLab.getState();
    if (!playback || !session) return;
    const by: Record<string, number> = { ArrowLeft: -10, ArrowRight: 10, PageDown: -250, PageUp: 250 };
    if (e.key in by) seek(Math.round(playback.view) + by[e.key]);
    else if (e.key === 'Home') seek(session.tail);
    else if (e.key === 'End') seek(session.head);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const s = useLab.getState();
  const now = (s.playback?.time ?? 0).toFixed(1);
  const chosen = selection?.kind === 'population' ? selection.pop : null;

  return (
    <div className="timeline" ref={box}>
      <div className="timeline-gutter">
        {BANDS.map((b) => (
          <button
            key={b.name}
            type="button"
            style={{ flexGrow: mode === 'spikes' ? b.count : 1 }}
            aria-pressed={chosen === EXCITATORY[b.name]}
            onClick={() => useLab.getState().select({ kind: 'population', pop: EXCITATORY[b.name] })}
            title={`Inspect ${POPULATIONS[EXCITATORY[b.name]].name} cells`}
          >
            Layer {b.name.slice(1)}
          </button>
        ))}
      </div>
      <div
        className="timeline-plot"
        role="slider"
        tabIndex={ready ? 0 : -1}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={Math.round((s.session?.head ?? 0) * DT)}
        aria-valuenow={Math.round(Number(now))}
        aria-valuetext={`${now} milliseconds${playing ? ', running' : live ? '' : ', recorded'}`}
        onKeyDown={keys}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          useLab.getState().seek(Math.round(stepAt(e).step));
          describe(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) useLab.getState().seek(Math.round(stepAt(e).step));
          describe(e);
        }}
        onPointerLeave={() => {
          hover.current = null;
          setTip(null);
        }}
        onWheel={(e: WheelEvent) => {
          const { playback, seek } = useLab.getState();
          const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
          if (d && playback && !playback.playing) seek(Math.round(playback.view + d * 2));
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {tip && (
          <span className="timeline-tip" style={{ left: tip.x }}>
            {tip.text}
          </span>
        )}
      </div>
    </div>
  );
}

function draw({ g, w, h }: Surface, { a, span }: { a: number; span: number }, cursor: number | null): void {
  const { session, playback, assets, timeline, selection } = useLab.getState();
  if (!session || !playback || !assets) return;
  const { circuit } = assets;
  const b = a + span;
  const X = (step: number): number => ((step - a) / span) * w;
  const top = LANE;
  const bottom = h - AXIS;
  const rowH = (bottom - top) / ROWS;
  const viewX = X(playback.view);

  // Selected rows.
  if (selection && timeline === 'spikes') {
    const [first, count] = selection.kind === 'cell' ? [selection.id, 1] : [circuit.popStart[selection.pop], POPULATIONS[selection.pop].count];
    g.fillStyle = 'rgba(236,232,223,0.09)';
    const y = top + first * rowH;
    g.fillRect(0, y - (count === 1 ? 1 : 0), w, Math.max(3, count * rowH));
  }

  // Layer boundaries.
  g.fillStyle = TEXT.hair;
  BANDS.forEach((band, i) => {
    const y = timeline === 'spikes' ? top + band.first * rowH : top + ((bottom - top) * i) / BANDS.length;
    g.fillRect(0, Math.round(y), w, 1);
  });

  // Injected current: a bar in the lane above and a faint column through the plot.
  for (const iv of session.stimuli()) {
    const x0 = Math.max(0, X(iv.at));
    const x1 = Math.min(w, X(iv.at + iv.duration));
    if (x1 <= 0 || x0 >= w) continue;
    const applied = iv.at <= session.head;
    g.fillStyle = 'rgba(236,232,223,0.065)';
    g.fillRect(x0, top, x1 - x0, bottom - top);
    g.fillStyle = INK.stimulus;
    g.globalAlpha = applied ? 1 : 0.45;
    // Current that silences is drawn hollow.
    if (iv.amplitude > 0) g.fillRect(x0, 2, Math.max(2, x1 - x0), 4);
    else {
      g.strokeStyle = INK.stimulus;
      g.lineWidth = 1;
      g.strokeRect(x0 + 0.5, 2.5, Math.max(1, x1 - x0 - 1), 3);
    }
    g.globalAlpha = 1;
  }
  // Changes to the wiring.
  for (const iv of [...session.log, ...session.pending]) {
    if (iv.kind === 'stimulus' || iv.at < a || iv.at > b) continue;
    const x = X(iv.at);
    g.fillStyle = INK.stimulus;
    g.beginPath();
    g.moveTo(x, 8);
    g.lineTo(x + 4, 1);
    g.lineTo(x - 4, 1);
    g.fill();
    g.globalAlpha = 0.4;
    for (let y = top; y < bottom; y += 5) g.fillRect(x - 0.5, y, 1, 2.5);
    g.globalAlpha = 1;
  }

  if (timeline === 'spikes') {
    const { rec } = session;
    const tick = Math.max(4, rowH);
    const wide = 2.5;
    for (let k = rec.logIndex(Math.floor(a)); k < rec.spikeStep.length && rec.spikeStep[k] <= b; k++) {
      const c = circuit.cells[rec.spikeCell[k]];
      const x = X(rec.spikeStep[k]);
      g.fillStyle = c.sign > 0 ? INK.excitatory : INK.inhibitory;
      g.globalAlpha = rec.spikeStep[k] <= playback.view ? 1 : 0.38;
      g.fillRect(x - wide / 2, top + c.id * rowH - (tick - rowH) / 2, wide, tick);
    }
    g.globalAlpha = 1;
  } else {
    drawRates(g, w, X, a, b, top, bottom);
  }

  // Beyond the newest computed state there is nothing to show.
  const headX = X(session.head);

  // Axis.
  g.font = `500 13px ${FONT}`;
  g.textBaseline = 'alphabetic';
  g.fillStyle = TEXT.faint;
  g.fillRect(0, bottom, w, 1);
  g.fillStyle = 'rgba(236,232,223,0.5)';
  if (headX > 0) g.fillRect(Math.max(0, X(session.tail)), bottom, Math.min(w, headX) - Math.max(0, X(session.tail)), 1);
  const every = span * DT > 320 ? 100 : 50;
  // Reserve the last tick and its unit first. Measure the actual digits so
  // long free runs and narrow screens cannot fuse adjacent time labels.
  const lastTick = Math.floor((b * DT + 1e-6) / every) * every;
  let available = w;
  g.textAlign = 'left';
  for (let t = lastTick; t >= a * DT - 1e-6; t -= every) {
    const x = X(t / DT);
    g.fillStyle = 'rgba(236,232,223,0.35)';
    g.fillRect(Math.min(w - 1, Math.round(x)), bottom, 1, 4);
    g.fillStyle = TEXT.secondary;
    const label = t === lastTick ? `${t} ms` : String(t);
    const width = g.measureText(label).width;
    const anchor = x < 14 ? x : x > w - 24 ? x - width : x - width / 2;
    const left = Math.max(0, Math.min(w - width, anchor));
    if (left + width > available + 0.01) continue;
    g.fillText(label, left, h - 3);
    available = left - 8;
  }

  if (cursor !== null) {
    g.fillStyle = 'rgba(236,232,223,0.3)';
    g.fillRect(Math.round(cursor), top, 1, bottom - top);
  }
  // Match the backward-looking counter. Only shade recorded time.
  const startX = X(Math.max(session.tail, playback.view - Math.round(5 / DT)));
  g.fillStyle = 'rgba(117,230,238,0.09)';
  g.fillRect(startX, top, viewX - startX, bottom - top);
  g.fillStyle = '#75e6ee';
  g.beginPath();
  g.moveTo(viewX - 5, 0);
  g.lineTo(viewX + 5, 0);
  g.lineTo(viewX, 6);
  g.fill();
  g.fillRect(Math.min(w - 1.5, Math.max(0, viewX - 0.75)), 0, 1.5, bottom);
}

/** Smoothed firing rates, one strip per layer, all on the same scale. */
function drawRates(g: CanvasRenderingContext2D, w: number, X: (s: number) => number, a: number, b: number, top: number, bottom: number): void {
  const { session, assets, compare } = useLab.getState();
  if (!session || !assets) return;
  const f0 = Math.max(session.rec.firstFrame, Math.floor(a / FRAME_STEPS));
  const last = (r: Recorder): number => Math.min(r.frameCount - 1, Math.ceil(b / FRAME_STEPS));
  const strips = BANDS.map((band) => {
    const of = (r: Recorder, sign: 1 | -1): Float64Array => {
      const ids = assets.circuit.cells.filter((c) => band.pops.includes(c.pop) && c.sign === sign).map((c) => c.id);
      return rateTrace(r, ids, f0, last(r));
    };
    return {
      exc: of(session.rec, 1),
      inh: of(session.rec, -1),
      twin: compare ? [of(session.ctl, 1), of(session.ctl, -1)] : [],
    };
  });
  let peak = 40;
  for (const s of strips) for (const q of [s.exc, s.inh, ...s.twin]) for (const v of q) if (v > peak) peak = v;
  const max = niceMax(peak);
  const height = (bottom - top) / BANDS.length;
  strips.forEach((s, i) => {
    const base = top + (i + 1) * height;
    const line = (q: Float64Array, colour: string, width: number): void => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.lineJoin = 'round';
      g.beginPath();
      q.forEach((v, k) => {
        const x = X((f0 + k) * FRAME_STEPS);
        const y = base - (v / max) * (height - 5);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
    };
    for (const q of s.twin) line(q, INK.control, 1);
    line(s.inh, INK.inhibitory, 1.6);
    line(s.exc, INK.excitatory, 1.8);
  });
  g.font = `500 13px ${FONT}`;
  g.fillStyle = TEXT.secondary;
  g.textAlign = 'right';
  g.textBaseline = 'top';
  g.fillText(`${max} Hz`, w - 4, top + 3);
}
