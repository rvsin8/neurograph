"""Prior developmental model functions, isolated from training data at inference."""
import json,gzip,hashlib,math
from pathlib import Path
from statistics import median,pstdev,mean
from itertools import combinations
from scipy.special import expit,logit,ndtr
from scipy.ndimage import gaussian_filter1d
from scipy.optimize import least_squares
import numpy as np
import calibration
CAL=Path(__file__).resolve().parents[1]/'calibration'
T=np.arange(1.,1001.)
PASSES=3
COST=.15
def mass(times,sd):
    """Sum Gaussian probabilities over a 10 ms window."""
    if not len(times):
        return np.zeros_like(T)
    dx=T[:,None]-np.asarray(times)
    return np.sum(ndtr((dx+5)/sd)-ndtr((dx-5)/sd),axis=1)

def features(lo,hi,amp,sim):
    # No held-out response appears in this signature. Full calibration sweeps available before forecast.
    ratio=hi['amplitude']/amp
    h=np.array(hi['events'])
    warped=h*ratio**1.5
    density=mass(warped, np.hypot(2.,.14*warped))
    prior=np.clip(.003+.93*density,.003,.96)
    resistance=np.mean(lo['voltage'][-200:])/lo['amplitude']
    def const(v): return np.full_like(T,v)
    x=np.stack([const(1),const((ratio-2)/1.3),const((resistance-.23)/.20),
        const((amp*resistance-23)/18),const(len(h)/50),const(len(sim)/40),
        T/1000,np.exp(-T/65),density,mass(warped,4),mass(sim,10),
        mass(h*ratio,6),mass(h*ratio**2,8),
        const(float(len(h)>0)),const(float(len(h)>0 and h[-1]>500))],axis=-1)
    return x,logit(prior)

def load():
    raw=(CAL/'development.json.gz').read_bytes()
    assert hashlib.sha256(raw).hexdigest()=='8f3cada760d9a28c79ec8b74ce91bb00acecb8b0125107590a0b74c52d4a34c5'
    a=json.loads(gzip.decompress(raw))
    archive=json.loads((CAL/'results.json').read_text())
    rows=archive['rows']
    xy=[]; actual=[]; labels=[]
    for r in rows:
        g=sorted([z for z in a if z['donor']==r['donor']],key=lambda z:z['amplitude'])
        target=next(z for z in g[1:-1] if z['sweep']==r['sweep'])
        assert target['amplitude']==r['pA']
        xy.append(features(g[0],g[-1],r['pA'],r['arms']['cellAdaptive']['events']))
        actual.append(target['events'])
        labels.append((np.abs(T[:,None]-np.asarray(actual[-1]))<=5+1e-10).any(axis=1).astype(float))
    X,L=map(np.array,zip(*xy))
    return rows,np.array([r['donor'] for r in rows]),X,L,np.array(labels),actual

def initial(d,seed):
    rng=np.random.default_rng(seed)
    return [rng.normal(0,.22,(d+1,10)),rng.normal(0,.06,10)]

def forward(params,x,logits):
    W,v=params
    states=[]
    for j in range(PASSES):
        u=np.column_stack((x,logits/4))
        h=np.tanh(u@W)
        logits=logits+h@v
        states.append((u,h,logits))
    return states

def objective(params,x,prior,y):
    """Exact BPTT, three supervised Bernoulli exits, L2 shrinkage."""
    W,v=params
    states=forward(params,x,prior)
    gW=np.zeros_like(W); gv=np.zeros_like(v)
    g=0; loss=0
    for u,h,z in reversed(states):
        loss+=np.sum(np.logaddexp(0,z)-y*z)
        g=g+(expit(z)-y)
        gv+=h.T@g
        dh=g[:,None]*(v*(1-h*h))
        gW+=u.T@dh
        g=g+dh@W[-1]/4
    den=len(y)*PASSES
    reg=.00065
    return loss/den+reg*(np.sum(W**2)+v@v)/2,[gW/den+reg*W,gv/den+reg*v]

