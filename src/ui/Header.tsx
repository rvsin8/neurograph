'use client';

import { useLab, type Panel } from '../state/store.ts';
import { CircuitMark, ToolIcon } from './Instrument.tsx';
import { Icon } from './controls.tsx';
import { thousands } from './format.ts';
import { Live } from './live.tsx';

function status(): string {
  const { status: s, playing, live, playback, experiment } = useLab.getState();
  if (s !== 'ready' || !playback) return '';
  const t = `${playback.time.toFixed(1)} ms`;
  if (playing) {
    if (!live) return 'Replaying the recording';
    return playback.lagging ? 'Running as fast as this device allows' : 'Running';
  }
  if (!live) return `Recorded state at ${t}`;
  if (playback.view === 0) return 'Ready at time zero';
  return experiment && playback.stopAt === null && playback.elapsed > 0 ? `Run complete at ${t}` : `Paused at ${t}`;
}

export function Identity() {
  const circuit = useLab((s) => s.assets?.circuit);
  const live = useLab((s) => s.live);
  const playing = useLab((s) => s.playing);
  return (
    <header className="identity">
      <h1><CircuitMark />NeuroGraph</h1>
      <p className="circuit-line">
        <span>Model cortical microcircuit</span>
        {circuit && `, ${circuit.cells.length} cells, ${thousands(circuit.synapses.count)} synapses`}
      </p>
      <p className="status" data-playing={playing || undefined}>
        <Live read={status} every={80} />
        {!live && (
          <button type="button" className="link" aria-label="Go to newest state" onClick={() => useLab.getState().goLive()}>
            <span>Go to newest state</span><span className="short-link">Latest</span>
          </button>
        )}
      </p>
    </header>
  );
}

const MENU: { panel: Exclude<Panel, 'none' | 'inspect'>; label: string }[] = [
  { panel: 'simulation', label: 'Simulation' },
  { panel: 'display', label: 'View' },
  { panel: 'key', label: 'Key' },
  { panel: 'model', label: 'Model' },
];

export function Menu({ onFind }: { onFind: () => void }) {
  const panel = useLab((s) => s.panel);
  const { setPanel } = useLab.getState();
  return (
    <nav className="menu" aria-label="Panels">
      <button type="button" className="find-button" onClick={onFind} title="Find a cell or population (/)">
        <Icon name="search" />
        Find a cell <kbd aria-hidden="true">/</kbd>
      </button>
      {MENU.map((m) => (
        <button key={m.panel} type="button" aria-expanded={panel === m.panel} aria-controls="side-panel" onClick={() => setPanel(panel === m.panel ? 'none' : m.panel)}>
          <ToolIcon name={m.panel} />{m.label}
        </button>
      ))}
    </nav>
  );
}
