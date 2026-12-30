"""Fit once on the 12 original development mice, before acquiring new data."""
from frozen import *
import sys
here=Path(__file__).resolve().parent

def train(omit=None):
    rows,D,X,L,Y,truth=load()
    ids=sorted(set(D))
    assert len(ids)==12 and len(rows)==21
    train_mask=D!=omit
    x=X[train_mask,2::5].reshape(-1,X.shape[-1])
    l=L[train_mask,2::5].ravel()
    y=Y[train_mask,2::5].ravel()
    weights=[]
    for i in range(4):
        group=[]
        for j in range(3):
            p,_=fit(x,l,y,7+30*i+10*j)
            group.append([a.tolist() for a in p])
        weights.append(group)
    data=json.loads(gzip.decompress((CAL/'development.json.gz').read_bytes()))
    coefs=[]
    for donor in ids:
        if donor==omit: continue
        g=sorted([t for t in data if t['donor']==donor],key=lambda t:t['amplitude'])
        h=g[-1]
        if not h['events'] or h['events'][-1]<500: continue
        pairs=[]
        for a,b in combinations([t for t in g[1:-1] if t['events']],2):
            q=np.log([h['amplitude']/t['amplitude'] for t in (a,b)])
            yy=np.log([t['events'][0]/h['events'][0] for t in (a,b)])
            pairs.append(np.linalg.solve(np.c_[q,q*q],yy))
        if pairs:coefs.append(np.mean(pairs,axis=0))
    assert len(coefs)>=2
    return dict(weights=weights,coefficients=np.mean(coefs,axis=0).tolist(),training=[int(i) for i in ids if i!=omit])

def replay():
    data=json.loads(gzip.decompress((CAL/'development.json.gz').read_bytes()))
    archive=json.loads((CAL/'results.json').read_text())
    tested=0
    for choice in archive['calibrations']:
        d=choice['donor']
        model=train(d)
        g=sorted([t for t in data if t['donor']==d],key=lambda t:t['amplitude'])
        for t in g[1:-1]:
            pred=infer(model,g[0],g[-1],choice['indices']['cellAdaptive'],t['amplitude'],t['current'])
            for j in range(4):
                f=here.parent/'intervals'/f'spread{j}.json'
                r=next(v for v in json.loads(f.read_text())['forecasts'] if v['donor']==d and v['sweep']==t['sweep'])
                assert pred['spread'+str(j)]==r['events']['spread'],(d,j)
                tested+=1
    assert tested==84
    print('PASS exact prior leave-one-mouse-out forecasts',tested)

if __name__=='__main__':
    p=here/'weights.json'
    mode=sys.argv[1]
    if mode=='replay': replay()
    elif mode=='lock':
        with p.open('x') as f:json.dump(train(),f,separators=(',',':'))
    elif mode=='verify':
        calibration.selftest()
        a=json.loads(p.read_text()); b=train()
        assert a['training']==b['training']
        assert np.allclose(a['coefficients'],b['coefficients'],rtol=0,atol=1e-10)
        for u,v in zip(a['weights'],b['weights'],strict=True):
            for q,r in zip(u,v,strict=True):
                for x,y in zip(q,r,strict=True):
                    assert np.allclose(x,y,rtol=0,atol=1e-8)
        print('PASS fixed weights',hashlib.sha256(p.read_bytes()).hexdigest())
    else: raise ValueError(mode)
