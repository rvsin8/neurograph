'use client';

import { ToolIcon } from './Instrument.tsx';
import { useLab, type Panel } from '../state/store.ts';

const TABS: { id: Exclude<Panel, 'none' | 'inspect'>; label: string }[] = [
  { id: 'simulation', label: 'Simulation' },
  { id: 'display', label: 'View' },
  { id: 'key', label: 'Key' },
  { id: 'model', label: 'Model' },
];

/** Small screens: panels open as sheets above this bar. */
export function TabBar({ sheet }: { sheet: 'none' | 'setup' | 'side' }) {
  const panel = useLab((s) => s.panel);
  const { setPanel, setSetup } = useLab.getState();
  const experiment = sheet === 'setup';
  return (
    <nav className="tabbar" aria-label="Panels">
      <button
        type="button"
        aria-expanded={experiment}
        onClick={() => {
          setPanel('none');
          setSetup(!experiment);
        }}
      >
        <ToolIcon name="experiment" />Experiment
      </button>
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-expanded={panel === t.id}
          onClick={() => {
            setSetup(false);
            setPanel(panel === t.id ? 'none' : t.id);
          }}
        >
          <ToolIcon name={t.id} />{t.label}
        </button>
      ))}
    </nav>
  );
}
