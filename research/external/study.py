"""One-shot evaluation for new Allen donors. Run from research/external."""
from pathlib import Path
import hashlib, json, sys, tempfile, traceback
import numpy as np
import calibration, frozen, score
from statistics import fmean
from concurrent.futures import ThreadPoolExecutor
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'pilot'))
import cohort as c, inputs as raw
import h5py
LINES=['Vip-IRES-Cre','Pvalb-IRES-Cre']
OUT=HERE/'receipt'
def read(s):return json.loads((HERE/s).read_text())
def save(name,obj):
    p=OUT/(name+'.json')
    with p.open('x') as f: json.dump(obj,f,sort_keys=True,allow_nan=False,separators=(',',':'))
    print('SEALED',name,c.sha(p),flush=True)
    return c.sha(p)
def select(catalog):
    blacklist=set(map(int,read('exclude.json')))
    cells=set(map(int,read('exclude_specimens.json')))
    assert len(blacklist)==60 and len(cells)==109
    assert set(read('weights.json')['training'])<=blacklist
    seen=set(blacklist)
    selected=[]
    for line in LINES:
        candidates={}
        for r in catalog['msg']:
            if r.get('line_name')!=line or r.get('donor__species')!='Mus musculus' or r.get('cell_reporter_status')!='positive':continue
            d=int(r['donor__id']); s=int(r['specimen__id'])
            if d not in seen and s not in cells:
                candidates[d]=min(candidates.get(d,s),s)
        for d in sorted(candidates,key=lambda d:hashlib.sha256(f'ng-external-v1/{d}'.encode()).hexdigest())[:12]:
            seen.add(d)
            selected.append(dict(line=line,donor=d,specimen=candidates[d],split='external'))
    assert len(selected)==24 and len(set(r['specimen'] for r in selected))==24
    return selected
def fetch(r,cache):
    sid=r['specimen']
    a=dict(r)
    try:
        m,=c.query(c.SPECIMEN.format(sid))['msg']
        c.require((int(m['donor_id']),int(m['id']))==(r['donor'],sid),'ID disagreement')
        file,=[int(x['id']) for x in m['ephys_result']['well_known_files'] if x['path'].endswith('_ephys.nwb')]
        a['file']=file
        path=raw.download(a,cache)
        a['sha256']=c.sha(path)
    except Exception as e:
        a['transport']=type(e).__name__+' '+str(e)[:160]
    return a
def version(f,r):
    c.require(int(f['general/aibs_specimen_id'][()])==r['specimen'],'wrong specimen')
    c.require(raw.decode(f['general/aibs_cre_line'][()])==r['line'],'wrong line')
    c.require(raw.decode(f['general/subject/species'][()])=='Mus musculus','wrong species')
    fields=iter(map(raw.decode,f['general/generated_by'][()]))
    meta=dict(zip(fields,fields,strict=True))
    v=tuple(map(int,meta['version'].split('.')))
    c.require(meta['pipeline']=='IVSCC' and (v==(1,0) or v>=(1,1)), 'version')
    return v
def predict(path,r,model):
    with h5py.File(path,'r') as f:
        v=version(f,r)
        choices=raw.select(f['stimulus/presentation'],False)
        c.require(len(choices)>=3 and choices[0]['amplitude']<0 and choices[1]['amplitude']>0,'insufficient bands')
        lo,hi=[vars(raw.extract(f,r,p,v)[0]) for p in [choices[0],choices[-1]]]
        c.require(not hi['events'] or hi['events'][0]>0,'invalid zero onset')
        ix=calibration.fit(lo,hi)
        predictions=[]
        for p in choices[1:-1]:
            a=f["stimulus/presentation/Sweep_"+str(p['sweep'])]
            rate=float(a['starting_time'].attrs['rate'])
            c.require(rate>0 and rate%10000==0,'sampling')
            amp=p['amplitude']
            drive=raw.values(a,'Amps',v)
            start=raw.onset(drive,int(rate),amp)
            cmd=drive[start:start+int(rate)].reshape(10000,-1).mean(axis=1)
            pred=frozen.infer(model,lo,hi,ix,amp,cmd)
            for arm in pred.values():
                c.require(arm==sorted(arm) and all(0<=t<=1000 for t in arm),'invalid forecast')
            predictions.append(dict(pick=p,events=pred,current=raw.signal_sha(cmd)))
        return dict(index=ix,anchors=[lo['sweep'],hi['sweep']],predictions=predictions)
