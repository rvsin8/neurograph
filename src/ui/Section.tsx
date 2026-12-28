'use client';

import { useMemo, useRef, useState } from 'react';
import { SLICE } from '../sim/cells.ts';
import { sectionPath } from '../render/section.ts';
import { INK } from '../render/palette.ts';
import { useLab } from '../state/store.ts';
import { Button, Slider } from './controls.tsx';
import { download } from './download.ts';

const { width, depth, thickness } = SLICE;

export function Section() {
  const c = useLab(s => s.assets?.circuit);
  const [z, setZ] = useState(0);
  const [open, show] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const slices = useMemo(() => open && c ? c.cells.map(cell => ({
    cell,
    inside: Math.abs(cell.soma.z - z) <= 20,
    dendrite: sectionPath(cell.dendrites, z-20, z+20),
    axon: sectionPath(cell.axon, z-20, z+20),
  })) : [], [c, open, z]);
  const bodies = slices.filter(s => s.inside);
  if (!c) return null;
  const save = () => {
    if (svg.current) download('section-' + c.seed + '-z' + z + '.svg', svg.current.outerHTML, 'image/svg+xml');
  };
  return <details className="disclosure" onToggle={e => show(e.currentTarget.open)}>
    <summary>Optical section</summary>
    <div>
      <Slider label="Section centre" value={z} min={20-thickness/2} max={thickness/2-20} step={5} format={v => v + ' µm'} onChange={setZ} live />
      <svg ref={svg} xmlns="http://www.w3.org/2000/svg" width="100%" viewBox={'0 0 ' + width + ' ' + (depth+94)} role="img"
        aria-label={'Structural section from ' + (z-20) + ' to ' + (z+20) + ' µm, ' + bodies.length + ' soma centres'}>
        <title>NeuroGraph · circuit {c.seed} · z = {z-20} to {z+20} µm · centreline projection</title>
        <rect width={width} height={depth+94} fill="#0d151a" />
        <svg width={width} height={depth} overflow="hidden">
          <g fill="none" stroke="#a9b1af" strokeWidth={1.6} opacity={0.55}>
            {slices.map(s => <path key={s.cell.id} d={s.axon} />)}
          </g>
          <g fill="none" stroke="#ebe4d6" strokeWidth={2.7}>
            {slices.map(s => <path key={s.cell.id} d={s.dendrite} />)}
          </g>
          {bodies.map(({ cell }) => <circle key={cell.id} cx={cell.soma.x+width/2} cy={-cell.soma.y} r={14}
            fill={cell.sign > 0 ? INK.excitatory : INK.inhibitory}><title>{cell.label}</title></circle>)}
        </svg>
        <g fill="#ece8df" fontSize={43} fontFamily="sans-serif">
          <path d="M28 946h200" stroke="#ece8df" strokeWidth={7} />
          <text x={250} y={960}>200 µm</text>
          <text textAnchor="end" x={width-28} y={960}>z = {z-20} to {z+20} µm</text>
        </g>
      </svg>
      <p className="note">Structural projection through 40 µm. Pale dendrites and grey axons are drawn as lines. Orange and blue mark excitatory and inhibitory soma centres at enlarged size. The 3D scene stays intact.</p>
      <Button onClick={save}>Save section as SVG</Button>
      <h3>{bodies.length} soma centres</h3>
      <div className="members">
        {bodies.map(({ cell }) => <button key={cell.id} type="button" className="link"
          onClick={() => useLab.getState().select({kind:'cell', id:cell.id})}>{cell.label}</button>)}
      </div>
    </div>
  </details>;
}
