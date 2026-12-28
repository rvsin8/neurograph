'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import report from '../../research/pilot/results/report.json';
import ledger from '../../research/audits/ng-allen/events/ledger.json';
import { evidenceRows, lossParts, evidenceScale, METRICS, type EvidenceMetric } from './evidence-model.ts';

const study = report.primary;
const audit = ledger.primary;
const example = ledger.eventBearingExample;
const parts = lossParts(study);
const pct = (n:number, total:number) => total > 0 ? Math.max(0, Math.min(100, 100*n/total)) : 0;
const valueText = (n:number|null, digits=2) => n === null ? '—' : n.toFixed(digits);
const modelColor = (key:string) => key === 'lif' ? 'var(--ev-accent)' : 'var(--ev-muted)';
const repo = 'https://github.com/rvsin8/neurograph/blob/d8b05a10551095f1db988622c15eba49859aa2e1/';

/** Read-only, native modal: the live network and its recorder remain separate. */
export function EvidenceConsole() {
  const dialog = useRef<HTMLDialogElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const [metric, setMetric] = useState<EvidenceMetric>('loss');
  const [donor, setDonor] = useState<number|null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);
  const rows=evidenceRows(study,metric,donor);
  const max=evidenceScale(rows.flatMap(r=>[r.value,...(r.interval??[])]),metric);
  const donorAudit=donor===null?null:audit.perDonor.find(row=>row.donor===donor);
  const observed=donorAudit?.recorded??audit.recorded;
  const simulated=donorAudit?.lif??audit.models.lif;
  const eventMax=Math.max(1,observed,simulated);
  const selectedCommands=donorAudit?.commands??audit.commands;
  const activeCommands=ledger.commands.filter(row=>row.primary&&row.recorded>0&&(donor===null||row.donor===donor));
  const metricCommands=metric==='f1Active'?activeCommands.length:selectedCommands;
  const metricDonors=metric==='f1Active'?new Set(activeCommands.map(row=>row.donor)).size:donor===null?study.n:1;
  const close=()=>{dialog.current?.close();};
  return <>
    <button ref={launch} type="button" className="ev-launch" onClick={()=>setOpen(true)}>
      <span className="ev-launch-main"><strong>Open evidence console</strong><small>NG-Allen-1 · archived analysis</small></span>
      <span aria-hidden="true">↗</span>
    </button>
    <dialog ref={dialog} className="ev-console" aria-labelledby="ev-title" onKeyDown={e=>e.stopPropagation()} onClose={()=>{setOpen(false);launch.current?.focus();}}>
      {open&&<>
      <div className="ev-shell">
        <header className="ev-header">
          <div><p className="ev-eyebrow">NEUROGRAPH / RESEARCH CONSOLE / NG-ALLEN-1</p><h2 id="ev-title">When accuracy is misleading.</h2><p>Archived mouse-neuron donor study. Not connected to the live cortical simulation.</p></div>
          <button type="button" className="ev-close" autoFocus onClick={close} aria-label="Close evidence console">Close <span aria-hidden="true">×</span></button>
        </header>
        <section className="ev-status" aria-label="Study verdict and scope">
          <div className="ev-verdict"><span>PREREGISTERED VERDICT</span><strong>STOP</strong><small>Constrained fit did not beat either fitted alternative.</small></div>
          <div><span>HELD-OUT DONORS</span><strong>{study.n}</strong><small>Unseen donor groups</small></div>
          <div><span>PRIMARY COMMANDS</span><strong>{audit.commands}</strong><small>One-second Long Square pulses</small></div>
          <div><span>ARCHIVE</span><strong>{report.primary.commands+report.secondary.commands}</strong><small>Primary + secondary commands</small></div>
        </section>
        <div className="ev-grid">
          <section className="ev-panel" aria-labelledby="ev-rank-title">
            <div className="ev-panel-heading"><span className="ev-index">01 / MODEL COMPARISON</span><h3 id="ev-rank-title">Four models, different answers.</h3>
              <p>Choose a metric or inspect one donor. The original score and test stay frozen.</p>
            </div>
            <div className="ev-inputs">
              <label>Metric<select aria-label="Evidence metric" value={metric} onChange={e=>setMetric(e.target.value as EvidenceMetric)}>{Object.entries(METRICS).map(([k,m])=><option key={k} value={k}>{m.label}</option>)}</select></label>
              <label>Scope<select aria-label="Evidence donor" value={donor??'all'} onChange={e=>setDonor(e.target.value==='all'?null:Number(e.target.value))}><option value="all">All held-out donors</option>{study.donors.map(row=><option key={row.donor} value={row.donor}>{row.donor}</option>)}</select></label>
            </div>
            <p className="ev-chart-meta">{METRICS[metric].help} {METRICS[metric].direction==='lower'?'Lower is better.':'Higher is better.'} {metric==='f1Active'&&'A dash means not estimated: no recorded-active commands. '} {donor===null?'Whiskers: 95% donor bootstrap intervals.':'Donor-level point estimates; no confidence interval.'}</p>
            <p className="ev-chart-meta">{metricCommands} {metric==='f1Active'?'recorded-active':'primary'} commands · {metricDonors} {metricDonors===1?'donor':'donors'}</p>
            <div className="ev-chart" aria-label={METRICS[metric].label} role="group">
              {rows.map(row=><div className="ev-chart-row" key={row.key}><span>{row.label}</span><div className="ev-track" aria-hidden="true">
                {row.value!==null&&<><i className="ev-fill" style={{width:pct(row.value,max)+'%',background:modelColor(row.key)}}/>{typeof row.interval?.[0]==='number'&&typeof row.interval[1]==='number'&&<i className="ev-ci" style={{left:pct(row.interval[0],max)+'%',width:pct(row.interval[1]-row.interval[0],max)+'%'}}/>}</>}
              </div><output aria-label={row.value===null?'Not estimated':undefined}>{valueText(row.value,metric==='f1Active'?3:2)}</output></div>)}
              <div className="ev-axis"><span/><div><span>0</span><span>{valueText(max,metric==='f1Active'?0:1)} {METRICS[metric].unit}</span></div><span/></div>
            </div>
            <details className="ev-details"><summary>Exact values and confidence intervals</summary><table><thead><tr><th>Model</th><th>Estimate</th><th>95% interval</th></tr></thead><tbody>{rows.map(row=><tr key={row.key}><th scope="row">{row.label}</th><td>{valueText(row.value,3)}</td><td>{row.interval?row.interval.map(v=>valueText(v,3)).join(' – '):'Not estimated'}</td></tr>)}</tbody></table></details>
          </section>
          <section className="ev-panel" aria-labelledby="ev-count-title">
            <div className="ev-panel-heading"><span className="ev-index">02 / SPIKE FIDELITY</span><h3 id="ev-count-title">Recorded versus fitted activity.</h3><p>{selectedCommands} archived primary commands{donor===null?' across all 16 donors':` for donor ${donor}`}.</p></div>
            <div className="ev-counts"><div><span>RECORDED</span><strong>{observed}</strong></div><div><span>FITTED LIF</span><strong className="ev-accent">{simulated}</strong></div></div>
            <div className="ev-event-lines"><div><span>Recorded</span><i><b style={{width:pct(observed,eventMax)+'%'}}/></i></div><div><span>Fitted LIF</span><i><b className="ev-lif" style={{width:pct(simulated,eventMax)+'%'}}/></i></div></div>
            <p className="ev-caption">Count difference: {observed-simulated} (recorded minus fitted). {observed>simulated?'Fitted LIF produced fewer events.':observed<simulated?'Fitted LIF produced extra events.':'Counts are equal.'} This is not a count of unmatched individual events.</p>
            {donor===null&&<p className="ev-finding">Only {audit.matched5ms} one-to-one pairs match within 5 ms. The upper bound at any tolerance is {audit.maxPairsAnyTolerance}. Low voltage error does not establish spike fidelity.</p>}
            <h4>One actual archived command · +{example.amplitude} pA</h4><p className="ev-caption">Donor {example.donor} · sweep {example.sweep} · {example.recorded.length} recorded / {example.lif.length} fitted events. Fixed example regardless of scope.</p>
            <svg className="ev-raster" viewBox="0 0 500 102" role="img" aria-label="Recorded and fitted LIF event timestamps over one second">
              {[0,250,500,750,1000].map(t=><g key={t}><line x1={90+t*.395} x2={90+t*.395} y1="7" y2="75" stroke="var(--ev-line)"/><text x={90+t*.395} y="94" textAnchor="middle">{t}</text></g>)}
              <text x="0" y="27">Recorded</text><text x="0" y="61">Fitted LIF</text>
              {example.recorded.map(e=><line key={e.ms} x1={90+e.ms*.395} x2={90+e.ms*.395} y1="10" y2="33" stroke="var(--ev-ink)" strokeWidth="2"/>)}
              {example.lif.map(e=><line key={e.ms} x1={90+e.ms*.395} x2={90+e.ms*.395} y1="44" y2="67" stroke="var(--ev-accent)" strokeWidth="2"/>)}
            </svg><p className="ev-caption">Time after stimulus onset (ms). Event times are archived timestamps, not inferred from the downsampled voltage plot.</p>
          </section>
          <section className="ev-panel ev-wide" aria-labelledby="ev-decompose-title">
            <div className="ev-panel-heading"><span className="ev-index">03 / SCORE ANATOMY</span><h3 id="ev-decompose-title">Why fitted LIF wins the score.</h3><p>Fixed aggregate across the 16 donors; the bar’s two segments use the original combined-loss convention. This is descriptive, not a new superiority test.</p></div>
            <div className="ev-decomposition">{parts.map(part=><div key={part.key}><span>{part.label}</span><div className="ev-stack" style={{'--total':pct(part.combined,Math.max(...parts.map(p=>p.combined)))+'%'} as CSSProperties}><i style={{flex:part.voltage}}/><i style={{flex:part.weightedCount}}/></div><strong>{part.combined.toFixed(2)}</strong><small>{part.voltage.toFixed(2)} voltage + {part.weightedCount.toFixed(2)} count</small></div>)}</div>
            <div className="ev-stack-legend"><span><i/>Voltage RMSE</span><span><i/>Weighted spike count error</span></div>
            <p className="ev-finding">Fitted LIF has the smallest voltage RMSE and the largest mean absolute spike-count error of the four models. The formula gives 10 excess or missing spikes the same weight as 1 mV error.</p>
          </section>
        </div>
        <footer className="ev-footer"><div><span className="ev-index">EVIDENCE BOUNDARY</span><p>Native recordings were not re-extracted during this audit. Recorded event counts are based on archived timestamps; fitted LIF events were regenerated from frozen drive. No cross-laboratory replication, clinical validity or GPU performance claim.</p></div><div><a href={repo+'research/pilot/PROTOCOL.md'} target="_blank" rel="noreferrer">Frozen protocol ↗</a><a href={repo+'research/pilot/results/report.json'} target="_blank" rel="noreferrer">Raw statistical report ↗</a><a href={repo+'research/audits/ng-allen/events/README.md'} target="_blank" rel="noreferrer">Event audit ↗</a><button type="button" className="ev-close ev-return" onClick={close}>Return to simulation <span aria-hidden="true">↙</span></button></div></footer>
      </div>
      </>}
    </dialog>
  </>;
}
