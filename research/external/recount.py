"""Independent arithmetic from GitHub's compact per-sweep job records."""
import json,hashlib,sys
from pathlib import Path
from statistics import fmean
from collections import defaultdict
import numpy as np
here=Path(__file__).resolve().parent
def read(p):return json.loads((here/p).read_text())
def stats(entries,offset):
    out=[]
    for k in range(offset,offset+4):
        f=defaultdict(list); l=defaultdict(list); s=defaultdict(list)
        tp=n=m=late=first=fp_silent=0
        for row in entries:
            d,sw,amp,count=row[:4]
            p,h,t,a=row[k]
            assert 0<=t<=h<=min(p,count) and 0<=a<=min(1,h)
            assert t<=min(max(p-1,0),max(count-1,0))
            if count:f[d].append(2*h/(p+count))
            else:fp_silent+=p
            if count>=2:l[d].append(2*t/(count-1+max(p-1,0)))
            s[d].append(abs(p-count))
            tp+=h;n+=count;m+=p;late+=t;first+=a
        mean=lambda values:fmean(map(fmean,values.values())) if values else None
        out.append(dict(F1=mean(f),later=mean(l),active=len(f),mice=len(s),sweeps=len(entries),matches=tp,
            recorded=n,emitted=m,FP=m-tp,FN=n-tp,precision=tp/m if m else None,recall=tp/n if n else None,
            laterHits=late,first=first,MAE=mean(s),silentFP=fp_silent,donors={d:fmean(v) for d,v in sorted(f.items())}))
    return out

def main():
    plan=read('plan.json')
    exc=set(map(int,read('exclude.json')))
    sc=set(map(int,read('exclude_specimens.json')))
    assert len({r[0] for r in plan})==len({r[1] for r in plan})==len(plan)==24
    assert all(d not in exc and c not in sc for d,c in plan)
    ids=[p[0] for p in plan]
    rank=lambda d:hashlib.sha256(f'ng-external-v1/{d}'.encode()).hexdigest()
    rows=read('counts.json')
    assert len(rows)==len(set((r[0],r[1]) for r in rows))
    assert all(len(t)==12 and t[0] in ids for t in rows)
    out={}
    for name,group in [('all',ids),('Vip-IRES-Cre',ids[:12]),('Pvalb-IRES-Cre',ids[12:])]:
        if name!='all': print(name,'hash order consistent',group==sorted(group,key=rank))
        entries=[t for t in rows if t[0] in group]
        result={}
        for arm,o in [('spread',4),('curve',8)]:
            parts=stats(entries,o)
            means={k:fmean(g[k] for g in parts) for k in ['F1','later','FP'] if parts[0][k]!=None}
            result[arm]={'mean':means,'groups':parts}
            print(name,arm,means,{k:v for k,v in parts[0].items() if k!='donors'})
        out[name]=result
    (here/'recount.json').write_text(json.dumps(out,indent=2))
    print('counts SHA256',hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest())
if __name__=='__main__':main()
