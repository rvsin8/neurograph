"""Verify frozen predictions without the TS engine, its matcher or the fitting code."""
from collections import defaultdict
import gzip
import hashlib
from itertools import product
import json
import math
from pathlib import Path
from statistics import fmean, median
import sys

D = Path(__file__).resolve().parent
F = D.parent/'fidelity'
sys.path.insert(0, str(F))
from audit_archive import check, close, check_interval
from scalar import coincidence, measure, predict
from verify import aggregate


def recalculate():
    raw = (D/'signals.json.gz').read_bytes()
    report = json.loads((D/'result.json').read_text())
    check(hashlib.sha256(raw).hexdigest() == report['input_sha256'], 'input digest')
    data = json.loads(gzip.decompress(raw))
    pool = json.loads((D.parent/'pilot/cohort.json').read_text())
    before = set(pool['excluded']) | {d['donor'] for d in pool['pool'][:44]}
    native = []
    for entry, expected in zip(data['manifest'],pool['pool'][44:],strict=True):
        check(entry['donor'] == expected['donor'] and entry['donor'] not in before and
              entry['specimen'] == min(expected['specimens']), 'held-out identity')
        before.add(entry['donor'])
        for sweep in entry['sweeps']:
            native.append((entry['file'],sweep['sweep'],sweep['onsetIndex']))
    names = ('constrained','old_constrained','lif','wide')
    models = json.loads((F/'models.json').read_text())
    records, by_mouse, counts = [], defaultdict(list), defaultdict(list)
    receipts = json.loads((D/'native.json').read_text())
    for t, saved, triple, receipt in zip(data['signals'],report['rows'],native,receipts,strict=True):
        d = t['donor']
        row = dict(donor=d, actual=len(t['events']),key=str(t['specimen'])+'/'+str(t['sweep']))
        check([*triple,row['actual']] == receipt and triple[1] == t['sweep'], 'native receipt')
        check(all(saved[k] == v for k,v in row.items()) and t['family']=='Noise 2','trial')
        by_mouse[d].append(t)
        counts[tuple(t['current'])].append(row['actual'])
        row['arms'] = {}
        for name in names:
            prediction = predict(models[name], t['current'])
            check(prediction[1] == saved['events'][name], 'event time')
            metrics = measure(t['voltage'],t['events'],prediction)
            row['arms'][name] = metrics
            ref = saved['arms'][name]
            check(metrics.keys() == ref.keys(), 'missing endpoint')
            for key, value in metrics.items():
                close(value,ref[key])
        records.append(row)
    test = report['test']
    aggregate(records,test,names,False)
    check(len(by_mouse) == test['active'] == 8 and all(r['actual'] for r in records),'denominator')
    reps = defaultdict(list)
    for d,p in zip(sorted(by_mouse),report['repeats'],strict=True):
        a,b = by_mouse[d]
        check(p['donor'] == d and p['matched'] and a['current'] == b['current'], 'repeat input')
        reps['active'].append(coincidence(a['events'],b['events']))
        reps['mae'].append(abs(len(a['events'])-len(b['events'])))
        reps['rmse'].append(math.sqrt(fmean((x-y)**2 for x,y in
                                           zip(a['voltage'],b['voltage'],strict=True))))
        for metric, seq in reps.items():
            close(seq[-1],p[metric])
    for metric, seq in reps.items():
        check_interval(seq, report['agreement'][metric])

    def values(name, k):
        return [fmean(r['arms'][name][k] for r in records if r['donor']==d) for d in sorted(by_mouse)]

    metrics = {k:values('constrained',k) for k in ('rmse','mae','active','excess')}
    gates = dict(active=fmean(metrics['active'])>=.5, count=fmean(metrics['mae'])<=5,
                 voltage=fmean(metrics['rmse'])<=12, excess=fmean(metrics['excess'])>=.1)
    for name in names[1:]:
        ref = test['effects'][name]
        diffs = {}
        for k in ('rmse','mae','active'):
            diffs[k] = [x-y for x,y in zip(metrics[k],values(name,k),strict=True)]
            check_interval(diffs[k],ref[k])
        wins = sum(v>.05 for v in diffs['active'])
        tail = fmean(sum(z)>=wins for z in product((0,1), repeat=len(by_mouse)))
        check(ref['wins']==wins and ref['tail']==tail, 'sign test')
        gates[name+'_timing'] = tail<=.05 and fmean(diffs['active'])>.05
        gates[name+'_voltage'] = fmean(diffs['rmse'])<=1.
    check(test['gates']==gates and test['passed']==all(gates.values()), 'joint test')
    # Retrospective bound only. Each of the eight mice contributed exactly two windows.
    floor = sum(sum(abs(v-median(c)) for v in c) for c in counts.values())
    check(floor == sum(
        sum(sorted(c)[-1-i]-sorted(c)[i] for i in range(len(c)//2)) for c in counts.values()),
        'count bound')
    return dict(donors=len(by_mouse), native_windows=len(receipts), predictions=len(records)*len(names),
                criteria_passed=sum(gates.values()), joint=all(gates.values()),
                post_hoc=dict(unique_commands=len(counts), counts_by_identical_input=list(counts.values()),
                              min_sum_absolute_error=floor,count_mae_floor=floor/len(records)))


if __name__=='__main__':
    print(json.dumps(recalculate(), indent=2))
