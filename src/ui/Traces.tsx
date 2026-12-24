'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { INK } from '../render/palette.ts';
import { POPULATIONS } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { rateTrace } from '../sim/metrics.ts';
import { CH, FRAME_STEPS, type Recorder } from '../sim/recorder.ts';
import { useLab } from '../state/store.ts';
import { FONT, niceMax, TEXT, useCanvas, type Surface } from './canvas.ts';
import { num } from './format.ts';

/** Traces show this much time up to the playhead, in steps (120 ms). */
const SPAN = 1200;
/** Room for the numbers of the scale, up to four digits or a sign and three */
const LEFT = 34;

const windowAt = (view: number): number => Math.max(0, view - SPAN);

interface Row {
  title: string;
  unit: string;
  height: number;
  min: number;
  max: number;
  /** Values marked on the axis */
  marks: number[];
  /** Horizontal reference line */
  rule?: { at: number; label: string };
  lines: { colour: string; width: number; read: (frame: number) => number; under?: boolean }[];
}

const GAP = 22;

function drawRows({ g, w }: Surface, rows: Row[], rec: Recorder, view: number, cursor: number | null): void {
  const a = windowAt(view);
  const f0 = Math.max(rec.firstFrame, Math.floor(a / FRAME_STEPS));
  const f1 = Math.min(rec.frameCount - 1, Math.floor(view / FRAME_STEPS));
  const left = LEFT;
  const X = (step: number): number => left + ((step - a) / SPAN) * (w - left);
  let y = 0;
  g.font = `12px ${FONT}`;
  for (const r of rows) {
    const top = y + GAP;
    const base = top + r.height;
    const Y = (v: number): number => base - ((Math.min(r.max, Math.max(r.min, v)) - r.min) / (r.max - r.min)) * r.height;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = TEXT.secondary;
    g.fillText(`${r.title}, ${r.unit}`, left, top - 7);
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const m of r.marks) {
      g.fillStyle = TEXT.hair;
      g.fillRect(left, Math.round(Y(m)) - 0.5, w - left, 1);
      g.fillStyle = TEXT.secondary;
      g.fillText(num(m, 0), left - 5, Y(m));
    }
    if (r.rule) {
      g.fillStyle = TEXT.faint;
      for (let x = left; x < w; x += 6) g.fillRect(x, Math.round(Y(r.rule.at)) - 0.5, 3, 1);
      g.textAlign = 'right';
      g.textBaseline = 'bottom';
      g.fillStyle = TEXT.secondary;
      g.fillText(r.rule.label, w, Y(r.rule.at) - 1);
    }
    for (const l of [...r.lines].sort((p, q) => Number(q.under ?? false) - Number(p.under ?? false))) {
      g.strokeStyle = l.colour;
      g.lineWidth = l.width;
      g.lineJoin = 'round';
      g.beginPath();
      for (let f = f0; f <= f1; f++) {
        const x = X(f * FRAME_STEPS);
        if (f === f0) g.moveTo(x, Y(l.read(f)));
        else g.lineTo(x, Y(l.read(f)));
      }
      g.stroke();
    }
    y = base;
  }
  if (cursor !== null && cursor > left) {
    g.fillStyle = 'rgba(236,232,223,0.35)';
    g.fillRect(Math.round(cursor), GAP, 1, y - GAP);
  }
}

const heightOf = (heights: number[]): number => heights.reduce((s, h) => s + h + GAP, 0) + 8;

function Plot({ heights, label, build, describe }: { heights: number[]; label: string; build: () => Row[]; describe: (frame: number) => string }) {
  const cursor = useRef<number | null>(null);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const ref = useCanvas(
    () => {
      const s = useLab.getState();
      return [s.playback?.view, s.revision, s.compare, s.selection, cursor.current];
    },
    (surface) => {
      const { session, playback } = useLab.getState();
      if (session && playback) drawRows(surface, build(), session.rec, playback.view, cursor.current);
    },
  );
  const move = (e: PointerEvent<HTMLDivElement>): void => {
    const { session, playback } = useLab.getState();
    if (!session || !playback) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const step = windowAt(playback.view) + ((x - LEFT) / (r.width - LEFT)) * SPAN;
    const frame = Math.round(step / FRAME_STEPS);
    if (x < LEFT || step > playback.view || frame < session.rec.firstFrame || frame >= session.rec.frameCount) {
      cursor.current = null;
      setTip(null);
      return;
    }
    cursor.current = x;
    setTip({ x, text: `${(frame * FRAME_STEPS * DT).toFixed(1)} ms   ${describe(frame)}` });
  };
  return (
    <div
      className="trace"
      onPointerMove={move}
      onPointerLeave={() => {
        cursor.current = null;
        setTip(null);
      }}
    >
      <canvas ref={ref} style={{ height: heightOf(heights) }} role="img" aria-label={label} />
      <p className="trace-tip" aria-hidden="true">
        {tip?.text ?? '\u00a0'}
      </p>
    </div>
  );
}

const CELL_HEIGHTS = [84, 46, 24];

