"""NeuroGraph 512-point adaptive cell calibration, Python + NumPy only.

Implements research/calibration/model.mjs (Git blob 4ebcbac06c85ec44437e9ad9247dfa9cd17fc69b)
and the cellAdaptive arm of experiment.mjs (632052d35fc3194af641615fb2ee9b39f4811f82).
No cohort data are loaded at import, fit or inference. The optional self-test
compares fit indices and event forecasts to the original development archive.
"""
import math
from functools import lru_cache
import numpy as np


def _coordinate(index, base):
    unit, value = 1., 0.
    while index:
        unit /= base
        value += unit * (index % base)
        index //= base
    return value


def _params(index):
    if not 1 <= index <= 512:
        raise ValueError('candidate index must be 1..512')
    c = 40 * 7.5**_coordinate(index,2)
    g = 2 * 12**_coordinate(index,3)
    theta = 4 + 28*_coordinate(index,5)
    reset = -8 + 10*_coordinate(index,7)
    hold = math.floor(10.5 + 30*_coordinate(index,11))
    add = 0.5 * 24**_coordinate(index,13)
    tau = 20 * 12.5**_coordinate(index,17)
    return g, theta, reset, hold, add, -math.expm1(-0.1*g/c), math.exp(-0.1/tau)


def _drive(current):
    x = np.asarray(current,dtype=float)
    if x.shape != (10000,) or not np.all(np.isfinite(x)) or np.max(np.abs(x))>2000:
        raise ValueError('Expected a finite 1 s stimulus at 10 kHz in pA')
    return x


def predict(fit_result,current):
    """Return the timed forecast in ms from the fitted 1-based adaptive index."""
    g,theta,reset,hold,add,fraction,retain = _params(int(fit_result))
    v = boost = 0.
    events = []
    remain = 0
    for tick, current_pa in enumerate(_drive(current).tolist(),1):
        boost *= retain
        if remain:
            remain -= 1
        else:
            v += fraction*(current_pa/g-v)
            if v >= theta+boost:
                events.append(tick/10)
                boost += add
                remain = hold
                v = reset
    if len(events)>500:
        raise ValueError('Unstable neuron')
    return events


@lru_cache(maxsize=1)
def _grid():
    return np.array([_params(i) for i in range(1,513)]).T.copy()


def _joint(anchor):
    """Evaluate the joint voltage/count/timing/latency loss on one anchor."""
    g,theta,reset,hold,add,fraction,retain = _grid()
    drive = _drive(anchor['current'])
    target = np.asarray(anchor['voltage'],dtype=float)
    actual = np.asarray(anchor['events'],dtype=float)
    if (target.shape != (1000,) or actual.ndim!=1 or not np.all(np.isfinite(target))
            or not np.all(np.isfinite(actual)) or np.any(np.diff(actual)<0)):
        raise ValueError('Expected finite 1 ms means and ordered spike times in ms')
    v = np.zeros(512)
    boost = np.zeros(512)
    blocked_until = np.zeros(512)
    total = np.zeros(512)
    squares = np.zeros(512)
    trains = [[] for _ in range(512)]
    for t,pa in enumerate(drive,1):
        boost *= retain
        active = t>blocked_until
        np.add(v, fraction*(pa/g-v), out=v, where=active)
        fired = v>=theta+boost
        if fired.any():
            inds = np.flatnonzero(fired)
            for i in inds:
                trains[i].append(t/10)
            v[inds] = reset[inds]
            boost[inds] += add[inds]
            blocked_until[inds] = t+hold[inds]
        total += v
        if t%10 == 0:
            squares += (target[t//10-1]-total/10)**2
            total.fill(0.)
    loss = np.sqrt(squares/1000)/10
    actual = actual.tolist()
    n = len(actual)
    for i,train in enumerate(trains):
        m=len(train)
        if m>500: raise ValueError('Unstable neuron')
        hits=j=0
        for ev in train:
            while j<n and ev-actual[j]>5+1e-10:
                j+=1
            if j<n and ev-actual[j]>=-5-1e-10:
                hits+=1
                j+=1
        f1 = 2*hits/(m+n) if n+m else 1.
        latency = min(1.,abs(train[0]-actual[0])/50) if m and n else float(bool(n+m))
        loss[i]=loss[i]+abs(n-m)/10+(1-f1)+latency
    if not np.all(np.isfinite(loss)):
        raise ValueError('Nonfinite fitting loss')
    return loss


def fit(low,high):
    """Fit using only the negative and strongest positive calibration anchors.

    Each anchor supplies current (10,000 pA samples), voltage (1,000 mV
    means relative to baseline), and events (ordered ms times). Returns index.
    """
    return 1+int(np.argmin((_joint(low)+_joint(high))*.5))


def selftest():
    from pathlib import Path
    import gzip,json
    directory = Path(__file__).resolve().parents[1]/'calibration'
    trials = json.loads(gzip.decompress((directory/'development.json.gz').read_bytes()))
    record = json.loads((directory/'results.json').read_text())
    predictions = {(r['donor'],r['sweep']): r['arms']['cellAdaptive']['events']
                   for r in record['rows']}
    tested = []
    for row in record['calibrations']:
        cell = sorted([t for t in trials if t['donor']==row['donor']],key=lambda t:t['amplitude'])
        index = fit(cell[0],cell[-1])
        assert index==row['indices']['cellAdaptive'],(row['donor'],index,row['indices']['cellAdaptive'])
        for t in cell[1:-1]:
            key=(t['donor'],t['sweep'])
            events=predict(index,t['current'])
            assert events==predictions.pop(key),key
            tested.append(len(events))
        print('donor',row['donor'],'adaptive index',index,'targets',len(cell)-2,flush=True)
    assert len(record['calibrations'])==12 and len(tested)==21 and not predictions and sum(tested)==137
    print('PASS 12/12 indices, 21/21 exact event arrays, 137 predictions')


if __name__=='__main__':
    selftest()
