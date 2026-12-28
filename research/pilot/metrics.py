"""All inference uses paired donors. No sample- or spike-level bootstrap."""
from collections import defaultdict
import math

import numpy as np

from cohort import require
from models import COMPARATORS

MARGIN = .5
METRICS = ('loss', 'rmse', 'rateMAE', 'bias', 'f1', 'silentBoth', 'f1Active')


def matches(actual, predicted):
    i = j = count = 0
    while i < len(actual) and j < len(predicted):
        delta = predicted[j] - actual[i]
        # Edge tolerance is far smaller than the native 0.005 ms resolution.
        if delta < -5 - 1.e-10:
            j += 1
        elif delta > 5 + 1.e-10:
            i += 1
        else:
            count += 1
            i += 1
            j += 1
    return count


def score(recorded, pred):
    if 'failed' in pred:
        return {**dict.fromkeys(METRICS), 'loss': 1000., 'failure': pred['failed']}
    v = np.asarray(pred['voltage']) - np.asarray(recorded['voltage'])
    require(v.shape == (1000,) and np.isfinite(v).all(), 'incomplete voltage trace')
    rmse = float(np.sqrt(np.mean(v*v)))
    actual, predicted = recorded['events'], pred['events']
    total = len(actual)+len(predicted)
    bias = len(predicted)-len(actual)
    f1 = 2*matches(actual, predicted)/total if total else 1.
    return dict(loss=rmse+.1*abs(bias), rmse=rmse, rateMAE=abs(bias), bias=bias,
                f1=f1, silentBoth=int(total == 0), f1Active=f1 if actual else None)


def observed(trial):
    return dict(voltage=trial.voltage, events=trial.events)


def average(values):
    valid = [v for v in values if v is not None]
    return float(np.mean(valid)) if valid else None


def by_donor(rows, arms):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row['donor']].append(row)
    results = []
    for donor, batch in sorted(grouped.items()):
        measurements = dict(donor=donor, n=len(batch), arms={})
        for arm in arms:
            metrics = [item['scores'][arm] for item in batch]
            measurements['arms'][arm] = {
                **{key: average([s[key] for s in metrics]) for key in METRICS},
                'failures': sum('failure' in s for s in metrics),
                'activeCommands': sum(s['f1Active'] is not None for s in metrics),
                'successfulCommands': sum('failure' not in s for s in metrics),
            }
        results.append(measurements)
    return results


def interval(values):
    x = np.array([v for v in values if v is not None], dtype=np.float64)
    if not len(x):
        return dict(n=0, mean=None, ci=None)
    require(np.isfinite(x).all(), 'nonfinite summary')
    rng = np.random.Generator(np.random.PCG64(7331))
    draws = rng.choice(x, size=(10000, len(x)), replace=True)
    return dict(n=len(x), mean=float(x.mean()),
                ci=np.percentile(draws.mean(axis=1), [2.5, 97.5], method='linear').tolist())


def paired(values):
    x = np.asarray(values)
    wins, n = int((x > MARGIN).sum()), len(x)
    p = sum(math.comb(n, j) for j in range(wins, n+1))/2**n
    sd = float(np.std(x, ddof=1)) if n > 1 else 0.
    return dict(**interval(x), median=float(np.median(x)), wins=wins, tail=p,
                dz=float(x.mean())/sd if sd > 0 else None)


def component_difference(rows, arm, key):
    # Compare corresponding successes only. Primary L always retains penalties.
    differences = defaultdict(list)
    for row in rows:
        delta, base = row['scores'][arm][key], row['scores']['constrained'][key]
        if delta is not None and base is not None:
            differences[row['donor']].append(delta-base)
    return dict(**interval([average(differences[d]) for d in sorted(differences)]),
                commands=sum(map(len, differences.values())))


def summarize(rows, control, primary):
    arms = ('constrained', *COMPARATORS, 'zero', control)
    donors = by_donor(rows, arms)
    require(len(donors) >= (12 if primary else 8), 'insufficient donors')
    measurements = [item['arms'] for item in donors]
    summaries, effects = {}, {}
    for arm in arms:
        summaries[arm] = {k: interval([m[arm][k] for m in measurements]) for k in METRICS}
        summaries[arm]['failures'] = sum(m[arm]['failures'] for m in measurements)
        if arm != 'constrained':
            effects[arm] = paired([m[arm]['loss'] - m['constrained']['loss'] for m in measurements])
            effects[arm]['components'] = {
                k: component_difference(rows, arm, k)
                for k in METRICS if k != 'loss'
            }
    result = dict(n=len(donors), commands=len(rows), donors=donors,
                  summaries=summaries, effects=effects)
    if primary:
        gates = {k: effects[k]['tail'] <= .05 and effects[k]['mean'] > MARGIN for k in COMPARATORS}
        gates['controls'] = all(effects[k]['mean'] > 0 for k in ('zero', control))
        gates['complete'] = not any(summaries[k]['failures'] for k in ('constrained', *COMPARATORS))
        result.update(gates=gates, superiority=all(gates.values()))
    return result
