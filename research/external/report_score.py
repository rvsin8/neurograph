"""Independent score check. Run python check.py ../latency/curve0.json NEW.json.

The 'curve' arm from the supplied files defines the baseline. If omitted, use
group 1. A timing hit requires a unique event within 5 ms. 'later' metrics strip
the first event of each train before rematching. Those counts need not equal
overall matches minus first-event successes. Pairing is within donor. Donor
intervals are descriptive and do not account for re-use of the development set.
"""
from collections import defaultdict
import argparse
import gzip
import hashlib
import json
from math import isfinite
from pathlib import Path
from statistics import fmean
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TOL = 5.0000000001
HASH = '8f3cada760d9a28c79ec8b74ce91bb00acecb8b0125107590a0b74c52d4a34c5'


def require(test, message):
    if not test:
        raise ValueError(message)


def labels():
    packed = (ROOT/'calibration'/'development.json.gz').read_bytes()
    require(hashlib.sha256(packed).hexdigest() == HASH, 'Wrong input hash')
    groups = defaultdict(list)
    for rec in json.loads(gzip.decompress(packed)):
        groups[rec['donor']].append(rec)
    target = {}
    for d, trials in sorted(groups.items()):
        for t in sorted(trials, key=lambda r: r['amplitude'])[1:-1]:
            target[d, t['sweep']] = t['events']
    require((len(groups), len(target), sum(map(len, target.values())),
             sum(bool(x) for x in target.values())) == (12, 21, 264, 14), 'Cohort error')
    return target


def load(paths, target):
    arms = {}
    for path in paths:
        rows = json.loads(path.read_text())['forecasts']
        keys = [(r['donor'], r['sweep']) for r in rows]
        require(set(keys) == target.keys() and len(keys) == len(target), 'Mismatched sweep IDs')
        names = rows[0]['events'].keys()
        require(all(r['events'].keys() == names for r in rows), 'Partial forecasts')
        for arm in names:
            p = {k:r['events'][arm] for k, r in zip(keys, rows)}
            require(all(x == sorted(x) and all(isfinite(t) and 0 <= t <= 1000 for t in x)
                        for x in p.values()), f'Bad event train in {arm}')
            require(arm not in arms or p == arms[arm], f'Conflicting arm {arm}')
            arms[arm] = p
    return arms


def hits(a, b):
    j = n = 0
    for t in a:
        while j < len(b) and b[j] < t - TOL:
            j += 1
        if j == len(b):
            break
        if b[j] <= t + TOL:
            j += 1
            n += 1
    return n


def dynamic(a, b):
    # Ordered one-to-one maximum via an independent recurrence
    last = [0] * (len(b) + 1)
    for x in a:
        row = [0]
        for j, y in enumerate(b):
            row.append(max(row[-1], last[j+1], last[j]+int(abs(x-y) <= TOL)))
        last = row
    return last[-1]


def shifted(a, b):
    scale = 2 / (len(a) + len(b))
    return scale * fmean(hits(a, sorted((t+k) % 1000 for t in b)) for k in range(10, 1000, 10))


def interval(values):
    a = np.asarray(list(values), dtype=float)
    if not len(a): return dict(mean=None,low=None,high=None,donors=0)
    samples = np.random.default_rng(42).choice(a, size=(10000, len(a))).mean(axis=1)
    lo, hi = np.percentile(samples, [2.5, 97.5])
    return dict(mean=float(a.mean()), low=float(lo), high=float(hi), donors=len(a))


def score(target, pred):
    measures = defaultdict(lambda: defaultdict(list))
    tp = late = first = silent = n = npred = ln = lpred = dup = 0
    for key, a in target.items():
        b = pred[key]
        x, y = a[1:], b[1:]
        h, l = hits(a,b), hits(x,y)
        require((h,l) == (dynamic(a,b), dynamic(x,y)), 'Event recount discrepancy')
        tp += h
        late += l
        n += len(a)
        npred += len(b)
        ln += len(x)
        lpred += len(y)
        dup += len(b)-len(set(b))
        z = measures[key[0]]
        z['MAE'].append(abs(len(a)-len(b)))
        if a:
            first += int(bool(b) and abs(a[0]-b[0]) <= TOL)
        else:
            silent += len(b)
        for u,v,m,fields in [(a,b,h,('F1','shift','excess')), (x,y,l,('laterF1','laterShift','laterExcess'))]:
            if u:
                f = 2*m/(len(u)+len(v))
                null = shifted(u,v)
                for name, val in zip(fields,(f,null,f-null)):
                    z[name].append(val)
    donors = {d: {k:fmean(v) for k,v in row.items()} for d,row in sorted(measures.items())}
    ci = {k:interval(row[k] for row in donors.values() if k in row)
          for k in ('F1','laterF1','MAE','shift','excess','laterShift','laterExcess')}
    require(ci['F1']['donors'] > 0, 'No active donor')
    stats = {k:x['mean'] for k,x in ci.items()}
    stats.update(matches=tp, emitted=npred, FP=npred-tp, FN=n-tp, first=first,
                 falseOnSilent=silent, duplicates=dup, precision=tp/npred if npred else None,
                 recall=tp/n, pooledF1=2*tp/(n+npred), laterHits=late,
                 laterObserved=ln,laterEmitted=lpred,laterFP=lpred-late,laterFN=ln-late,
                 laterPrecision=late/lpred if lpred else None,laterRecall=late/ln if ln else None)
    return dict(stats=stats, ci=ci, donors=donors)


