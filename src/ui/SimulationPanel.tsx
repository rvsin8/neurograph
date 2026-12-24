'use client';

import { useState, type FormEvent } from 'react';
import { DT } from '../sim/circuit/build.ts';
import { useLab } from '../state/store.ts';
import { runRecord, shareLink } from '../state/share.ts';
import { Button, Slider } from './controls.tsx';
import { download } from './download.ts';
import { pace } from './format.ts';
import { Live } from './live.tsx';

/** The slider is logarithmic: 1 to 1000 simulated ms per second. */
const toSlider = (speed: number): number => Math.round(Math.log10(speed) * 100) / 100;
const fromSlider = (x: number): number => {
  const v = 10 ** x;
  return v < 10 ? Math.round(v * 2) / 2 : v < 100 ? Math.round(v) : Math.round(v / 10) * 10;
};

export function SpeedSlider() {
  const speed = useLab((s) => s.speed);
  return (
    <div className="speed" title={pace(speed)}>
      <Slider live label="Speed" value={toSlider(speed)} min={0} max={3} step={0.05} format={(x) => `${fromSlider(x)} ms/s`} onChange={(x) => useLab.getState().setSpeed(fromSlider(x))} />
    </div>
  );
}

function Seed({ label, value, help, onSet }: { label: string; value: number; help: string; onSet: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const submit = (e?: FormEvent): void => {
    e?.preventDefault();
    if (text === null) return;
    const v = Math.min(999999, Math.max(1, Math.round(Number(text))));
    setText(null);
    if (Number.isFinite(v) && v !== value) onSet(v);
  };
  return (
    <form className="seed" onSubmit={submit}>
      <label>
        {label}
        <input inputMode="numeric" value={text ?? String(value)} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={() => submit()} />
      </label>
      <Button onClick={() => onSet(value + 1)}>Next</Button>
      <p>{help}</p>
    </form>
  );
}

export function SimulationPanel() {
  const noise = useLab((s) => s.noiseSeed);
  const circuit = useLab((s) => s.circuitSeed);
  const speed = useLab((s) => s.speed);
  const [copied, setCopied] = useState('');
  const { setNoiseSeed, setCircuitSeed, reset } = useLab.getState();
  const copy = async (): Promise<void> => {
    const link = shareLink(useLab.getState());
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Link copied.');
    } catch {
      setCopied(link);
    }
  };
  const save = (): void => {
    const s = useLab.getState();
    download(`neurograph-${s.experiment ?? 'free'}-circuit${s.circuitSeed}-noise${s.noiseSeed}.json`, JSON.stringify(runRecord(s)), 'application/json');
  };
  return (
    <>
      <SpeedSlider />
      <p className="note">
        {speed} ms of simulated time per second of yours, {pace(speed)}. The model always advances in steps of {DT} ms, whatever the frame rate.
      </p>
      <Seed label="Noise seed" value={noise} help="Sets the background input. The same seed always gives the same spikes." onSet={setNoiseSeed} />
      <Seed label="Circuit seed" value={circuit} help="Grows a different slice: new positions, branches and wiring." onSet={setCircuitSeed} />
      <dl className="parameters wide">
        <div>
          <dt>Steps computed</dt>
          <dd>
            <Live read={() => (useLab.getState().session?.head ?? 0).toLocaleString('en-US')} />
          </dd>
        </div>
        <div>
          <dt>Spike fingerprint</dt>
          <dd>
            <Live read={() => useLab.getState().session?.test.fingerprint ?? ''} />
          </dd>
        </div>
      </dl>
      <p className="note">Two runs with equal seeds and equal interventions show the same fingerprint at the same step, on any machine.</p>
      <div className="row">
        <Button onClick={reset}>Return to time zero</Button>
        <Button onClick={() => void copy()}>Copy link to this set-up</Button>
        <Button onClick={save}>Download this run (JSON)</Button>
      </div>
      <p role="status" className="note">
        {copied}
      </p>
    </>
  );
}
