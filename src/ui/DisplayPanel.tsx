'use client';

import { useLab } from '../state/store.ts';
import { frameSlice, type Preset } from './camera.ts';
import { Button, Toggle } from './controls.tsx';
import { TimelineMode } from './Dock.tsx';
import { Section } from './Section.tsx';

const VIEWS: { preset: Preset; label: string }[] = [
  { preset: 'slice', label: 'Whole slice' },
  { preset: 'front', label: 'Face on' },
  { preset: 'pia', label: 'From above' },
  { preset: 'edge', label: 'Edge on' },
];

export function DisplayPanel({ compact }: { compact: boolean }) {
  const structure = useLab((s) => s.structure);
  const activity = useLab((s) => s.activity);
  const field = useLab((s) => s.field);
  const compare = useLab((s) => s.compare);
  const labels = useLab((s) => s.labels);
  const { toggleView } = useLab.getState();
  return (
    <>
      <div className="toggles">
        <Toggle label="Connections" detail="Axons and contacts at rest" checked={structure} onChange={() => toggleView('structure')} />
        <Toggle label="Activity" detail="All light driven by the simulation" checked={activity} onChange={() => toggleView('activity')} />
        <Toggle label="Firing-rate haze" detail="Density of spikes in the last 20 ms" checked={field} onChange={() => toggleView('field')} />
        <Toggle label="Layer labels" detail="Depth ruler and scale bar" checked={labels} onChange={() => toggleView('labels')} />
        <Toggle label="Control circuit in plots" detail="Grey lines, same noise, no intervention" checked={compare} onChange={() => toggleView('compare')} />
      </div>
      {compact && (
        <>
          <h3>Timeline</h3>
          <TimelineMode />
        </>
      )}
      <h3>Camera</h3>
      <div className="button-grid">
        {VIEWS.map((v) => (
          <Button key={v.preset} onClick={() => frameSlice(v.preset)}>
            {v.label}
          </Button>
        ))}
      </div>
      <p className="note">Drag to orbit, scroll or pinch to zoom, right-drag or two fingers to move. Double-click a cell to go to it.</p>
      <Section />
    </>
  );
}
