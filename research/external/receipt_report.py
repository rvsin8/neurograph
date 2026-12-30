"""Reporting repair only. No fitting, selection, or generation of new predictions."""
import json,tempfile,shutil
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import h5py
import study,report_score
study.score=report_score
from study import c,raw,version,save,read,OUT,LINES,summarize
LOCK={
 'files':'cc22ae4788b25e8a39484534591decf70920a499eff4a58d95941da3357e8b5f',
 'selection':'1e2d3b8fe79e1a8457ba623c2481a72d38df6ee1dcd7408ee92e71c6652e0125',
 'counts':'59e89dcb1fd0634b45fff2e31ad7c7d6d02c9421ec272e91c87cb52cb44e5dd0',
 'forecasts':'fb5fae146edced0237e78c4a80dd904af4ee628ae289b1dff5e0611f9cdcba6d'}
def run(cache):
    for k,h in LOCK.items():
        p=OUT/(k+'.json')
        assert c.sha(p)==h,k
        print('VERIFIED',k,h)
    plan=read('receipt/selection.json')
    acquired=read('receipt/files.json')
    accepted=read('receipt/forecasts.json')
    assert len(accepted)==22 and len(plan)==len(acquired)==24
    assert len(set(r['donor'] for r in plan))==24
    assert not set(str(r['donor']) for r in plan).intersection(read('exclude.json'))
    assert not set(str(r['specimen']) for r in plan).intersection(read('exclude_specimens.json'))
    for r in accepted:
        assert all(r[k]==v for k,v in next(a for a in acquired if a['donor']==r['donor']).items())
    def download(r):
        p=raw.download(r,cache)
        assert c.sha(p)==r['sha256']
    with ThreadPoolExecutor(3) as pool:list(pool.map(download,accepted))
    print('VERIFIED 22 original NWB hashes')
    summary=[];groups={k:[] for k in LINES}
    for r in accepted:
        with h5py.File(cache/(str(r['file'])+'.nwb'),'r') as f:
            v=version(f,r)
            for record in r['predictions']:
                t,m=raw.extract(f,r,record['pick'],v)
                assert m['currentSHA256']==record['current']
                p=record['events']
                groups[r['line']].append((r['donor'],t.sweep,t.events,p))
                def counts(b):
                    return [len(b),report_score.hits(t.events,b),report_score.hits(t.events[1:],b[1:]),int(bool(t.events and b and abs(t.events[0]-b[0])<=5.0000000001))]
                summary.append([r['donor'],t.sweep,t.amplitude,len(t.events)]+[counts(p[n+str(i)]) for n in ('spread','curve') for i in range(4)])
    assert summary==read('receipt/counts.json')
    print('VERIFIED 36 sweep records with exact counts across eight forecast arms')
    by={k:summarize(a,True) for k,a in groups.items()}
    report=summarize([r for g in groups.values() for r in g],True)
    missing=sum('transport' in r for r in acquired)
    screen='inconclusive'
    if not missing and report.get('active',0)>=12 and min(v.get('active',0) for v in by.values())>=4:
        screen='pass' if report['F1']['mean']>=.50 and report['vsCurve']['low']>0 and report['vsShift']['low']>0 and report['meanFP']<=report['curveMeanFP'] else 'fail'
    skipped=[r['donor'] for r in plan if r['donor'] not in [s['donor'] for s in accepted]]
    obj=dict(all=report,lines=by,missing=missing,excluded=skipped,decision=screen,lock=LOCK)
    save('report',obj)
    for k,s in [('all',report),*by.items()]:
        print('RESULT',k,json.dumps({key:value for key,value in s.items() if key!='arms'},separators=(',',':')))
    print('SCREEN',screen,'missing',missing,'excluded',skipped)
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:run(Path(tmp))
