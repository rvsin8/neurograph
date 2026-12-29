'use client';

import { useLab } from '../state/store.ts';
import { IconButton, Icon, Segments } from './controls.tsx';
import { ExperimentTabs } from './Experiment.tsx';
import { SpikeTransport } from './Instrument.tsx';
import { Live } from './live.tsx';
import { SpeedSlider } from './SimulationPanel.tsx';
import { Timeline } from './Timeline.tsx';

export function Transport() {
  const playing = useLab((s) => s.playing);
  const ready = useLab((s) => s.status === 'ready');
  const { toggle, step, reset } = useLab.getState();
  return (
    <div className="transport">
      <button type="button" className="play" disabled={!ready} onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'} (space)`}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <IconButton label="Advance one 0.1 ms step (full stop; hold shift for 1 ms)" disabled={!ready} onClick={(e) => step(e.shiftKey ? 10 : 1)}>
        <Icon name="step" />
      </IconButton>
      <IconButton label="Return to time zero (R)" disabled={!ready} onClick={reset}>
        <Icon name="restart" />
      </IconButton>
      <p className="clock">
        <Live every={30} className="clock-time" read={() => (useLab.getState().playback?.time ?? 0).toFixed(1)} />
        <span className="clock-unit">ms simulated</span>
        <Live every={90} className="clock-wall" read={() => `${((useLab.getState().playback?.elapsed ?? 0) / 1000).toFixed(1)} s elapsed`} />
      </p>
    </div>
  );
}

export function TimelineMode() {
  const mode = useLab((s) => s.timeline);
  return (
    <Segments
      label="Timeline shows"
      value={mode}
      options={[
        { value: 'spikes', label: 'Spikes' },
        { value: 'rates', label: 'Rates' },
      ]}
      onChange={useLab.getState().setTimeline}
    />
  );
}

export function Dock({ compact }: { compact: boolean }) {
  const mode = useLab((s) => s.timeline);
  const compare = useLab((s) => s.compare);
  return (
    <section className="dock" aria-label="Timeline and experiment controls">
      <div className="dock-bar">
        <Transport />
        {compact && <SpikeTransport />}
        {!compact && <ExperimentTabs />}
        {!compact && (
          <div className="dock-options">
            <SpeedSlider />
            <TimelineMode />
          </div>
        )}
      </div>
      <Timeline />
      <ul className="legend dock-legend">
        <li>
          <i className={`${mode === 'spikes' ? 'swatch-tick' : 'swatch-line'} excitatory`} />
          Excitatory
        </li>
        <li>
          <i className={`${mode === 'spikes' ? 'swatch-tick' : 'swatch-line'} inhibitory`} />
          Inhibitory
        </li>
        <li>
          <i className="swatch-bar stimulus" />
          Injected current
        </li>
        {mode === 'rates' && compare && (
          <li>
            <i className="swatch-line control" />
            Control circuit
          </li>
        )}
        {!compact && <li className="spike-slot"><SpikeTransport /></li>}
      </ul>
    </section>
  );
}
