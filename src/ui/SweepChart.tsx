'use client';

import { useState, type PointerEvent } from 'react';
import { INK } from '../render/palette.ts';
import { POPULATIONS } from '../sim/cells.ts';
import { EXPERIMENTS, type ExperimentId, type ReplicateRow, type SweepPoint } from '../sim/experiments.ts';
import { SWEEP_REPEATS, useLab } from '../state/store.ts';
import { niceMax } from './canvas.ts';
import { num, signed } from './format.ts';

const W = 300;
const H = 50;
const PAD = 6;
/** Right end of the curves. The scale stands beyond it. */
const END = 262;

/** Colour follows the sign of the cells; measures that belong to no cell type stay neutral. */
const colourOf = (label: string): string => {
  const p = POPULATIONS.find((q) => q.name === label);
  if (p) return p.sign > 0 ? INK.excitatory : INK.inhibitory;
  if (/inhibitory/i.test(label)) return INK.inhibitory;
  return /excitatory/i.test(label) ? INK.excitatory : INK.stimulus;
};

/** Lower and upper end of a scale that holds zero and all intervals, and the values to label. */
function scale(rows: ReplicateRow[]): { lo: number; hi: number; ticks: number[] } {
  const low = Math.min(0, ...rows.map((q) => q.diff - q.ci));
  const high = Math.max(0, ...rows.map((q) => q.diff + q.ci));
  if (low === high) return { lo: -1, hi: 1, ticks: [0] };
  const size = Math.max(high, -low);
  // Label an end only if it lies clear of the zero line.
  const up = high > size / 3 ? niceMax(high) : 0;
  const down = -low > size / 3 ? -niceMax(-low) : 0;
  return { lo: Math.min(low, down), hi: Math.max(high, up), ticks: [...new Set([up, 0, down])] };
}

/**
 * One small plot per measure: its difference from the control, with the 95%
 * interval, over the values of the swept parameter. Rates share one scale, so
 * that a small effect looks small. The cells that receive the current directly
 * have a scale of their own, or nothing else could be seen beside them.
 */
export function SweepChart({ id, points }: { id: ExperimentId; points: SweepPoint[] }) {
  const param = EXPERIMENTS[id].params[0];
  const current = useLab((s) => s.values[id][param.key]);
  const [picked, setPicked] = useState<number | null>(null);
  const from = points[0].value;
  const to = points[points.length - 1].value;
  const nearest = (v: number): number => points.reduce((best, p, i) => (Math.abs(p.value - v) < Math.abs(points[best].value - v) ? i : best), 0);
  const at = picked ?? nearest(current);
  const X = (v: number): number => PAD + ((END - PAD) * (v - from)) / (to - from);
  const text = (v: number): string => (param.unit === '%' ? `${num(v, 0)}%` : `${num(v, 0)} ${param.unit}`);
  const point = (e: PointerEvent<HTMLElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    setPicked(nearest(from + (((e.clientX - box.left) / box.width) * W - PAD) * ((to - from) / (END - PAD))));
  };
  const direct = id === 'silencing' ? 0 : -1;
  const curve = (i: number): ReplicateRow[] => points.map((p) => p.rows[i]);
  const shared = scale(points[0].rows.flatMap((r, i) => (r.unit === 'Hz' && i !== direct ? curve(i) : [])));
  return (
    <figure className="sweep">
      <figcaption>
        Difference from control at <strong>{text(points[at].value)}</strong>, {SWEEP_REPEATS} runs per value, 95% interval
      </figcaption>
      <div className="sweep-plots" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setPicked(null)}>
        {points[0].rows.map((r, i) => {
          const rows = curve(i);
          const { lo, hi, ticks } = r.unit === 'Hz' && i !== direct ? shared : scale(rows);
          const Y = (v: number): number => PAD + ((H - 2 * PAD) * (hi - v)) / (hi - lo);
          const path = (value: (k: number) => number, order: number[]): string => order.map((k) => `${X(points[k].value).toFixed(1)},${Y(value(k)).toFixed(1)}`).join(' L');
          const up = rows.map((_, k) => k);
          const colour = colourOf(r.label);
          const now = rows[at];
          return (
            <div key={r.label}>
              <p>
                <span>{r.label}</span>
                <output>
                  {signed(now.diff, r.digits)} ± {num(now.ci, r.digits)} {r.unit}
                </output>
              </p>
              <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
                <path d={`M${path((k) => rows[k].diff + rows[k].ci, up)} L${path((k) => rows[k].diff - rows[k].ci, [...up].reverse())}Z`} fill={colour} opacity="0.26" />
                {ticks.map((v) => (
                  <g key={v}>
                    <path d={`M0,${Y(v)}H${END + 4}`} stroke={v === 0 ? 'var(--hair-strong)' : 'var(--hair)'} />
                    <text x={W} y={Y(v) + 4} textAnchor="end">
                      {v === 0 ? '0' : signed(v, Math.abs(v) < 1 ? 1 : 0)}
                    </text>
                  </g>
                ))}
                <path d={`M${X(points[at].value)},0V${H}`} stroke="var(--hair-strong)" />
                <path d={`M${path((k) => rows[k].diff, up)}`} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" />
                <circle cx={X(points[at].value)} cy={Y(now.diff)} r="4" fill={colour} stroke="var(--bg)" strokeWidth="1.5" />
              </svg>
            </div>
          );
        })}
      </div>
      <div className="sweep-axis" aria-hidden="true">
        <span>{text(from)}</span>
        <span>{param.label}</span>
        <span>{text(to)}</span>
      </div>
      <input
        className="visually-hidden"
        type="range"
        min={0}
        max={points.length - 1}
        step={1}
        value={at}
        aria-label={`${param.label} to read the results at`}
        aria-valuetext={`${text(points[at].value)}: ${points[at].rows.map((r) => `${r.label} ${signed(r.diff, r.digits)} ${r.unit}`).join(', ')}`}
        onChange={(e) => setPicked(Number(e.target.value))}
      />
    </figure>
  );
}