def fit(x,l,y,seed):
    params=initial(x.shape[1],seed)
    m=[0.,0.]; s=[0.,0.]
    for step in range(1,46):
        loss,grad=objective(params,x,l,y)
        if step==1: start=loss
        for j,g in enumerate(grad):
            m[j]=.9*m[j]+.1*g
            s[j]=.999*s[j]+.001*g*g
            params[j]-=.018*(m[j]/(1-.9**step))/(np.sqrt(s[j]/(1-.999**step))+1e-8)
    return params,[start,loss]

def decode(p,cost=COST):
    # Expected reward per proposed event = P(hit) - cost * P(false).
    # Cap by integrated probability mass, prevent multiple picks per local peak.
    budget=max(1,int(np.round(p.sum()/10)))
    trend=gaussian_filter1d(p,18.)
    avail=p-cost*(1-p)>0
    out=[]
    for j in np.argsort(-p,kind='stable'):
        if not avail[j]: continue
        out.append(int(j)+1)
        if len(out)>=budget: break
        width=int(np.clip(.68*10/max(.001,trend[j]),11,120))
        avail[max(0,j-width+1):j+width]=False
    return sorted(out)

def passive(negative):
    # 1 ms averages indexed at bin centers. Fit the first 100 ms to
    # reduce sensitivity to late sag on long negative steps.
    y = np.asarray(negative['voltage'][:100]) / negative['amplitude']
    t = np.arange(len(y)) + 0.5

    def residual(x):
        return x[0] * (-np.expm1(-t/x[1])) - y

    result = least_squares(residual, [.2, 20.],
                           bounds=([.001, .5], [3., 250.]))
    assert result.success
    return tuple(map(float, result.x))

def info(neg,hi,drive):
    R,tau=passive(neg)
    h=np.asarray(hi['events'])
    r=hi['amplitude']/drive
    if not h.size: return r,h,np.zeros(6)
    # Effective fraction of the asymptotic voltage needed for the high-step onset.
    load=r*(-np.expm1(-h[0]/tau))
    intervals=np.diff(h)
    first=np.median(intervals[:3]) if intervals.size else h[0]
    late=np.median(intervals[-3:]) if intervals.size else h[0]
    z=np.array([np.log(r)/.24,np.log(load)/.55,np.log(R*drive/25)/.65,
                np.log(h[0]/10)/.65,np.log(first/h[0])/.65,np.log(late/first)/.85])
    return r,h,z

def onset_power(x,train):
    ratio,h,z=x
    total=0.; sm=0.
    for (r,H,f),y in train:
        if not len(H) or H[-1]<500 or not len(y):continue
        # Local regression on relative drive, effective load and latency.
        distance=((np.log(r/ratio)/.16)**2+((f[1]-z[1])*.7)**2+((f[3]-z[3])*.7)**2)
        w=np.exp(-distance/2.)
        total+=w; sm+=w*np.clip(np.log(y[0]/H[0])/np.log(r),1.,2.25)
    return (sm+.05*1.5)/(total+.05)

def predict(x,train,b,transfer=True,adapt=True):
    ratio,h,z=x
    if not len(h) or not b:return list(b)
    sustained=h[-1]>=500
    if sustained:
        power=onset_power(x,train) if transfer else 1.5
        # When the membrane has ample drive, near-threshold neighbors are a poor guide.
        load=np.exp(z[1]*.55)
        power=1+(power-1)*min(1,load)
        onset=h[0]*ratio**power
        times=[onset]
        # Retain the baseline forecast after the first two intervals.
        for k in range(1,min(3,len(b),len(h))):
            times.append(onset*h[k]/h[0])
        times.extend(b[len(times):])
    else:
        times=[h[0]*ratio**1.5]
        if len(h)>1:
            gaps=np.diff(h)
            change=max(1,np.median(gaps[-2:])/np.median(gaps[:2])) if adapt else 1.
            # Use a multiplicative change in log interval per unit decrease in drive.
            stretch=ratio**1.5 * change**(1-1/ratio)
            for gap in gaps[:len(b)-1]:
                candidate=times[-1]+gap*stretch
                if adapt and candidate>h[-1]*ratio**.5:break
                times.append(candidate)
    out=[]
    for t in times:
        if t<=1000 and (not out or t-out[-1]>=8): out.append(round(float(t),4))
    return out

