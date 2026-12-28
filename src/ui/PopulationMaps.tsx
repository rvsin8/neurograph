'use client';

import { useMemo, useState } from 'react';
import { INK } from '../render/palette.ts';
import { POPULATIONS as groups } from '../sim/cells.ts';
import type { Circuit } from '../sim/circuit/build.ts';
import { connectionMatrix, spikeBins } from '../sim/maps.ts';
import { useLab } from '../state/store.ts';
import { useSampled } from './live.tsx';
import styles from './PopulationMaps.module.css';

const ink = (i: number) => groups[i].sign > 0 ? INK.excitatory : INK.inhibitory;

export function PopulationMaps({ circuit, pop }: { circuit: Circuit; pop: number }) {
  const matrix = useMemo(() => connectionMatrix(circuit), [circuit]);
  const [index, pick] = useState(pop * groups.length + pop);
  const source = Math.floor(index / groups.length);
  const target = index % groups.length;
  const peak = Math.max(1, ...matrix);
  const bins = useSampled(() => {
    const { session, playback } = useLab.getState();
    if (!session || !playback || session.circuit !== circuit) return [];
    return spikeBins(circuit, session.rec, playback.view);
  }, 100, [] as Int32Array[]);

  return <section className={styles.maps} aria-label="Population maps">
    <h4>Recorded spikes · last 200 ms</h4>
    {bins.map((row, i) => <div className={styles.strip} key={i}>
      <span>{groups[i].short}</span>
      {Array.from(row, (v, j) => {
        const label = v < 0 ? 'Unavailable' : v + ' spikes';
        return <i key={j} title={groups[i].short + ', ' + (200-j*10) + '–' + (190-j*10) + ' ms ago · ' + label}
          style={v < 0 ? undefined : { backgroundColor: v ? ink(i) : '#707a80', opacity: v ? Math.min(1, 0.3+0.14*v) : 0.18 }} />;
      })}
      <output aria-label={groups[i].name + ' spikes in available bins'}>{row.some(v => v >= 0) ? row.reduce((a,b) => a+Math.max(0,b), 0) : '–'}</output>
    </div>)}
    <p>10 ms per bin, brighter up to 5 spikes. Blank bins lack data. Totals cover complete bins in the test circuit.</p>
    <h4>Wiring · source ↓ / target →</h4>
    <div className={styles.grid}>
      <span />
      {groups.map((p, i) => <span key={i} title={p.name}>{i+1}</span>)}
      {groups.map((p, i) => <div key={i} className={styles.line}>
        <span>{i+1} {p.short}</span>
        {groups.map((q, j) => {
          const k = i*groups.length+j;
          const n = matrix[k];
          const label = p.name + ' → ' + q.name + ', ' + n + ' connections';
          return <button key={j} aria-label={label} title={label} aria-pressed={k === index}
            onClick={() => pick(k)} style={{ backgroundColor: n ? ink(i) + Math.round(42+130*Math.sqrt(n/peak)).toString(16) : undefined }}>
            {n || '·'}
          </button>;
        })}
      </div>)}
    </div>
    <div role="status">{groups[source].short} → {groups[target].short} · {matrix[index]} connections</div>
    <button className="link" onClick={() => useLab.getState().select({ kind: 'population', pop: target })}>Inspect {groups[target].name}</button>
    <p>Original directed pairs before interventions. Colour identifies the source sign. Dots indicate absent pathways.</p>
  </section>;
}
