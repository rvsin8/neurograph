'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { num } from '../format.ts';
import { labels, type Arm, type Signal, type Trial } from './traces.ts';
import styles from './pilot.module.css';

function scale(values: number[], top: number, bottom: number, divisions: number) {
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const tick = Math.max(1, max - min) / divisions;
  const unit = Math.pow(10, Math.floor(Math.log10(tick)));
  const step = ([1, 2, 2.5, 5, 10].find(v => v * unit >= tick) ?? 10) * unit;
  const low = Math.floor(min / step), high = Math.max(low + 1, Math.ceil(max / step));
  return {
    ticks: Array.from({ length: high - low + 1 }, (_, i) => (i + low) * step),
    y: (value: number) => bottom - (value / step - low) / (high - low) * (bottom - top),
  };
}

function series(values: number[], left: number, step: number, y: (n: number) => number) {
  return values.map((v, i) => (i ? 'L' : 'M') + (left + (i + .5) * step).toFixed(2) + ',' + y(v).toFixed(2)).join('');
}

function TickRow({ events, start, span, y, x, name, color }: {
  events: number[]; start: number; span: number; y: number; x: (v: number) => number; name: string; color: string;
}) {
  return <g>
    <text x={0} y={y + 4} className={styles.small}>{name}</text>
    <path stroke="var(--hair)" d={`M${x(start)},${y}H${x(start + span)}`} />
    <path stroke={color} strokeWidth={1.5} d={events.filter(t => t >= start && t <= start + span)
      .map(t => `M${x(t)},${y - 6}v12`).join('')} />
  </g>;
}

function Axis({ ticks, y, left, right }: ReturnType<typeof scale> & { left: number; right: number }) {
  return <>{ticks.map(value => <g key={value}>
    <path stroke={value === 0 ? 'var(--hair-strong)' : 'var(--hair)'} d={`M${left},${y(value)}H${right}`} />
    <text textAnchor="end" x={left - 9} y={y(value) + 4}>{num(value, Number.isInteger(value) ? 0 : 1)}</text>
  </g>)}</>;
}

export function TraceChart({ trial, model, arm }: { trial: Trial; model: Signal; arm: Arm }) {
  const svg = useRef<SVGSVGElement>(null);
  const [width, resize] = useState(680);
  const [cursor, inspect] = useState(249);
  const [span, magnify] = useState(1000);
  const [start, pan] = useState(0);
  const left = 53, right = width - 14, step = (right - left) / span;
  const x = (ms: number) => left + step * (ms - start);
  const end = start + span;
  const { recorded: measured, current: drive } = trial;
  useEffect(() => {
    const observer = new ResizeObserver(entries => resize(Math.max(260, Math.floor(entries[0].contentRect.width))));
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);
  const { vAxis, iAxis, paths } = useMemo(() => {
    // Keep the voltage scale constant across zoom levels for this trace pair.
    const vAxis = scale([...measured.voltage, ...model.voltage], 32, 190, 4);
    const iAxis = scale(drive, 282, 331, 2);
    const trace = (a: number[], y: (v: number) => number) => series(a.slice(start, end), left, step, y);
    return { vAxis, iAxis, paths: {
      data: trace(measured.voltage, vAxis.y), model: trace(model.voltage, vAxis.y), drive: trace(drive, iAxis.y),
    } };
  }, [measured, model, drive, start, end, step]);
  const move = (index: number) => {
    if (index < start) pan(index);
    if (index >= end) pan(index - span + 1);
    inspect(index);
  };
  const zoom = (next: number) => {
    magnify(next);
    pan(Math.max(0, Math.min(1000 - next, cursor - Math.floor(next / 2))));
  };
  const time = cursor + .5;
  const txt = `${num(time)} ms, measured ${num(measured.voltage[cursor], 2)} mV, model ${num(model.voltage[cursor], 2)} mV, command ${num(drive[cursor])} pA`;
  return <section className={styles.chart} aria-label="Voltage, events and input">
    <div className={styles.legend}>
      <span>Measured</span><span>{labels[arm]}</span>
      <div role="group" aria-label="Time window">
        {[1000, 250, 50].map(n => <button key={n} type="button" aria-pressed={n === span}
          onClick={() => zoom(n)}>{n === 1000 ? '1 s' : n + ' ms'}</button>)}
      </div>
    </div>
    <svg ref={svg} role="img" aria-label={`Baseline-relative voltage, spike times and command from ${start} to ${end} ms. ${measured.events.length} measured spikes, ${model.events.length} model spikes in the full second.`}
      viewBox={`0 0 ${width} 366`} className={styles.plot}
      onPointerMove={e => {
        if (e.pointerType !== 'mouse' && !e.buttons) return;
        const box = e.currentTarget.getBoundingClientRect();
        const t = Math.floor(((e.clientX - box.left) * width / box.width - left) / step);
        if (t >= 0 && t < span) inspect(start + t);
      }}
      onPointerDown={e => {
        const box = e.currentTarget.getBoundingClientRect();
        const t = Math.floor(((e.clientX - box.left) * width / box.width - left) / step);
        if (t >= 0 && t < span) inspect(start + t);
      }}>
      <text x={0} y={14} className={styles.label}>Voltage change · mV</text>
      <Axis {...vAxis} left={left} right={right} />
      <Axis {...iAxis} left={left} right={right} />
      <path d={paths.data} fill="none" stroke="var(--ink)" strokeWidth={1.65} strokeLinejoin="round" />
      <path d={paths.model} fill="none" stroke="var(--fit)" strokeWidth={1.8} strokeDasharray="5 2.5" strokeLinejoin="round" />
      <TickRow name="Data" events={measured.events} y={215} start={start} span={span} color="var(--ink)" x={x} />
      <TickRow name="Model" events={model.events} y={235} start={start} span={span} color="var(--fit)" x={x} />
      <text x={0} y={265} className={styles.label}>Command · pA</text>
      <path d={paths.drive} stroke="#c0cbd1" strokeWidth={1.5} fill="none" />
      <path stroke="var(--hair-strong)" d={`M${x(time)},24V339`} />
      {[{ axis: vAxis, values: measured.voltage, color: 'var(--ink)' },
        { axis: vAxis, values: model.voltage, color: 'var(--fit)' },
        { axis: iAxis, values: drive, color: '#c0cbd1' }].map(({ axis, values, color }, i) =>
        <circle key={i} cx={x(time)} cy={axis.y(values[cursor])} r={3.3} fill={color} stroke="#091114" strokeWidth={1.2} />)}
      {[0, .25, .5, .75, 1].map(f => <text key={f} x={x(start + f * span)} y={354}
        textAnchor={f === 1 ? 'end' : 'middle'}>{start + f * span}{f === 1 ? ' ms' : ''}</text>)}
    </svg>
    <input type="range" aria-label="Inspect time bin" aria-valuetext={txt} min={0} max={999} step={1}
      value={cursor} onChange={e => move(Number(e.target.value))} />
    <div className={styles.cursor}>
      <span>{num(time)} ms</span><span>Data {num(measured.voltage[cursor], 2)} mV</span>
      <span>Model {num(model.voltage[cursor], 2)} mV</span><span>{num(drive[cursor])} pA</span>
    </div>
  </section>;
}