def summarize(rows,valid):
    if not rows:return {'valid':0}
    target={(d,k):y for d,k,y,p in rows}
    assert len(target)==len(rows)
    info=dict(valid=len(set(d for d,k in target)),sweeps=len(rows),active=len(set(d for d,k in target if target[d,k])),recorded=sum(map(len,target.values())))
    if not info['active']:
        info['reason']='no active donors'
        return info
    scores={name:score.score(target,{(d,k):p[name] for d,k,y,p in rows}) for name in rows[0][3]}
    # Panel means average the four seed groups within donor before bootstrapping mice.
    get=lambda name,key:{d:fmean(scores[name+str(i)]['donors'][d][key] for i in range(4)) for d,m in scores['spread0']['donors'].items() if key in m}
    sf=get('spread','F1'); bf=get('curve','F1'); shift=get('spread','shift')
    paired=score.interval(sf[d]-bf[d] for d in sf)
    excess=score.interval(sf[d]-shift[d] for d in sf)
    fp=lambda name:fmean(scores[name+str(i)]['stats']['FP'] for i in range(4))
    info.update(F1=score.interval(sf.values()),curve=score.interval(bf.values()),vsCurve=paired,vsShift=excess,
                later=score.interval(get('spread','laterF1').values()),meanFP=fp('spread'),curveMeanFP=fp('curve'),
                arms={k:s['stats'] for k,s in scores.items()})
    return info
def run(cache):
    OUT.mkdir(exist_ok=False)
    model=read('weights.json')
    plan=select(c.query(c.CATALOG))
    save('selection',plan)
    print('PLAN',json.dumps([[r['donor'],r['specimen']] for r in plan],separators=(',',':')))
    with ThreadPoolExecutor(3) as pool:
        acquired=list(pool.map(lambda r:fetch(r,cache),plan))
    save('files',acquired)
    accepted=[]; exceptions=[]
    for r in acquired:
        if 'transport' in r:
            print('unavailable',r['donor'],r['transport'])
            continue
        try:
            p=predict(cache/(str(r['file'])+'.nwb'),r,model)
            accepted.append(dict(**r,**p))
        except (ValueError,KeyError,OSError) as e:
            exceptions.append([r['donor'],'calibration',str(e)[:140]])
            print('QC',exceptions[-1])
    lock=save('forecasts',accepted)
    print('FORECAST_COUNT',len(accepted),sum(len(r['predictions']) for r in accepted))
    assert c.sha(OUT/'forecasts.json')==lock
    groups={k:[] for k in LINES}
    summary=[]
    for r in read('receipt/forecasts.json'):
        path=cache/(str(r['file'])+'.nwb')
        assert c.sha(path)==r['sha256']
        with h5py.File(path,'r') as f:
            v=version(f,r)
            for record in r['predictions']:
                try:
                    t,m=raw.extract(f,r,record['pick'],v)
                    assert m['currentSHA256']==record['current']
                except (ValueError,KeyError,OSError) as e:
                    exceptions.append([r['donor'],'target',str(e)[:140]])
                    continue
                p=record['events']
                groups[r['line']].append((r['donor'],t.sweep,t.events,p))
                def counts(b):
                    return [len(b),score.hits(t.events,b),score.hits(t.events[1:],b[1:]),int(bool(t.events and b and abs(t.events[0]-b[0])<=5.0000000001))]
                entry=[r['donor'],t.sweep,t.amplitude,len(t.events)]+[counts(p[n+str(i)]) for n in ('spread','curve') for i in range(4)]
                print('COUNTS',json.dumps(entry,separators=(',',':')))
                summary.append(entry)
    save('counts',summary)
    total=[r for k in groups for r in groups[k]]
    by={k:summarize(a,True) for k,a in groups.items()}
    report=summarize(total,True)
    missing=sum('transport' in r for r in acquired)
    screen='inconclusive'
    if not missing and report.get('active',0)>=12 and min(v.get('active',0) for v in by.values())>=4:
        screen='pass' if report['F1']['mean']>=.50 and report['vsCurve']['low']>0 and report['vsShift']['low']>0 and report['meanFP']<=report['curveMeanFP'] else 'fail'
    obj=dict(all=report,lines=by,missing=missing,exceptions=exceptions,decision=screen,lock=lock)
    save('report',obj)
    for k,s in [('all',report),*by.items()]:
        print('RESULT',k,json.dumps({key:value for key,value in s.items() if key!='arms'},separators=(',',':')))
    print('SCREEN',screen,'missing',missing,'rejections',exceptions)
    if not total:raise RuntimeError('no valid targets')
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:run(Path(tmp))
