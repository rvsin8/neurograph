'use client';

import { useMemo } from 'react';
import { fitDistance } from '../render/view.ts';
import { viewport } from '../render/viewport.ts';
import { DYNAMICS, POPULATIONS } from '../sim/cells.ts';
import { DT, type Circuit } from '../sim/circuit/build.ts';
import { toSWC } from '../sim/circuit/swc.ts';
import { CH } from '../sim/recorder.ts';
import { useLab } from '../state/store.ts';
import { Button, Disclosure, Icon, IconButton, Slider, Toggle } from './controls.tsx';
import { download } from './download.ts';
import { num } from './format.ts';
import { Live } from './live.tsx';
import { PopulationMaps } from './PopulationMaps.tsx';
import { CellTraces, PopulationTraces, TraceKey } from './Traces.tsx';

const percent = (v: number): string => `${Math.round(v)}%`;

function lookAt(points: { x: number; y: number; z: number }[], size: number): void {
  const { controls } = viewport;
  if (!controls) return;
  const c = points.reduce((s, p) => ({ x: s.x + p.x / points.length, y: s.y + p.y / points.length, z: s.z + p.z / points.length }), { x: 0, y: 0, z: 0 });
  void controls.moveTo(c.x, c.y, c.z, true);
  void controls.dollyTo(fitDistance(size, size, innerWidth, innerHeight, { top: 0, bottom: innerHeight * 0.2, left: 0, right: 0 }), true);
}

export function Inspector() {
  const selection = useLab((s) => s.selection);
  const circuit = useLab((s) => s.assets?.circuit);
  if (!selection || !circuit) return null;
  return selection.kind === 'cell' ? <CellInspector key={`c${selection.id}`} circuit={circuit} id={selection.id} /> : <PopulationInspector key={`p${selection.pop}`} circuit={circuit} pop={selection.pop} />;
}

function Heading({ title, sign, subtitle }: { title: string; sign: 1 | -1; subtitle: string }) {
  return (
    <header className="panel-header inspector-header">
      <div>
        <h2>
          <i className={`dot ${sign > 0 ? 'excitatory' : 'inhibitory'}`} aria-hidden="true" />
          {title}
        </h2>
        <p>{subtitle}</p>
      </div>
      <IconButton label="Close inspector" onClick={() => useLab.getState().select(null)}>
        <Icon name="close" />
      </IconButton>
    </header>
  );
}

function Stimulate({ what }: { what: string }) {
  const amplitude = useLab((s) => s.amplitude);
  const duration = useLab((s) => s.duration);
  const { setStimulus, stimulate } = useLab.getState();
  return (
    <section className="stimulate" aria-label="Stimulate">
      <Slider live label="Current" value={amplitude} min={-400} max={1000} step={20} mark={0} format={(v) => `${num(v, 0)} pA`} onChange={(v) => setStimulus({ amplitude: v })} />
      <Slider live label="Duration" value={duration} min={1} max={500} step={1} format={(v) => `${v} ms`} onChange={(v) => setStimulus({ duration: v })} />
      <Button kind="primary" disabled={amplitude === 0} onClick={stimulate}>
        {amplitude < 0 ? 'Silence' : 'Stimulate'} {what}
      </Button>
    </section>
  );
}