export function CellTraces({ id }: { id: number }) {
  const build = (): Row[] => {
    const { session, playback, compare, assets } = useLab.getState();
    if (!session || !playback || !assets) return [];
    const { rec, ctl } = session;
    const f0 = Math.max(rec.firstFrame, Math.floor(windowAt(playback.view) / FRAME_STEPS));
    const f1 = Math.min(rec.frameCount - 1, Math.floor(playback.view / FRAME_STEPS));
    let g = 4;
    let i = 0;
    let down = 0;
    for (let f = f0; f <= f1; f++) {
      g = Math.max(g, rec.sample(id, CH.gE, f), rec.sample(id, CH.gI, f));
      i = Math.max(i, rec.sample(id, CH.stim, f));
      down = Math.min(down, rec.sample(id, CH.stim, f));
    }
    const top = i > 0 || down === 0 ? niceMax(Math.max(100, i)) : 0;
    const bottom = down < 0 ? -niceMax(-down) : 0;
    const c = assets.circuit.cells[id];
    const colour = c.sign > 0 ? INK.excitatory : INK.inhibitory;
    return [
      {
        title: 'Membrane potential',
        unit: 'mV',
        height: CELL_HEIGHTS[0],
        min: -92,
        max: 52,
        marks: [-80, -40, 0, 40],
        lines: [
          { colour, width: 1.6, read: (f) => rec.sample(id, CH.v, f) },
          ...(compare ? [{ colour: INK.control, width: 1, under: true, read: (f: number) => ctl.sample(id, CH.v, f) }] : []),
        ],
      },
      {
        title: 'Synaptic conductance',
        unit: 'nS',
        height: CELL_HEIGHTS[1],
        min: 0,
        max: niceMax(g),
        marks: [0, niceMax(g)],
        lines: [
          { colour: INK.excitatory, width: 1.5, read: (f) => rec.sample(id, CH.gE, f) },
          { colour: INK.inhibitory, width: 1.5, read: (f) => rec.sample(id, CH.gI, f) },
        ],
      },
      {
        title: 'Injected current',
        unit: 'pA',
        height: CELL_HEIGHTS[2],
        min: bottom,
        max: top,
        marks: bottom < 0 && top > 0 ? [bottom, 0, top] : [bottom, top],
        lines: [{ colour: INK.stimulus, width: 1.5, read: (f) => rec.sample(id, CH.stim, f) }],
      },
    ];
  };
  return (
    <Plot
      heights={CELL_HEIGHTS}
      label="Membrane potential, synaptic conductance and injected current over the last 120 milliseconds"
      build={build}
      describe={(f) => {
        const rec = useLab.getState().session!.rec;
        return `${num(rec.sample(id, CH.v, f))} mV   gE ${num(rec.sample(id, CH.gE, f))}   gI ${num(rec.sample(id, CH.gI, f))} nS`;
      }}
    />
  );
}

const POP_HEIGHTS = [72, 58];

export function PopulationTraces({ pop }: { pop: number }) {
  const members = (): number[] => {
    const { assets } = useLab.getState();
    return assets ? assets.circuit.cells.filter((c) => c.pop === pop).map((c) => c.id) : [];
  };
  const mean = (rec: Recorder, ids: number[], f: number): number => ids.reduce((s, id) => s + rec.sample(id, CH.v, f), 0) / ids.length;
  const build = (): Row[] => {
    const { session, playback, compare } = useLab.getState();
    if (!session || !playback) return [];
    const { rec, ctl } = session;
    const ids = members();
    const colour = POPULATIONS[pop].sign > 0 ? INK.excitatory : INK.inhibitory;
    const f0 = Math.max(rec.firstFrame, Math.floor(windowAt(playback.view) / FRAME_STEPS));
    const f1 = Math.min(rec.frameCount - 1, Math.floor(playback.view / FRAME_STEPS));
    const test = rateTrace(rec, ids, f0, f1);
    const twin = compare ? rateTrace(ctl, ids, f0, f1) : null;
    let top = 40;
    for (const v of test) if (v > top) top = v;
    for (const v of twin ?? []) if (v > top) top = v;
    return [
      {
        title: 'Firing rate',
        unit: 'Hz per cell',
        height: POP_HEIGHTS[0],
        min: 0,
        max: niceMax(top),
        marks: [0, niceMax(top)],
        lines: [
          { colour, width: 1.6, read: (f) => test[f - f0] },
          ...(twin ? [{ colour: INK.control, width: 1, under: true, read: (f: number) => twin[f - f0] }] : []),
        ],
      },
      {
        title: 'Mean membrane potential',
        unit: 'mV',
        height: POP_HEIGHTS[1],
        min: -80,
        max: -30,
        marks: [-80, -60, -40],
        lines: [
          { colour, width: 1.6, read: (f) => mean(rec, ids, f) },
          ...(compare ? [{ colour: INK.control, width: 1, under: true, read: (f: number) => mean(ctl, ids, f) }] : []),
        ],
      },
    ];
  };
  return (
    <Plot
      heights={POP_HEIGHTS}
      label="Population firing rate and mean membrane potential over the last 120 milliseconds"
      build={build}
      describe={(f) => {
        const rec = useLab.getState().session!.rec;
        const ids = members();
        return `${rateTrace(rec, ids, f, f)[0].toFixed(0)} Hz   ${num(mean(rec, ids, f))} mV`;
      }}
    />
  );
}

/** Names the lines in the trace plots. */
export function TraceKey({ sign, conductance }: { sign: 1 | -1; conductance: boolean }) {
  const compare = useLab((s) => s.compare);
  return (
    <ul className="legend">
      {conductance ? (
        <>
          <li>
            <i className="swatch-line excitatory" />
            Excitation
          </li>
          <li>
            <i className="swatch-line inhibitory" />
            Inhibition
          </li>
        </>
      ) : (
        <li>
          <i className={`swatch-line ${sign > 0 ? 'excitatory' : 'inhibitory'}`} />
          This circuit
        </li>
      )}
      {compare && (
        <li>
          <i className="swatch-line control" />
          Control circuit
        </li>
      )}
    </ul>
  );
}
