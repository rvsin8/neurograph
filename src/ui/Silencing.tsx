'use client';

import { POPULATIONS } from '../sim/cells.ts';
import { PUBLISHED_DOSE } from '../sim/experiments.ts';
import { judgeChange, PERTURBATIONS, STUDIES } from '../sim/published.ts';
import { REPEATS, useLab } from '../state/store.ts';
import { Button } from './controls.tsx';
import { num } from './format.ts';

const LAYERS = ['L2/3', 'L4', 'L5'];
const TYPES = ['Excitatory', 'Basket', 'Martinotti'];
const typeOf = (key: string): string => (key.endsWith('PV') ? 'Basket' : key.endsWith('SST') ? 'Martinotti' : 'Excitatory');

/** Which cells to silence: one choice per layer and type. */
export function CellPicker({ value }: { value: number }) {
  return (
    <table className="matrix picker" aria-label="Cells to silence">
      <thead>
        <tr>
          <th scope="col" className="matrix-label">
            Cells to silence
          </th>
          {TYPES.map((t) => (
            <th key={t} scope="col">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {LAYERS.map((layer) => (
          <tr key={layer}>
            <th scope="row">{layer.replace('L', 'Layer ')}</th>
            {TYPES.map((type) => {
              const i = POPULATIONS.findIndex((p) => p.layer === layer && typeOf(p.key) === type);
              if (i < 0) return <td key={type} />;
              const p = POPULATIONS[i];
              return (
                <td key={type}>
                  <button type="button" aria-pressed={i === value} aria-label={`${p.name}, ${p.count} cells`} data-sign={p.sign > 0 ? 'excitatory' : 'inhibitory'} onClick={() => useLab.getState().setValue('cells', i)}>
                    {p.count}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const percent = (x: number): string => `${x > 0 ? '+' : ''}${num(100 * x, 0)}%`;
/** Range of the plot below the table, as a share of the control rate */
const FROM = -0.5;
const TO = 1.5;
const W = 300;
const X = (x: number): number => (W * (Math.min(TO, Math.max(FROM, x)) - FROM)) / (TO - FROM);

/** Are there recordings of these cells being silenced? */
export const isPublished = (pop: number): boolean => POPULATIONS[pop].key in PUBLISHED_DOSE;

/** What happened when the same cells were silenced in tissue, beside what the model does. */
export function Published({ pop }: { pop: number }) {
  const rep = useLab((s) => s.replicates);
  const current = useLab((s) => s.values.silencing.current);
  const { repeat, setValue } = useLab.getState();
  const dose = PUBLISHED_DOSE[POPULATIONS[pop].key];
  const p = PERTURBATIONS.find((q) => q.id === dose?.id);
  if (!dose || !p) return <p>No published experiment to compare with was found for these cells.</p>;
  const study = STUDIES[p.study];
  const readout = POPULATIONS.find((q) => q.key === p.readout)!.name;
  const sign = POPULATIONS.find((q) => q.key === p.readout)!.sign > 0 ? 'excitatory' : 'inhibitory';
  const [target, other] = rep.status === 'done' ? [rep.rows[0], rep.rows.find((r) => r.label === readout)!] : [null, null];
  const model = target && other ? { dose: target.diff / target.control, change: other.diff / other.control, ci: other.ci / other.control } : null;
  const verdict = model && { agrees: 'The model lies within the published interval.', 'right direction': 'The model changes in the same direction, but by a different amount.', differs: 'The model does not show the published effect.' }[judgeChange(p, model)];
  return (
    <div className="published">
      <table className="data">
        <caption>
          <a className="link" href={study.link} target="_blank" rel="noreferrer">
            {study.cite}
          </a>{' '}
          did this in {study.tissue}
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Source</span>
            </th>
            <th scope="col">Silenced cells</th>
            <th scope="col">{readout}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              <i className="dot control" />
              Recorded
            </th>
            <td>{percent(p.dose)}</td>
            <td>{percent(p.change)}</td>
          </tr>
          <tr>
            <th scope="row">
              <i className={`dot ${sign}`} />
              Model
            </th>
            <td>{model ? percent(model.dose) : '\u2013'}</td>
            <td>{model ? `${percent(model.change)} ± ${num(100 * model.ci, 0)}%` : '\u2013'}</td>
          </tr>
        </tbody>
      </table>
      <svg viewBox={`0 0 ${W} 46`} role="img" aria-label={`Change of ${readout} firing. Recorded ${percent(p.change)}, 95% interval ${percent(p.interval[0])} to ${percent(p.interval[1])}.${model ? ` Model ${percent(model.change)}, plus or minus ${num(100 * model.ci, 0)}%.` : ''}`}>
        <path d={`M${X(0)},0V30`} stroke="var(--hair-strong)" />
        <path d={`M${X(p.interval[0])},9H${X(p.interval[1])}`} stroke="var(--control)" strokeWidth="2" />
        <circle cx={X(p.change)} cy="9" r="4" fill="var(--control)" />
        {model && (
          <>
            <path d={`M${X(model.change - model.ci)},23H${X(model.change + model.ci)}`} stroke="var(--warm)" strokeWidth="2" />
            <circle cx={X(model.change)} cy="23" r="4" fill="var(--warm)" />
          </>
        )}
        {[-0.5, 0, 0.5, 1, 1.5].map((x) => (
          <text key={x} x={X(x)} y="44" textAnchor={x === FROM ? 'start' : x === TO ? 'end' : 'middle'}>
            {x === 0 ? 'no change' : percent(x)}
          </text>
        ))}
      </svg>
      {verdict && <p className="published-verdict">{verdict}</p>}
      {(current !== dose.current || !model) && (
        <div className="row">
          {current !== dose.current && <Button onClick={() => setValue('current', dose.current)}>Match the recorded dose</Button>}
          {!model && rep.status !== 'running' && <Button onClick={repeat}>Repeat with {REPEATS} noise seeds</Button>}
        </div>
      )}
    </div>
  );
}