function CellInspector({ circuit, id }: { circuit: Circuit; id: number }) {
  const cell = circuit.cells[id];
  const pop = POPULATIONS[cell.pop];
  const isolated = useLab((s) => s.isolated);
  const { select, setIsolated } = useLab.getState();
  const at = (channel: number): number => {
    const { session, playback } = useLab.getState();
    if (!session || !playback) return 0;
    const f = Math.min(session.rec.frameCount - 1, Math.floor(playback.view / 5));
    return session.rec.sample(id, channel, Math.max(session.rec.firstFrame, f));
  };
  const lastSpike = (): string => {
    const { session, playback } = useLab.getState();
    if (!session || !playback) return '';
    const k = session.rec.spikesUpTo(id, playback.view);
    return k === 0 ? 'none yet' : `${((playback.view - session.rec.byCell[id][k - 1]) * DT).toFixed(1)} ms ago`;
  };
  const t = circuit.neurons;
  const params: [string, number, string][] = [
    ['C', t.C[id], 'pF'],
    ['k', t.k[id], 'nS/mV'],
    ['v_r', t.vr[id], 'mV'],
    ['v_t', t.vt[id], 'mV'],
    ['v_peak', t.vpeak[id], 'mV'],
    ['a', t.a[id], '1/ms'],
    ['b', t.b[id], 'nS'],
    ['c', t.c[id], 'mV'],
    ['d', t.d[id], 'pA'],
  ];
  return (
    <>
      <Heading title={cell.label} sign={cell.sign} subtitle={`${pop.name}, ${cell.sign > 0 ? 'excitatory' : 'inhibitory'}`} />
      <dl className="readouts">
        <div>
          <dt>Potential</dt>
          <dd>
            <Live read={() => `${num(at(CH.v))} mV`} />
          </dd>
        </div>
        <div>
          <dt>Last spike</dt>
          <dd>
            <Live read={lastSpike} />
          </dd>
        </div>
      </dl>
      <CellTraces id={id} />
      <TraceKey sign={cell.sign} conductance />
      <Stimulate what="this cell" />
      <div className="row">
        <Toggle label="Show only connected cells" checked={isolated} onChange={() => setIsolated(!isolated)} />
      </div>
      <Connections circuit={circuit} id={id} />
      <Disclosure title="Model parameters">
        <p>
          {DYNAMICS[cell.dynamics].name} neuron, Izhikevich (2007) figure {DYNAMICS[cell.dynamics].figure}. Values vary slightly from cell to cell.
        </p>
        <dl className="parameters">
          {params
            .filter(([n]) => cell.dynamics !== 'FS' || (n !== 'b' && n !== 'd'))
            .map(([name, value, unit]) => {
              const [base, sub] = name.split('_');
              return (
                <div key={name}>
                  <dt>
                    <i>{base}</i>
                    {sub && <sub>{sub}</sub>}
                  </dt>
                  <dd>
                    {num(value, Math.abs(value) < 1 ? 3 : 1)} {unit}
                  </dd>
                </div>
              );
            })}
        </dl>
      </Disclosure>
      <Disclosure title="Anatomy">
        <dl className="parameters wide">
          <div>
            <dt>Depth below pia</dt>
            <dd>{Math.round(-cell.soma.y)} µm</dd>
          </div>
          <div>
            <dt>Dendrite length</dt>
            <dd>{(cell.dendrites.length / 1000).toFixed(2)} mm</dd>
          </div>
          <div>
            <dt>Axon length in slice</dt>
            <dd>{(cell.axon.length / 1000).toFixed(2)} mm</dd>
          </div>
          <div>
            <dt>Longest conduction delay</dt>
            <dd>{longestDelay(circuit, id).toFixed(1)} ms</dd>
          </div>
        </dl>
        <Button onClick={() => download(`${cell.label}.swc`, toSWC(cell))}>Download morphology (SWC)</Button>
      </Disclosure>
      <div className="row links">
        <button type="button" className="link" onClick={() => lookAt([cell.soma], 210)}>
          Move camera here
        </button>
        <button type="button" className="link" onClick={() => select({ kind: 'population', pop: cell.pop })}>
          All {pop.name} cells
        </button>
      </div>
    </>
  );
}

function longestDelay(c: Circuit, id: number): number {
  let d = 0;
  for (let k = c.outStart[id]; k < c.outStart[id + 1]; k++) d = Math.max(d, c.synapses.delay[k]);
  return d * DT;
}

function Connections({ circuit, id }: { circuit: Circuit; id: number }) {
  useLab((s) => s.revision);
  const rows = useMemo(() => {
    const strength = (q: number): number => {
      const k = circuit.connections[q];
      let g = 0;
      for (let s = k.first; s < k.first + k.count; s++) g += circuit.synapses.g[s];
      return g;
    };
    const list = (ids: number[], other: 'pre' | 'post') =>
      ids.map((q) => ({ q, cell: circuit.cells[circuit.connections[q][other]], g: strength(q), contacts: circuit.connections[q].count })).sort((a, b) => a.cell.id - b.cell.id);
    return { in: list(circuit.incoming[id], 'pre'), out: list(circuit.outgoing[id], 'post') };
  }, [circuit, id]);
  return (
    <>
      <Disclosure title={`Inputs from ${rows.in.length} cells`}>
        <ConnectionList rows={rows.in} direction="from" />
      </Disclosure>
      <Disclosure title={`Outputs to ${rows.out.length} cells`}>
        <ConnectionList rows={rows.out} direction="to" />
      </Disclosure>
    </>
  );
}

