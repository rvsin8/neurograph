import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const P={paper:'#101a21',ink:'#f1f2e9',muted:'#b2c1c7',line:'#41525c',record:'#dce9e9',repeat:'#8cc4df',model:'#f1ac64',highlight:'#20313a'};
const esc=x=>String(x).replace(/[&<>"]/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[t]));
function drawAtlas(read,hash){
 const resultText=read('research/transfer/result.json'),viewer=read('public/transfer.html');
 const need=(x,m)=>{if(!x)throw Error(m);};
 need(hash(resultText)==='547ac9245a56a457a573bdd3fa8d66b3bfb75774b48d7fc4e9cfcda782b17e3a','changed archived result');
 const match=viewer.match(/const\s+pairs\s*=\s*(\[[\s\S]*?\]);\s*const\s+el\s*=/);
 need(match,'paired event payload absent');const pairs=JSON.parse(match[1]),result=JSON.parse(resultText);
 need(hash(JSON.stringify(pairs))==='136ea318e1f7c7d91d46e2fe727391b23d8c285795c8acde12e1f07d030448a9','changed paired events');
 need(pairs.length===8&&result.rows.length===16&&new Set(pairs.map(p=>p.donor)).size===8,'donor count');
 const close=(a,b)=>Math.abs(a-b)<1e-11;let observed=0,predicted=0;
 for(const p of pairs){
   need(p.events.length===2&&p.sweeps.length===2,'repeat pair');
   const m=p.model.constrained,rows=p.sweeps.map(s=>result.rows.find(r=>r.key===p.specimen+'/'+s&&r.donor===p.donor));
   need(rows.every(Boolean)&&rows.every(r=>JSON.stringify(r.events.constrained)===JSON.stringify(m)),'frozen event mismatch');
   need(rows.every((r,i)=>r.actual===p.events[i].length&&r.arms.constrained.count===m.length),'event count');
   const repeat=result.repeats.find(r=>r.donor===p.donor);
   need(repeat?.matched&&repeat.driveDifference_pA===0&&close(p.repeat,repeat.active),'repeat provenance');
   need(close(p.metrics.constrained.active,(rows[0].arms.constrained.active+rows[1].arms.constrained.active)/2),'donor mean F1');
   for(const ts of [...p.events,m])need(ts.every((t,i)=>typeof t==='number'&&Number.isFinite(t)&&t>=0&&t<=1000&&(!i||t>=ts[i-1])),'event time');
   observed+=p.events.reduce((n,t)=>n+t.length,0);predicted+=2*m.length;
 }
 need(observed===480&&predicted===192,'total count');
 const repeat=result.agreement.active,model=result.test.summary.constrained.active;
 need(close(repeat.mean,pairs.reduce((n,p)=>n+p.repeat,0)/8)&&close(model.mean,pairs.reduce((n,p)=>n+p.metrics.constrained.active,0)/8),'aggregate F1');
 const out=[];const add=s=>out.push(s);
 const t=(x,y,v,size=18,fill=P.ink,e='')=>add('<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" '+e+'>'+esc(v)+'</text>');
 const r=(x,y,w,h,fill,e='')=>add('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" '+e+'/>');
 const ln=(x,y,x2,y2,stroke=P.line,e='')=>add('<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+stroke+'" fill="none" '+e+'/>');
 const fmt=x=>x.toFixed(3),sx=268,ex=884,scale=(ex-sx)/1000,top=297,h=91;
 add('<?xml version="1.0" encoding="UTF-8"?>');
 add('<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1238" viewBox="0 0 1240 1238" role="img" aria-labelledby="title desc"><title id="title">NeuroGraph donor spike atlas</title><desc id="desc">Eight donor pairs with recorded spike timing from the same processed current and the restricted model prediction. Recording-to-repeat mean F1 0.741; model-to-recording mean F1 0.144. 480 measured spikes and 192 predicted across 16 windows. All eight donor pairs displayed; the preregistered joint test failed.</desc>');
 add('<g font-family="DejaVu Sans,Arial,sans-serif">');r(0,0,1240,1238,P.paper);
 r(42,33,6,23,P.record);t(63,53,'NEUROGRAPH  /  NG-ALLEN-3',17,P.ink,'font-weight="700" letter-spacing="1"');
 t(1198,53,'8 DONORS  •  16 ACTIVE WINDOWS',16,P.muted,'text-anchor="end"');ln(42,72,1198,72,P.ink);
 t(42,130,'Repeatable firing. Unreliable prediction.',44,P.ink,'font-family="DejaVu Sans,Arial,sans-serif" font-weight="700"');
 t(42,164,'The identical processed Noise 2 stimulus produced much closer agreement between recordings than with the model.',18,P.muted);
 t(42,220,fmt(repeat.mean),43,P.record,'font-family="DejaVu Sans Mono,monospace" font-weight="700"');
 t(196,207,'RECORDING vs REPEAT',16,P.record,'font-weight="700"');
 t(196,230,'95% CI ['+fmt(repeat.ci[0])+', '+fmt(repeat.ci[1])+']',17,P.muted);
 ln(534,188,534,234,P.line);
 t(562,220,fmt(model.mean),43,P.model,'font-family="DejaVu Sans Mono,monospace" font-weight="700"');
 t(723,207,'MODEL vs RECORDING',16,P.model,'font-weight="700"');
 t(723,230,'95% CI ['+fmt(model.ci[0])+', '+fmt(model.ci[1])+']',17,P.muted);
 t(1198,212,'JOINT TEST',15,P.muted,'font-weight="700" text-anchor="end"');
 t(1198,235,'FAILED',22,P.model,'font-weight="700" text-anchor="end"');
 ln(42,253,1198,253,P.ink);
 t(42,281,'DONOR / COMMAND',15,P.muted,'font-weight="700" letter-spacing=".5"');
 t(sx,280,'FIRST SECOND OF THIRD EPOCH  /  SPIKE EVENTS',15,P.muted,'font-weight="700" letter-spacing=".5"');
 t(942,280,'COUNT',15,P.muted,'font-weight="700" text-anchor="end"');
 t(1055,280,'REPEAT F1',14,P.record,'font-weight="700" text-anchor="end"');
 t(1198,280,'MODEL F1',14,P.model,'font-weight="700" text-anchor="end"');
 for(const [i,p] of pairs.entries()){
   const y=top+i*h,isLinked=p.rank===50||p.rank===51;
   if(isLinked)r(42,y-1,1156,h-2,P.highlight);
   if(isLinked)r(42,y,4,h-2,P.record);
   t(52,y+30,'#'+p.rank,23,P.ink,'font-weight="700"');
   t(52,y+53,p.current+' pA mean',15,P.muted);
   if(isLinked)t(52,y+73,'same drive',13,P.record,'font-weight="700"');
   for(const [j,v] of [p.events[0],p.events[1],p.model.constrained].entries()){
     const yy=y+19+j*23,color=j===2?P.model:j===1?P.repeat:P.record;
     const label=j===2?'LTS model':'Sweep '+p.sweeps[j];
     t(250,yy+6,label,15,color,'text-anchor="end" '+(j===2?'font-weight="700"':''));
     for(const ms of [0,250,500,750,1000])ln(sx+scale*ms,yy-9,sx+scale*ms,yy+9,P.line);
     ln(sx,yy+7,ex,yy+7,P.line);
     const d=v.map(ms=>'M'+(sx+ms*scale).toFixed(3)+' '+(yy-7)+'v14').join('');
     if(d)add('<path d="'+d+'" stroke="'+color+'" stroke-width="'+(j===2?2.0:1.35)+'" fill="none"/>');
     if(!v.length)t(sx+8,yy+5,'no spikes',13,P.muted);
     t(942,yy+5,v.length,16,color,'font-variant-numeric="tabular-nums" text-anchor="end"');
   }
   t(1055,y+48,fmt(p.repeat),20,P.record,'font-weight="700" text-anchor="end"');
   t(1198,y+48,fmt(p.metrics.constrained.active),20,P.model,'font-weight="700" text-anchor="end"');
   ln(42,y+h-2,1198,y+h-2,P.line);
 }
 const end=top+h*8;
 for(const [i,ms] of [0,250,500,750,1000].entries())t(sx+scale*ms,end+19,ms===1000?'1,000 ms':ms,14,P.muted,'text-anchor="'+(i===0?'start':i===4?'end':'middle')+'"');
 ln(42,end+35,1198,end+35,P.ink);
 t(42,end+77,'480 recorded  /  192 predicted spikes',26,P.ink,'font-weight="700"');
 t(42,end+107,'The model row is drawn once per donor; totals count both identical-prediction windows.',16,P.muted);
 t(42,end+133,'Ranks 50 and 51 received identical processed input but fired 53/54 and 17/19 times. Model: 13 each.',16,P.muted);
 t(42,end+158,'Timing F1 ±5 ms, equal donor means. Allen Cell Types mouse data; no new fit, disease, or human claim.',15,P.muted);
 t(1198,end+181,'FROZEN TRANSFER EVIDENCE  /  spike-atlas.mjs',13,P.muted,'text-anchor="end"');
 add('</g></svg>');
 return out.join('\n')+'\n';
}

export {drawAtlas};
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
 const svg=drawAtlas(p=>readFileSync(resolve(root,p),'utf8'),s=>createHash('sha256').update(s).digest('hex'));
 const output=resolve(root,'research/transfer/spike-atlas.svg');
 if(process.argv.includes('--check')){if(readFileSync(output,'utf8')!==svg)throw Error('atlas differs');console.log('spike atlas: verified frozen donor records');}else{writeFileSync(output,svg);}
}
