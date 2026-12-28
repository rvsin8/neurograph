'use client';

import { useState } from 'react';
import study from '../../research/results/study.json';
import transfer from '../../research/results/transfer.json';
import replication from '../../research/results/replication.json';
import donors from '../../research/donors.json';
import { Disclosure } from './controls.tsx';
import { download } from './download.ts';
import { num } from './format.ts';

const revision = '9c2113f20abdbec9c10a7ec18c0aaad93e7bbb88';
const cells = Object.entries(transfer.retained);
const comparisons = [
  ['intact_pattern', 'Intact'],
  ['intact_sum', 'Total spikes only'],
  ['partial_frozen', 'Half cut, fixed'],
  ['partial_pattern', 'Half cut, refit'],
  ['direct_pattern', 'Direct only'],
  ['disconnected_pattern', 'All cut'],
] as const;

/** Archived estimates are deliberately separate from the active session. */
export function Research() {
  const [index, choose] = useState(0);
  const [id, cell] = cells[index];
  const file = donors.find(d => String(d.specimen) === id)?.file;
  const [wiring, select] = useState('all');
  const runs = Object.entries(replication.runs);
  const row = runs.find(([seed]) => wiring === seed)?.[1];
  const save = (name: string, data: object) => download('neurograph-' + name + '.json',
    JSON.stringify({ revision, protocol: 'research/protocol.md', ...data }, null, 2), 'application/json');

  return <>
    <h3>Archived experiments</h3>
    <p>These results come from fixed protocols at revision <code>{revision.slice(0,7)}</code>. Changing the live circuit leaves them unchanged.</p>
    <Disclosure title="Does a fit transfer to other cells?">
      <p>We scaled current by {study.allen.gain} in a low-threshold spiking cell fitted to nine pulses from Allen Cell Types specimen 464212183. Across four new donors, mean absolute error rose from {num(transfer.mae.nominal[0],2)} to {num(transfer.mae.fitted[0],2)} spikes per pulse compared with the original model.</p>
      <label>Allen specimen{' '}
        <select value={index} onChange={e => choose(Number(e.target.value))}>
          {cells.map(([key], i) => <option key={key} value={i}>{key}</option>)}
        </select>
      </label>
      <p>One-second pulses · {cell.pA.length} currents · <a href={'https://api.brain-map.org/api/v2/well_known_file_download/' + file}>Source NWB</a></p>
      <table className="data" aria-label="Spike counts per pulse">
        <thead><tr><th>pA</th><th>Observed</th><th>Original</th><th>Scaled</th></tr></thead>
        <tbody>{cell.pA.map((current, i) => <tr key={current}>
          <th scope="row">{num(current,0)}</th>
          <td>{cell.recorded[i]}</td><td>{cell.predictions.nominal[i]}</td><td>{cell.predictions.fitted[i]}</td>
        </tr>)}</tbody>
      </table>
      <p>Small sample. The paired 95% bootstrap interval across donors includes zero. One additional recording exceeded the 100 MB download limit.</p>
      <button type="button" className="link" onClick={() => save('transfer', { training: study.allen, donors, transfer })}>Save transfer results</button>
    </Disclosure>
    <Disclosure title="Can spikes identify an input after damage?">
      <p>Two disjoint groups of 12 layer 4 excitatory cells received the same pulse in separate trials. A linear classifier used 60 ms of spike counts from 70 other cells. Chance accuracy is 50%.</p>
      <label>Wiring{' '}
        <select value={wiring} onChange={e => select(e.target.value)}>
          <option value="all">All 12 circuits</option>
          {runs.map(([seed]) => <option key={seed} value={seed}>Seed {seed}</option>)}
        </select>
      </label>
      <table className="data" aria-label="Held-out classification accuracy">
        <thead><tr><th>Condition</th><th>Correct</th>{!row && <th>95% interval</th>}</tr></thead>
        <tbody>{comparisons.map(([key, name]) => {
          const [mean, lo, hi] = replication.summary[key];
          return <tr key={key}>
            <th scope="row">{name}</th><td>{num(100*(row ? row[key] : mean))}%</td>
            {!row && <td>{num(100*lo)}–{num(100*hi)}</td>}
          </tr>;
        })}</tbody>
      </table>
      <p>Each circuit used 40 training and 40 test pairs. Intervals resample circuits. Fixing the decoder after cutting half the connections hurt accuracy. Refitting recovered much of the loss. Direct input-to-output connections alone performed similarly to the full circuit.</p>
      <button type="button" className="link" onClick={() => save('decoder', { replication })}>Save decoder results</button>
    </Disclosure>
  </>;
}