function ConnectionList({ rows, direction }: { rows: { q: number; cell: Circuit['cells'][number]; g: number; contacts: number }[]; direction: 'from' | 'to' }) {
  const session = useLab((s) => s.session);
  const { select, setConnection } = useLab.getState();
  if (!session) return null;
  if (rows.length === 0) return <p>None inside this slice.</p>;
  return (
    <ul className="connections">
      {rows.map(({ q, cell, g, contacts }) => {
        const scale = session.test.connectionScale[q];
        return (
          <li key={q}>
            <button type="button" className="link" onClick={() => select({ kind: 'cell', id: cell.id })} title={`${contacts} contacts`}>
              <i className={`dot ${cell.sign > 0 ? 'excitatory' : 'inhibitory'}`} aria-hidden="true" />
              {cell.label}
            </button>
            <Slider label={`Strength ${direction} ${cell.label}`} value={Math.round(scale * 100)} min={0} max={200} step={10} mark={100} format={(v) => `${num((g * v) / 100)} nS`} onChange={(v) => setConnection(q, v / 100)} />
            <button type="button" className="link" onClick={() => setConnection(q, scale === 0 ? 1 : 0)} aria-label={`${scale === 0 ? 'Restore' : 'Cut'} connection ${direction} ${cell.label}`}>
              {scale === 0 ? 'Restore' : 'Cut'}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function PopulationInspector({ circuit, pop }: { circuit: Circuit; pop: number }) {
  useLab((s) => s.revision);
  const p = POPULATIONS[pop];
  const isolated = useLab((s) => s.isolated);
  const session = useLab((s) => s.session);
  const { select, setIsolated, setPathway } = useLab.getState();
  const cells = useMemo(() => circuit.cells.filter((c) => c.pop === pop), [circuit, pop]);
  const pathways = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of circuit.connections) {
      const k = `${circuit.cells[c.pre].pop}>${circuit.cells[c.post].pop}`;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    return [...n].map(([k, count]) => ({ pre: Number(k.split('>')[0]), post: Number(k.split('>')[1]), count })).sort((a, b) => a.pre - b.pre || a.post - b.post);
  }, [circuit]);
  const list = (rows: typeof pathways, other: 'pre' | 'post') => (
    <ul className="connections">
      {rows.map((r) => {
        const o = POPULATIONS[r[other]];
        const scale = session ? session.test.pathway[r.pre * POPULATIONS.length + r.post] : 1;
        return (
          <li key={`${r.pre}-${r.post}`}>
            <button type="button" className="link" onClick={() => select({ kind: 'population', pop: r[other] })} title={`${r.count} connections`}>
              <i className={`dot ${o.sign > 0 ? 'excitatory' : 'inhibitory'}`} aria-hidden="true" />
              {o.short}
            </button>
            <Slider label={`Strength ${other === 'pre' ? 'from' : 'to'} ${o.name}`} value={Math.round(scale * 100)} min={0} max={200} step={5} mark={100} format={percent} onChange={(v) => setPathway(r.pre, r.post, v / 100)} />
            <button type="button" className="link" onClick={() => setPathway(r.pre, r.post, scale === 0 ? 1 : 0)} aria-label={`${scale === 0 ? 'Restore' : 'Cut'} pathway ${other === 'pre' ? 'from' : 'to'} ${o.name}`}>
              {scale === 0 ? 'Restore' : 'Cut'}
            </button>
          </li>
        );
      })}
    </ul>
  );
  const inputs = pathways.filter((r) => r.post === pop);
  const outputs = pathways.filter((r) => r.pre === pop);
  return (
    <>
      <Heading title={`${p.name} cells`} sign={p.sign} subtitle={`${p.count} cells, ${DYNAMICS[p.dynamics].name.toLowerCase()}`} />
      <p>{p.about}</p>
      <PopulationTraces pop={pop} />
      <TraceKey sign={p.sign} conductance={false} />
      <Stimulate what={`all ${p.count} cells`} />
      <div className="row">
        <Toggle label="Show only this population" checked={isolated} onChange={() => setIsolated(!isolated)} />
      </div>
      <Disclosure title="Population activity and wiring"><PopulationMaps circuit={circuit} pop={pop} /></Disclosure>
      <Disclosure title={`Inputs from ${inputs.length} populations`}>{list(inputs, 'pre')}</Disclosure>
      <Disclosure title={`Outputs to ${outputs.length} populations`}>{list(outputs, 'post')}</Disclosure>
      <Disclosure title="Cells">
        <ul className="members">
          {cells.map((c) => (
            <li key={c.id}>
              <button type="button" className="link" onClick={() => select({ kind: 'cell', id: c.id })}>
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      </Disclosure>
    </>
  );
}
