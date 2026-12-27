'use client';

import { Fragment } from 'react';
import file from '../../docs/validation/recordings.json';
import type { Comparison, Verdict } from '../sim/published.ts';
import { useLab } from '../state/store.ts';
import { Disclosure } from './controls.tsx';
import { num, signed } from './format.ts';

const ROWS = file.rows as Comparison[];
const GROUPS = [...new Set(ROWS.map((r) => r.group))].map((name) => ({ name, rows: ROWS.filter((r) => r.group === name) }));
const agree = (rows: Comparison[], verdict: Verdict = 'agrees'): number => rows.filter((r) => r.verdict === verdict).length;

const value = (x: number | string, unit: string): string => {
  if (typeof x === 'string') return x;
  if (unit === 'change') return `${signed(100 * x, 0)}%`;
  if (unit === 'share') return `${brief(100 * x, x < 0.2 ? 1 : 0)}%`;
  return brief(x, Math.abs(x) >= 1 ? 1 : 2);
};
/** Without the zeros at the end. */
const brief = (x: number, digits: number): string => num(x, [0, 1].find((d) => Number(x.toFixed(d)) === Number(x.toFixed(digits))) ?? digits);
const range = ({ range: r, unit }: Comparison): string => {
  if (!r) return '';
  const [lo, hi] = r;
  if (lo === null || hi === null) return lo === null ? `below ${value(hi!, unit)}` : `above ${value(lo, unit)}`;
  const from = value(lo, unit);
  return `${unit === 'share' || unit === 'change' ? from.replace('%', '') : from} to ${value(hi, unit)}`;
};

const SAYS: Record<Verdict, string> = { agrees: 'Inside the published range', 'right direction': 'Right direction, wrong size', differs: 'Differs' };

/** How far the model matches recordings, in the panel about the model. */
export function Validation() {
  const blind = ROWS.filter((r) => r.blind);
  return (
    <>
      <h3>Compared with recordings</h3>
      <p>
        The model was put through published experiments, under rules fixed beforehand. {agree(ROWS)} of {ROWS.length} measurements agree.
      </p>
      <p>
        Its predictions for silencing or driving interneurons mostly fail. It passes {agree(blind)} of {blind.length} tests, and in {agree(blind, 'right direction')} more the effect has the right sign but falls short.
      </p>
      <button type="button" className="link" onClick={() => useLab.getState().openExperiment('silencing')}>
        Try it in the silencing experiment
      </button>
      <Disclosure title={`All ${ROWS.length} comparisons`}>
        <ul className="verdicts">
          {(Object.keys(SAYS) as Verdict[]).map((v) => (
            <li key={v}>
              <Mark verdict={v} /> {SAYS[v]}
            </li>
          ))}
        </ul>
        <table className="data comparisons">
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Measure</span>
              </th>
              <th scope="col">Recorded</th>
              <th scope="col">Model</th>
              <th scope="col">
                <span className="visually-hidden">Verdict</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {GROUPS.map(({ name, rows }) => (
              <Fragment key={name}>
                <tr className="comparisons-group">
                  <th scope="colgroup" colSpan={4}>
                    {name}
                    {unitOf(rows) && <span>, {unitOf(rows)}</span>}
                  </th>
                </tr>
                {rows.map((r) => (
                  <tr key={r.test}>
                    <th scope="row">{r.link ? <a href={r.link} target="_blank" rel="noreferrer" title={r.source}>{r.test}</a> : <span title={r.source}>{r.test}</span>}</th>
                    <td>
                      {value(r.published, r.unit)}
                      {r.range && typeof r.published !== 'string' && <small>{range(r)}</small>}
                    </td>
                    <td>{value(r.model, r.unit)}</td>
                    <td>
                      <Mark verdict={r.verdict} label />
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Disclosure>
    </>
  );
}

const unitOf = (rows: Comparison[]): string => ({ change: '', share: '', ratio: '' })[rows[0].unit] ?? rows[0].unit;

function Mark({ verdict, label }: { verdict: Verdict; label?: boolean }) {
  return (
    <svg className="verdict" width="11" height="11" viewBox="0 0 11 11" role={label ? 'img' : undefined} aria-label={label ? SAYS[verdict] : undefined} aria-hidden={label ? undefined : true}>
      <circle cx="5.5" cy="5.5" r="4.5" fill={verdict === 'agrees' ? 'currentColor' : 'none'} stroke="currentColor" />
      {verdict === 'right direction' && <path d="M5.5,1a4.5,4.5 0 0 1 0,9z" fill="currentColor" />}
    </svg>
  );
}