def forecast(x,train,b,coef,protect=True,curved=True):
    ratio,h,z=x
    if not len(h) or not b:return list(b)
    if h[-1]<500 and (not protect or len(h)<10):
        return predict(x,train,b)
    if h[-1]<500: # Dense but transient. Preserve the full neural timing forecast.
        return list(b)
    if not curved:return predict(x,train,b)
    q=np.log(ratio)
    stretch=np.exp(coef@[q,q*q])
    out=[]
    for j,t in enumerate(b):
        estimate=h[j]*stretch if j<min(len(h),3) else t
        if estimate<=1000 and (not out or estimate-out[-1]>=8):
            out.append(round(float(estimate),4))
    return out

def descriptors(x):
    ratio,h,z=x
    load=math.exp(z[1]*.55)
    gaps=[float(b-a) for a,b in zip(h,h[1:])]
    if not gaps: return None
    # A noisy estimate of accumulated adaptation from the strongest sweep.
    growth=max(1.,min(5.,median(gaps[-3:])/median(gaps[:3])))
    return ratio, load, float(h[0]),gaps,growth,float(h[-1]),len(h)

def simulate(x,b,ref=1.5,gain=1.,noise=.15):
    if not b or not x:return list(b)
    r,load,t0,gaps,growth,end,n=x
    if len(gaps)<2 or (len(b)==1 and r>3):return list(b)
    cv=pstdev(gaps[:5])/mean(gaps[:5])
    dispersion=math.sqrt(max(0,cv**2-noise**2))
    # Bursting cells: scale available event budget down at lower input.
    phasic=end<500 and n<10
    if phasic:
        budget=max(1,math.ceil(n/(r*(1+cv))))
        onset=b[0]
        out=[onset]
        fatigue=0.
        for k,g in enumerate(gaps[:budget-1]):
            fatigue+=1
            # Larger change in early ISI indicates less headroom for another event.
            slowdown=math.log(growth)*(1-1/r)*(1+dispersion)
            mem=(fatigue-1)*math.log(r)*.25
            time=ref+(g-ref)*onset/t0*math.exp(gain*(slowdown+mem))
            if out[-1]+time>1000:break
            out.append(out[-1]+time)
            fatigue*=math.exp(-time/120)
        return [round(v,5) for v in out]
    # A sustained calibration with irregular early gaps signals sensitivity to weaker drive.
    onset=b[0]
    if end>=500:
        onset=t0*r+(onset-t0*r)*min(1.,(load/.85)**2)
        onset*=1+gain*dispersion*(r-1)
    D=onset/t0
    estimates=[onset]
    state=0.
    for k,g in enumerate(gaps[:3]):
        state+=1
        charge=g-ref
        boost=1+.06*math.exp(-charge/4)*(r-1)
        log_slow=math.log(growth)*(1-1/r)*(.10+.27*(state-1)+dispersion)
        gap=ref+charge*D*boost*math.exp(min(1.3,gain*log_slow))
        if estimates[-1]+gap>1000:break
        estimates.append(estimates[-1]+gap)
        state*=math.exp(-gap/120)
    if median(gaps[:3])*D<36:
        for t in b[len(estimates):]:
            if t-estimates[-1]>=6:estimates.append(t)
    return [round(v,5) for v in estimates]

def infer(model,lo,hi,index,amp,drive):
    adaptive=calibration.predict(index,drive)
    x,l=features(lo,hi,amp,adaptive)
    obs=info(lo,hi,amp)
    z=descriptors(obs)
    result={'adaptive':adaptive}
    for j,group in enumerate(model['weights']):
        p=decode(np.mean([expit(forward([np.asarray(w),np.asarray(v)],x,l)[0][2]) for w,v in group],axis=0))
        b=forecast(obs,[],p,np.array(model['coefficients']))
        result['curve'+str(j)]=b
        result['spread'+str(j)]=simulate(z,b)
    return result
