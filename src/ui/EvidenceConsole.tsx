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
    if (open && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      dialog.current.scrollTop = 0;
    }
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
  const close = () => dialog.current?.close();
  const jump = (id: string) => {
    const title = dialog.current?.querySelector<HTMLElement>('#' + id);
    title?.focus({ preventScroll: true });
    title?.scrollIntoView({ block: 'start' });
  };
  return <>
    <button ref={launch} type="button" className="ev-launch" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <span className="ev-launch-main"><strong>Open evidence console</strong><small>NG-Allen-1 · archived analysis</small></span>
      <span aria-hidden="true">→</span>
    </button>
    <dialog ref={dialog} className="ev-console" aria-labelledby="ev-title" onKeyDown={e=>e.stopPropagation()} onClick={e=>{if(e.target===e.currentTarget) close();}} onClose={()=>{setOpen(false);launch.current?.focus();}}>
      {open&&<>
      <div className="ev-shell">
        <header className="ev-header">
          <div className="ev-heading">
            <div>
              <p className="ev-eyebrow">NG-Allen-1 · Archived mouse recordings</p>
              <h2 id="ev-title">When accuracy is misleading.</h2>
            </div>
            <button type="button" className="ev-close" autoFocus onClick={close} aria-label="Close evidence console">
              <span className="ev-close-text">Close</span><span aria-hidden="true">×</span>
            </button>
          </div>
          <nav className="ev-jump" aria-label="Evidence sections">
            <button type="button" onClick={() => jump('ev-rank-title')}>Models</button>
            <button type="button" onClick={() => jump('ev-count-title')}>Spikes</button>
            <button type="button" onClick={() => jump('ev-decompose-title')}>Loss</button>
          </nav>
        </header>
        <section className="ev-status" aria-label="Study verdict and scope">
          <div className="ev-verdict"><span>Preregistered verdict</span><strong>STOP</strong><small>The constrained fit did not beat either fitted alternative.</small></div>
          <div><span>Held-out donors</span><strong>{study.n}</strong><small>One cell per mouse</small></div>
          <div><span>Primary commands</span><strong>{audit.commands}</strong><small>One-second Long Square pulses</small></div>
          <div><span>All commands</span><strong>{report.primary.commands+report.secondary.commands}</strong><small>Includes {report.secondary.commands} Noise 1 sweeps</small></div>
        </section>
        <div className="ev-grid">
          <section className="ev-panel" aria-labelledby="ev-rank-title">
            <div className="ev-panel-heading"><h3 id="ev-rank-title" tabIndex={-1}>Compare four models</h3>
              <p>Change the metric or donor to explore the archived scores. The live circuit stays separate.</p>
            </div>
            <div className="ev-inputs">
              <label>Metric<select aria-label="Evidence metric" value={metric} onChange={e=>setMetric(e.target.value as EvidenceMetric)}>{Object.entries(METRICS).map(([k,m])=><option key={k} value={k}>{m.label}</option>)}</select></label>
              <label>Scope<select aria-label="Evidence donor" value={donor??'all'} onChange={e=>setDonor(e.target.value==='all'?null:Number(e.target.value))}><option value="all">All held-out donors</option>{study.donors.map(row=><option key={row.donor} value={row.donor}>{row.donor}</option>)}</select></label>
            </div>
            <p className="ev-chart-meta">{METRICS[metric].help} {METRICS[metric].direction==='lower'?'Lower is better.':'Higher is better.'} {metric==='f1Active'&&'A dash means no recorded command had spikes. '} {donor===null?'Whiskers show 95% donor bootstrap intervals.':'Donor-level point estimates have no confidence interval.'}</p>
            <p className="ev-chart-meta" role="status">{metricCommands} {metric==='f1Active'?'recorded-active':'primary'} commands · {metricDonors} {metricDonors===1?'donor':'donors'}</p>
            <div className="ev-chart" aria-label={METRICS[metric].label} role="group">
              {rows.map(row=><div className="ev-chart-row" key={row.key}><span>{row.label}</span><div className="ev-track" aria-hidden="true">
                {row.value!==null&&<><i className="ev-fill" style={{width:pct(row.value,max)+'%',background:modelColor(row.key)}}/>{typeof row.interval?.[0]==='number'&&typeof row.interval[1]==='number'&&<i className="ev-ci" style={{left:pct(row.interval[0],max)+'%',width:pct(row.interval[1]-row.interval[0],max)+'%'}}/>}</>}
              </div><output aria-label={row.value===null?'Not estimated':undefined}>{valueText(row.value,metric==='f1Active'?3:2)}</output></div>)}
              <div className="ev-axis"><span/><div><span>0</span><span>{valueText(max,metric==='f1Active'?0:1)} {METRICS[metric].unit}</span></div><span/></div>
            </div>
            <details className="ev-details"><summary>Exact values and confidence intervals</summary><table><thead><tr><th>Model</th><th>Estimate</th><th>95% interval</th></tr></thead><tbody>{rows.map(row=><tr key={row.key}><th scope="row">{row.label}</th><td>{valueText(row.value,3)}</td><td>{row.interval?row.interval.map(v=>valueText(v,3)).join(' – '):'Not estimated'}</td></tr>)}</tbody></table></details>
          </section>
          <section className="ev-panel" aria-labelledby="ev-count-title">
            <div className="ev-panel-heading"><h3 id="ev-count-title" tabIndex={-1}>Recorded and predicted spikes</h3><p>{selectedCommands} archived primary commands{donor===null?' across all 16 donors':` for donor ${donor}`}.</p></div>
            <div className="ev-counts" aria-live="polite"><div><span>Recorded</span><strong>{observed}</strong></div><div><span>Fitted LIF</span><strong className="ev-accent">{simulated}</strong></div></div>
            <div className="ev-event-lines"><div><span>Recorded</span><i><b style={{width:pct(observed,eventMax)+'%'}}/></i></div><div><span>Fitted LIF</span><i><b className="ev-lif" style={{width:pct(simulated,eventMax)+'%'}}/></i></div></div>
            <p className="ev-caption">Count difference: {observed-simulated} (recorded minus fitted). {observed>simulated?'Fitted LIF produced fewer events.':observed<simulated?'Fitted LIF produced extra events.':'Counts are equal.'} Pairing individual events requires a timing comparison.</p>
            {donor===null&&<p className="ev-finding">Only {audit.matched5ms} one-to-one pairs match within 5 ms. The upper bound at any tolerance is {audit.maxPairsAnyTolerance}. Low voltage error does not establish spike fidelity.</p>}
            <h4>Fixed example · +{example.amplitude} pA</h4>
            <p className="ev-caption">Donor {example.donor} · sweep {example.sweep} · {example.recorded.length} recorded and {example.lif.length} fitted spikes. This example stays fixed for every donor selection.</p>
            <div className="ev-raster" role="img" aria-label="Recorded and fitted LIF event timestamps over one second">
              {[example.recorded, example.lif].map((events, i) => <div key={i}>
                <span>{i === 0 ? 'Recorded' : 'Fitted LIF'}</span>
                <svg viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true">
                  {[0,250,500,750,1000].map(t=><line key={t} x1={t} x2={t} y2="24" stroke="var(--ev-line)" vectorEffect="non-scaling-stroke"/>)}
                  {events.map(e=><line key={e.ms} x1={e.ms} x2={e.ms} y1="1" y2="23" stroke={i === 0 ? 'var(--ev-ink)' : 'var(--ev-accent)'} strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
                </svg>
              </div>)}
              <div className="ev-raster-ticks"><span>Time (ms)</span>
                <div>{[0,250,500,750,1000].map(t=><span key={t} style={{left:(t/10)+'%'}}>{t}</span>)}</div>
              </div>
            </div>
            <p className="ev-caption">Ticks mark archived event times after stimulus onset. The downsampled voltage trace was never used to infer them.</p>
          </section>
          <section className="ev-panel ev-wide" aria-labelledby="ev-decompose-title">
            <div className="ev-panel-heading"><h3 id="ev-decompose-title" tabIndex={-1}>Why fitted LIF has the lowest loss</h3><p>Each bar shows the two terms of the original combined loss across all 16 donors. This descriptive comparison stays fixed when the donor selection changes.</p></div>
            <div className="ev-decomposition">{parts.map(part=><div key={part.key}><span>{part.label}</span><div className="ev-stack" style={{'--total':pct(part.combined,Math.max(...parts.map(p=>p.combined)))+'%'} as CSSProperties}><i style={{flex:part.voltage}}/><i style={{flex:part.weightedCount}}/></div><strong>{part.combined.toFixed(2)}</strong><small>{part.voltage.toFixed(2)} voltage + {part.weightedCount.toFixed(2)} count</small></div>)}</div>
            <div className="ev-stack-legend"><span><i/>Voltage RMSE</span><span><i/>Weighted spike count error</span></div>
            <p className="ev-finding">Fitted LIF has the smallest voltage RMSE and the largest mean absolute spike-count error of the four models. The formula gives 10 excess or missing spikes the same weight as 1 mV error.</p>
          </section>
        </div>
        <footer className="ev-footer"><div><h3>What this audit checks</h3><p>The event audit used archived timestamps for recordings and did not repeat native extraction. Fitted LIF events came from replaying frozen inputs. Independent replication, clinical validity and GPU performance remain outside its scope.</p></div><div><a href={repo+'research/pilot/PROTOCOL.md'} target="_blank" rel="noreferrer">Frozen protocol ↗</a><a href={repo+'research/pilot/results/report.json'} target="_blank" rel="noreferrer">Raw statistical report ↗</a><a href={repo+'research/audits/ng-allen/events/README.md'} target="_blank" rel="noreferrer">Event audit ↗</a><button type="button" className="ev-close ev-return" onClick={close}>Return to simulation <span aria-hidden="true">↙</span></button></div></footer>
      </div>
      </>}
    </dialog>
  </>;
}
