'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { EXPERIMENTS, type ExperimentId } from '../sim/experiments.ts';
import { batchCSV } from '../state/share.ts';
import { REPEATS, useLab, type Batch } from '../state/store.ts';
import { Button } from './controls.tsx';
import { download } from './download.ts';
import { num, signed } from './format.ts';
import { reveal } from './reveal.ts';
import { SweepChart } from './SweepChart.tsx';

/**
 * The same experiment over many noise seeds, and at other values of its first
 * parameter. `offered` leaves out the first button where another part of the
 * panel has it.
 */
export function Repeats({ id, offered = true }: { id: ExperimentId; offered?: boolean }) {
  const rep = useLab((s) => s.replicates);
  const sweep = useLab((s) => s.sweep);
  const { repeat, sweepParameter } = useLab.getState();
  const param = EXPERIMENTS[id].params[0];
  const waiting = (b: Batch<unknown>): boolean => b.status === 'idle' || b.status === 'failed';
  return (
    <>
      {offered && waiting(rep) && waiting(sweep) && <p>One run is one sample of noise.</p>}
      <Results batch={rep}>
        <table className="data">
          <caption>{REPEATS} paired runs, mean difference from control with 95% confidence interval</caption>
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
        <Save name="repeats" points={() => [{ value: useLab.getState().values[id][param.key], rows: useLab.getState().replicates.rows }]} />
      </Results>
      <Results batch={sweep}>
        <SweepChart id={id} points={sweep.rows} />
        <Save name="sweep" points={() => useLab.getState().sweep.rows} />
      </Results>
      {((offered && waiting(rep)) || waiting(sweep)) && (
        <div className="row">
          {offered && waiting(rep) && <Button onClick={repeat}>Repeat with {REPEATS} noise seeds</Button>}
          {waiting(sweep) && <Button onClick={sweepParameter}>Sweep the {param.label.toLowerCase()}</Button>}
        </div>
      )}
      {(rep.status === 'failed' || sweep.status === 'failed') && <p role="alert">The runs could not be computed in this browser.</p>}
    </>
  );
}

/** Progress of a batch, then what came of it, scrolled into view if the reader is still there. */
function Results({ batch, children }: { batch: Batch<unknown>; children: ReactNode }) {
  const block = useRef<HTMLDivElement>(null);
  const before = useRef(batch.status);
  useEffect(() => {
    const el = block.current;
    if (el && before.current === 'running' && batch.status === 'done' && el.getBoundingClientRect().top < el.closest('.scroller')!.getBoundingClientRect().bottom) reveal(el);
    before.current = batch.status;
  }, [batch.status]);
  if (batch.status !== 'running' && batch.status !== 'done') return null;
  return (
    <div ref={block} className="replicates">
      {batch.status === 'done' ? (
        children
      ) : (
        <>
          <p role="status">{batch.total ? `Run ${Math.min(batch.done + 1, batch.total)} of ${batch.total}` : 'Preparing the runs'}</p>
          <div className="progress" style={{ '--at': batch.total ? batch.done / batch.total : 0 } as CSSProperties} />
        </>
      )}
    </div>
  );
}

function Save({ name, points }: { name: string; points: () => Parameters<typeof batchCSV>[1] }) {
  const save = (): void => {
    const s = useLab.getState();
    download(`neurograph-${s.experiment}-${name}-circuit${s.circuitSeed}-noise${s.noiseSeed}.csv`, batchCSV(s, points()), 'text/csv');
  };
  return (
    <button type="button" className="link" onClick={save}>
      Download {name === 'sweep' ? 'the sweep' : 'these numbers'} (CSV)
    </button>
  );
}
