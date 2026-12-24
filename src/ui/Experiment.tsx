'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { POPULATIONS } from '../sim/cells.ts';
import type { Circuit } from '../sim/circuit/build.ts';
import { EXPERIMENTS, type ExperimentId, type Table } from '../sim/experiments.ts';
import { ms } from '../sim/metrics.ts';
import type { ReplicateMessage, ReplicateRequest } from '../sim/replicate.worker.ts';
import { useLab } from '../state/store.ts';
import { Button, Disclosure, Icon, Slider } from './controls.tsx';
import { num, signed } from './format.ts';
import { useSampled } from './live.tsx';
import { NARROW, STILL } from './media.ts';

export const EXPERIMENT_TABS: { id: ExperimentId | null; label: string }[] = [
  { id: 'evoked', label: 'Evoked response' },
  { id: 'connectivity', label: 'Connectivity' },
  { id: 'inhibition', label: 'Inhibition' },
  { id: null, label: 'Free run' },
];

export function ExperimentTabs() {
  const current = useLab((s) => s.experiment);
  return (
    <div className="tabs" role="tablist" aria-label="Experiment">
      {EXPERIMENT_TABS.map((t) => (
        <button key={t.label} type="button" role="tab" aria-selected={t.id === current} onClick={() => useLab.getState().openExperiment(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** `tabs` puts the choice of experiment in the panel, where the dock has no room for it. */
export function ExperimentPanel({ tabs }: { tabs: boolean }) {
  const id = useLab((s) => s.experiment);
  return (
    <>
      {tabs && <ExperimentTabs />}
      {id ? <Running key={id} id={id} /> : <FreeRun />}
    </>
  );
}

function FreeRun() {
  return (
    <>
      <h2 className="question">Let the circuit run, and intervene by hand.</h2>
      <p>Background input alone keeps the cells firing a few times per second. Select any cell or layer to inject current, or to weaken and cut its connections.</p>
      <p>An untouched control circuit receives the same noise throughout, so every difference between the two is an effect of what you did.</p>
      <div className="row">
        <Button kind="primary" onClick={() => useLab.getState().run()}>
          Run from the start
        </Button>
      </div>
    </>
  );
}

interface Progress {
  started: boolean;
  table: Table | null;
  finding: string;
  /** Interventions were added to the protocol by hand */
  manual: boolean;
}
const NOTHING: Progress = { started: false, table: null, finding: '', manual: false };

/** True while a sticky footer is held at the end of its scroller, with content behind it. */
function usePinned() {
  const ref = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    // A held footer stands one pixel past the edge (see the style sheet), so it is never wholly in view.
    const watch = new IntersectionObserver(([e]) => setPinned(e.intersectionRatio < 1 && e.boundingClientRect.bottom > e.rootBounds!.bottom), {
      root: el.closest('.scroller'),
      threshold: [0, 1],
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, pinned] as const;
}

/** Scrolls the panel just far enough to show the whole of a block. */
function reveal(block: Element | null): void {
  block?.scrollIntoView({ block: 'nearest', behavior: matchMedia(STILL).matches ? 'auto' : 'smooth' });
}

/** Brings the outcome of a run into view once, when the run reaches its end. */
function useOutcome(finding: string, playing: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const due = useRef(false);
  useEffect(() => {
    if (playing && !finding) due.current = true;
    else if (!playing && finding && due.current) {
      due.current = false;
      reveal(ref.current);
    }
  }, [finding, playing]);
  return ref;
}

function Running({ id }: { id: ExperimentId }) {
  const e = EXPERIMENTS[id];
  const values = useLab((s) => s.values[id]);
  const circuit = useLab((s) => s.assets?.circuit);
  const playing = useLab((s) => s.playing);
  const { setValue, run } = useLab.getState();
  const end = ms(e.onset) + ms(e.window[1]);
  const progress = useSampled<Progress>(
    () => {
      const { session, values: v } = useLab.getState();
      if (!session) return NOTHING;
      return {
        started: session.head > 0,
        table: session.head > ms(e.onset) ? e.table(session) : null,
        finding: session.head >= end ? e.finding(session, v[id]) : '',
        manual: session.log.some((iv) => !session.plan.includes(iv)),
      };
    },
    160,
    NOTHING,
  );
  const [footer, pinned] = usePinned();
  const outcome = useOutcome(progress.finding, playing);

  return (
    <>
      <h2 className="question">{e.question}</h2>
      {id === 'connectivity' && circuit && <PathwayMatrix circuit={circuit} pre={values.pre} post={values.post} scale={values.scale} />}
      <div className="controls">
        {e.params.map((p) => (
          <Slider
            key={p.key}
            label={p.label}
            value={values[p.key]}
            min={p.min}
            max={p.max}
            step={p.step}
            mark={p.key === 'scale' ? 100 : undefined}
            format={(v) => (p.unit === '%' ? `${v}%` : `${v} ${p.unit}`)}
            onChange={(v) => setValue(p.key, v)}
          />
        ))}
      </div>
      <div ref={footer} className="run-row" data-pinned={pinned || undefined}>
        <Button kind="primary" onClick={run}>
          {progress.started ? 'Run again' : 'Run experiment'}
        </Button>
      </div>
      <div ref={outcome} className="outcome">
        <div className="results" aria-live="polite">
          {progress.finding && !playing && !progress.manual && <p className="finding">{progress.finding}</p>}
        </div>
        {progress.table && <Results table={progress.table} caption={`${id === 'inhibition' ? 'After the change' : 'Mean rate per cell, Hz'}${progress.manual ? ' (this run includes changes you made by hand)' : ''}`} latency={id === 'evoked'} />}
      </div>
      {progress.finding && !progress.manual && <Replicates id={id} />}
      <Disclosure title="Method and limits">
        <dl className="prose">
          <dt>Initial conditions</dt>
          <dd>{e.initial}</dd>
          <dt>Protocol</dt>
          <dd>{e.protocol}</dd>
          <dt>Measurements</dt>
          <dd>{e.measures}</dd>
          <dt>Limits</dt>
          <dd>{e.limits}</dd>
        </dl>
      </Disclosure>
    </>
  );
}

function Results({ table, caption, latency }: { table: Table; caption: string; latency: boolean }) {
  return (
    <table className="data">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Measure</span>
          </th>
          {table.columns.map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.pop === undefined ? r.label : POPULATIONS[r.pop].layer.replace('L', 'Layer ')}</th>
            {r.cells.map((v, i) => (
              <td key={table.columns[i]}>{v === null ? '\u2013' : table.columns[i] === 'Change' ? signed(v, r.digits) : latency && i === 3 ? `${num(v, r.digits)} ms` : num(v, r.digits)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const RUNS = 20;

/** The same experiment over many noise seeds, computed in a worker. */
function Replicates({ id }: { id: ExperimentId }) {
  const rep = useLab((s) => s.replicates);
  const worker = useRef<Worker | null>(null);
  const block = useRef<HTMLDivElement>(null);
  const before = useRef(rep.status);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    const el = block.current;
    // Leave the panel alone if the reader has scrolled elsewhere in the meantime.
    if (el && before.current === 'running' && rep.status === 'done' && el.getBoundingClientRect().top < el.closest('.scroller')!.getBoundingClientRect().bottom) reveal(el);
    before.current = rep.status;
  }, [rep.status]);
  const start = (): void => {
    const s = useLab.getState();
    worker.current?.terminate();
    const w = new Worker(new URL('../sim/replicate.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    s.setReplicates({ status: 'running', done: 0, total: RUNS, rows: [] });
    w.onmessage = (e: MessageEvent<ReplicateMessage>) => {
      if ('done' in e.data) s.setReplicates({ status: 'running', done: e.data.done, total: RUNS, rows: [] });
      else {
        s.setReplicates({ status: 'done', done: RUNS, total: RUNS, rows: e.data.rows });
        w.terminate();
      }
    };
    w.onerror = () => s.setReplicates({ status: 'failed', done: 0, total: RUNS, rows: [] });
    const request: ReplicateRequest = { circuitSeed: s.circuitSeed, experiment: id, values: s.values[id], firstSeed: s.noiseSeed, count: RUNS };
    w.postMessage(request);
  };
  if (rep.status === 'idle' || rep.status === 'failed') {
    return (
      <div className="replicates">
        <p>One run is one sample of noise.</p>
        <Button onClick={start}>Repeat with {RUNS} noise seeds</Button>
        {rep.status === 'failed' && <p role="alert">The repeats could not be computed in this browser.</p>}
      </div>
    );
  }
  if (rep.status === 'running') {
    return (
      <div className="replicates">
        <p role="status">
          Run {Math.min(rep.done + 1, rep.total)} of {rep.total}
        </p>
        <div className="progress" style={{ '--at': rep.done / rep.total } as CSSProperties} />
      </div>
    );
  }
  return (
    <div ref={block} className="replicates">
      <table className="data">
        <caption>{RUNS} paired runs, mean difference from control with 95% confidence interval</caption>
        <tbody>
          {rep.rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>
                {signed(r.diff, r.digits)} ± {num(r.ci, r.digits)} {r.unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Rows send, columns receive. Shade is the total conductance of the pathway. */
function PathwayMatrix({ circuit, pre, post, scale }: { circuit: Circuit; pre: number; post: number; scale: number }) {
  const { total, count, max } = useMemo(() => {
    const n = POPULATIONS.length;
    const sum = new Float64Array(n * n);
    const num_ = new Int32Array(n * n);
    for (let k = 0; k < circuit.synapses.count; k++) sum[circuit.cells[circuit.synapses.pre[k]].pop * n + circuit.cells[circuit.synapses.post[k]].pop] += circuit.synapses.g[k];
    for (const c of circuit.connections) num_[circuit.cells[c.pre].pop * n + circuit.cells[c.post].pop]++;
    return { total: sum, count: num_, max: Math.max(...sum) };
  }, [circuit]);
  const n = POPULATIONS.length;
  const pick = (i: number, j: number): void => {
    useLab.getState().setValue('pre', i);
    useLab.getState().setValue('post', j);
  };
  const type = (i: number): string => POPULATIONS[i].short.split(' ')[1];
  return (
    <div className="matrix-block">
      <table className="matrix" aria-labelledby="matrix-label">
        <colgroup>
          <col />
          <col />
          <col span={n} />
        </colgroup>
        <thead>
          <tr>
            <td colSpan={2} rowSpan={2} id="matrix-label" className="matrix-label">
              Pathway to change
            </td>
            <th scope="colgroup" colSpan={3}>
              to L2/3
            </th>
            <th scope="colgroup" colSpan={2}>
              L4
            </th>
            <th scope="colgroup" colSpan={3}>
              L5
            </th>
          </tr>
          <tr>
            {POPULATIONS.map((p, j) => (
              <th key={p.key} scope="col">
                {type(j)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {POPULATIONS.map((p, i) => (
            <tr key={p.key}>
              <th scope="row" className="matrix-layer">
                {i === 0 || POPULATIONS[i - 1].layer !== p.layer ? (i === 0 ? `from ${p.layer}` : p.layer) : ''}
              </th>
              <th scope="row">{type(i)}</th>
              {POPULATIONS.map((q, j) => {
                const at = i * n + j;
                const chosen = i === pre && j === post;
                if (count[at] === 0) return <td key={q.key} />;
                return (
                  <td key={q.key}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      aria-label={`${p.name} to ${q.name}, ${count[at]} connections`}
                      title={`${p.name} to ${q.name}: ${count[at]} connections`}
                      data-sign={p.sign > 0 ? 'excitatory' : 'inhibitory'}
                      style={{ '--weight': 0.16 + 0.84 * Math.sqrt(total[at] / max) } as CSSProperties}
                      onClick={() => pick(i, j)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="matrix-choice">
        {POPULATIONS[pre].name} to {POPULATIONS[post].name}, {count[pre * n + post]} connections{scale === 0 ? ', cut' : ''}
      </p>
    </div>
  );
}

/** Folds the experiment panel away. `open` is false while a side panel has taken its room. */
export function SetupToggle({ open }: { open: boolean }) {
  const toggle = (): void => {
    const { setSetup, setPanel } = useLab.getState();
    if (!open && matchMedia(NARROW).matches) setPanel('none');
    setSetup(!open);
  };
  return (
    <button type="button" className="link setup-toggle" aria-expanded={open} onClick={toggle}>
      <Icon name="back" />
      {open ? 'Hide' : 'Show experiment'}
    </button>
  );
}
