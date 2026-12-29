'use client';

import { useLab } from '../state/store.ts';
import { DT } from '../sim/circuit/build.ts';
import { useSampled } from './live.tsx';
import { Icon } from './controls.tsx';

/** The mark traces a single voltage excursion through two branches. */
export function CircuitMark() {
  return <svg className="circuit-mark" viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 24h7l5-15 7 23 5-16 3 8h5" />
    <path d="M7 15h3l4-11M26 36l5-8h3" opacity=".58" />
    <circle cx="4" cy="24" r="2" fill="currentColor"/><circle cx="36" cy="24" r="2" fill="currentColor"/>
  </svg>;
}

export function ToolIcon({ name }: { name:string }) {
  const paths: Record<string,string> = {
    simulation:'M2 5h4m4 0h8M2 10h10m4 0h2M2 15h3m4 0h9M8 3v4m6 1v4m-7 1v4',
    display:'M1.5 10Q10-3 18.5 10Q10 23 1.5 10ZM13 10a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
    key:'M7 5h11M7 10h8M7 15h10M2.5 5H3m-.5 5H3m-.5 5H3',
    model:'M10 1.5 18 6v8l-8 4.5L2 14V6Zm0 17V10L2 6m8 4 8-4',
    experiment:'M7 2h6M8 2v6l-5 8q-.5 2 2 2h10q2.5 0 2-2l-5-8V2M6 12h8',
  };
  return <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function sample() {
  const { session, playback, assets } = useLab.getState();
  if (!session || !playback || !assets) return { e: 0, i: 0, previous: false, next: false };
  const { rec, tail } = session;
  const step = playback.view;
  const begin = rec.logIndex(Math.max(tail,step - Math.round(5/DT) + 1));
  const end = rec.logIndex(step + 1);
  let e = 0;
  for (let k=begin; k<end; k++) if (assets.circuit.cells[rec.spikeCell[k]].sign>0) e++;
  return {e, i:end-begin-e, previous: rec.logIndex(step)>rec.logIndex(tail), next:end<rec.spikeStep.length};
}

/** Move only through existing history. Simultaneous events share one stop. */
function visit(direction: -1 | 1) {
  const {session, playback, seek} = useLab.getState();
  if (!session || !playback) return;
  const rec = session.rec;
  const k = direction < 0 ? rec.logIndex(playback.view)-1 : rec.logIndex(playback.view+1);
  const step = rec.spikeStep[k];
  if (step >= session.tail && step <= session.head) seek(step);
}

export function SpikeTransport() {
  const s = useSampled(sample, 40, {e:0, i:0, previous:false, next:false});
  return <div className="spike-transport" role="group" aria-label="Recorded spike navigation">
    <button aria-label="Previous spike" title="Previous recorded spike" disabled={!s.previous} onClick={()=>visit(-1)}><Icon name="back"/></button>
    <div className="spike-window" title="Spikes across the whole circuit in the preceding 5 ms, including this step">
      <span><span className="spike-caption">Spikes · </span>5 ms</span>
      <strong><span aria-label={s.e+' excitatory spikes'}>E {s.e}</span><span aria-label={s.i+' inhibitory spikes'}>I {s.i}</span></strong>
    </div>
    <button aria-label="Next spike" title="Next recorded spike" disabled={!s.next} onClick={()=>visit(1)}><Icon name="back"/></button>
  </div>;
}

export function PulseShape({onset,amplitude,duration,span}:{onset:number; amplitude:number; duration:number; span:number}) {
  const start = 292*onset/span, end = 292*(onset+duration)/span;
  const level = 44-36*amplitude/600;
  return <figure className="pulse-shape" aria-label="Planned current step">
    <figcaption><span>Input to layer 4</span><span>{onset}–{onset+duration} ms</span></figcaption>
    <svg viewBox="0 0 292 52" width="292" height="52" role="img" aria-label={amplitude+' pA from '+onset+' to '+(onset+duration)+' ms'}>
      <path d="M0 8H292M0 26H292M0 44H292M0 4v44M56.15 4v44M112.3 4v44M168.46 4v44M224.6 4v44M280.77 4v44" stroke="currentColor" opacity=".17" strokeDasharray="2 3" />
      <rect x={start} y={level} width={end-start} height={44-level} fill="currentColor" opacity=".19"/>
      <path d={'M0 44H'+start+'V'+level+'H'+end+'V44H292'} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" fill="none"/>
    </svg>
  </figure>;
}
