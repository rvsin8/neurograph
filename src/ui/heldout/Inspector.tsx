'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, IconButton } from '../controls.tsx';
import { download } from '../download.ts';
import { num, signed } from '../format.ts';
import evidence from '../../../research/pilot/results/inspector.json';
import { arms, command, labels, readArchive, type Arm, type Trial } from './traces.ts';
import { TraceChart } from './TraceChart.tsx';
import styles from './pilot.module.css';

const comparators = ['nominal', 'lif', 'wide'] as const;
const github = 'https://github.com/rvsin8/neurograph';
type Archive = typeof evidence.archive[number];

function Effects({ family }: { family: Trial['family'] }) {
  const { primary, minimum, passed } = evidence;
  const steps = family === 'Long Square';
  const group = steps ? primary : evidence.secondary;
  const [paired, compare] = useState(true);
  return <section className={styles.effects} aria-label="Donor results">
    <h3>Across {group.n} test donors</h3>
    <p>{family} · {group.commands} commands. {paired ? 'Positive differences favor the constrained fit.' : 'Lower loss indicates less error.'} Each donor has equal weight.</p>
    <div className={styles.mode} role="group" aria-label="Donor summary">
      <button aria-pressed={paired} type="button" onClick={() => compare(true)}>Paired differences</button>
      <button aria-pressed={!paired} type="button" onClick={() => compare(false)}>Model losses</button>
    </div>
    <table>
      <caption>{paired ? 'Comparator minus constrained' : 'Mean loss'} · mV-equivalent</caption>
      <thead><tr><th>{paired ? 'Against' : 'Model'}</th><th>Mean [95% CI]</th><th>{paired ? 'Wins' : 'Spikes'}</th></tr></thead>
      <tbody>{paired ? comparators.map(k => {
        const { mean, ci, wins } = group.effects[k];
        return <tr key={k}>
          <th scope="row">{labels[k]}</th>
          <td>{signed(mean, 2)} <span>[{num(ci[0], 2)}, {num(ci[1], 2)}]</span></td>
          <td>{wins}/{group.n}</td>
        </tr>;
      }) : arms.map(k => {
        const { mean, ci } = group.loss[k];
        return <tr key={k}>
          <th scope="row">{labels[k]}</th>
          <td>{num(mean, 2)} <span>[{num(ci[0], 2)}, {num(ci[1], 2)}]</span></td>
          <td>{group.spikes[k]}</td>
        </tr>;
      })}</tbody>
    </table>
    {steps ? <p><strong>{passed ? 'All gates passed.' : 'Superiority was not established.'}</strong>{' '}
      The rule required at least {minimum} wins against each model by more than 0.5 mV-equivalent, plus mean and control checks.</p> :
      <p><strong>Secondary test only.</strong> A win requires a difference over 0.5 mV-equivalent. No model was fit to noise.</p>}
    <p>Loss combines voltage RMSE with 0.10 mV per Hz of absolute rate error. Intervals resample donors with the fits fixed.</p>
  </section>;
}

function Sample({ entry, rows, arm, choose }: { entry: Archive; rows: Trial[]; arm: Arm; choose: (name: Arm) => void }) {
  const [index, select] = useState(() => rows.findLastIndex(t => t.family === 'Long Square'));
  const trial = rows[index];
  const prediction = trial.predictions[arm];
  const active = trial.recorded.events.length > 0;
  const save = () => download(`neurograph-${trial.specimen}-sweep-${trial.sweep}.json`, JSON.stringify({
    protocol: evidence.protocol, preregistration: evidence.registration, modelLockRevision: evidence.revision,
    lockSHA256: evidence.lock, reportSHA256: evidence.analysis, source: entry, parameters: evidence.models,
    units: { voltage: 'mV change, 1 ms means', events: 'ms', current: 'pA, 1 ms means', drive: 'pA, 0.1 ms bins' },
    citation: 'Allen Institute for Brain Science. Allen Cell Types Database. https://celltypes.brain-map.org/',
    terms: 'https://alleninstitute.org/terms-of-use/', trial,
  }), 'application/json');
  return <>
    <div className={styles.fields}>
      <label>Stimulus
        <select value={index} onChange={e => select(Number(e.target.value))}>
          {rows.map((t, i) => <option key={t.sweep} value={i}>{command(t)} · sweep {t.sweep}</option>)}
        </select>
      </label>
      <label>Prediction
        <select value={arm} onChange={e => choose(e.target.value as Arm)}>
          {arms.map(k => <option key={k} value={k}>{labels[k]}</option>)}
        </select>
      </label>
    </div>
    <div className={styles.plotArea}>
      {'failed' in prediction ? <p role="alert">Simulation failed the {prediction.failed} check. No trace is displayed.</p>
        : <TraceChart key={trial.sweep} trial={trial} arm={arm} model={prediction} />}
      <p className={styles.caption}>One-second {trial.family} response. Voltage and current show 1 ms means. Ticks mark recorded threshold crossings and model events at their original times.
        {trial.family === 'Noise 1' && evidence.secondary.spikes.recorded === 0 &&
          <> All {evidence.secondary.n} noise windows were silent in the recordings. Timing accuracy cannot be assessed here.</>}</p>
      {trial.family === 'Long Square' && <p className={styles.context}>Across {evidence.primary.commands} pulses, fitted LIF emitted {evidence.primary.spikes.lif} spikes and the recordings contained {evidence.primary.spikes.recorded}. Lower loss can coexist with missed spikes.</p>}
    </div>
    <aside className={styles.results}>
      <h3>Sweep {trial.sweep} <span>· {trial.recorded.events.length} measured spikes</span></h3>
      <table>
        <caption>Full sweep · choose a row to compare</caption>
        <thead><tr><th>Model</th><th>mV error</th><th>Spikes</th><th>F1</th></tr></thead>
        <tbody>{arms.map(k => {
          const pred = trial.predictions[k];
          return <tr key={k} data-selected={k === arm || undefined}>
            <th scope="row"><button type="button" aria-pressed={k === arm} onClick={() => choose(k)}>{labels[k]}</button></th>
            {'failed' in pred ? <td colSpan={3}>Failed</td> : <>
              <td>{num(trial.scores[k].rmse, 2)}</td>
              <td>{pred.events.length}</td>
              <td>{!active && !pred.events.length ? '1.00*' : num(trial.scores[k].f1, 2)}</td>
            </>}
          </tr>;
        })}</tbody>
      </table>
      <p>Voltage error is RMSE after subtracting each baseline. Spike F1 uses ±5 ms.
        {!active && ' *Both silent scores 1 by convention.'}</p>
      <Effects family={trial.family} />
    </aside>
    <div className={styles.source}>
      <span>Allen Cell Types · specimen {entry.specimen} · <a href={`https://api.brain-map.org/api/v2/well_known_file_download/${entry.file}`}>Source NWB</a></span>
      <button type="button" className="link" onClick={save}>Save sweep JSON</button>
    </div>
  </>;
}

function Donor({ entry, arm, choose }: { entry: Archive; arm: Arm; choose: (name: Arm) => void }) {
  const [rows, load] = useState<Trial[] | null>(null);
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    readArchive(entry).then(data => { if (current) load(data); }).catch(() => { if (current) fail(true); });
    return () => { current = false; };
  }, [entry, attempt]);
  if (failed) return <div className={styles.loading} role="alert">
    Could not verify the archived traces. {globalThis.crypto?.subtle
      ? <button className="link" onClick={() => { fail(false); retry(attempt + 1); }}>Retry</button>
      : 'Open the lab on localhost or HTTPS in a browser with Web Crypto.'}
  </div>;
  if (!rows) return <p role="status" className={styles.loading}>Reading recorded and modeled responses…</p>;
  return <Sample rows={rows} entry={entry} arm={arm} choose={choose} />;
}

export function Inspector() {
  const dialog = useRef<HTMLDialogElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const [id, select] = useState(0);
  const [arm, choose] = useState<Arm>('constrained');
  const entry = evidence.archive[id];
  return <>
    <section className={styles.launch} aria-label="Donor validation">
      <h3>Do fitted cells generalize?</h3>
      <p>Compare predictions with Allen recordings from {evidence.primary.n} unseen mouse donors. {evidence.passed ?
        'The constrained model cleared all prespecified tests.' : 'The constrained fit did not clear all tests for improvement.'}</p>
      <button type="button" className="button button-plain" ref={launch} onClick={() => { dialog.current?.showModal(); show(true); }}>Inspect held-out traces</button>
    </section>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="heldout-title" onClose={() => { show(false); launch.current?.focus(); }}
      onKeyDown={event => event.stopPropagation()}>
      <header className={styles.header}>
        <div>
          <p>Allen Cell Types · {evidence.protocol} · Archived experiment</p>
          <h2 id="heldout-title">Held-out responses</h2>
        </div>
        <IconButton label="Close held-out responses" onClick={() => dialog.current?.close()}><Icon name="close" /></IconButton>
      </header>
      {open && <div className={styles.body}>
        <label className={styles.donor}>Mouse donor
          <select value={id} onChange={e => select(Number(e.target.value))}>
            {evidence.archive.map((d, i) => <option key={d.donor} value={i}>{d.donor}</option>)}
          </select>
        </label>
        <Donor key={entry.donor} entry={entry} arm={arm} choose={choose} />
      </div>}
      <footer className={styles.footer}>
        <span>Allen Institute for Brain Science · <a href="https://alleninstitute.org/terms-of-use/">Research terms</a></span>
        <span><a href={`${github}/blob/${evidence.registration}/research/pilot/PROTOCOL.md`}>Frozen protocol</a>
          {' · '}<a href={`${github}/blob/${evidence.revision}/research/pilot/results/lock.json`}>Model lock {evidence.revision.slice(0, 7)}</a></span>
      </footer>
    </dialog>
  </>;
}
