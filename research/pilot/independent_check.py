"""Second arithmetic path, no imports from the pilot or production analysis.

It takes the released loss definition as fixed. Coincidence counts use
dynamic programming; intervals use explicit order statistics; p values
enumerate all 2**n sign vectors. This is a software check, not peer review.
"""
import gzip
import hashlib
import itertools
import json
import math
import statistics
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

P = Path(__file__).resolve().parent
R = P/'results'
ROOT = P.parents[1]
ARMS = ('constrained', 'nominal', 'lif', 'wide')


def load(name):
    return json.loads((R/(name+'.json')).read_text())


def check(ok, detail):
    if not ok:
        raise ValueError(detail)


def equal(a, b, detail):
    if a is None or b is None:
        check(a == b, detail)
    else:
        check(math.isclose(a, b, rel_tol=2e-12, abs_tol=2e-12), f'{detail}: {a} vs {b}')


def optimal_matches(left, right):
    previous = [0]*(len(right)+1)
    for event in left:
        row = [0]
        for j, other in enumerate(right):
            close = int(abs(round(event*1e6)-round(other*1e6)) <= 5000000)
            row.append(max(row[-1], previous[j+1], previous[j]+close))
        previous = row
    return previous[-1]


def metrics(r, p):
    check('failed' not in p, 'archive contains a failed prediction: check penalty manually')
    err = math.sqrt(statistics.fmean((x-y)**2 for x, y in zip(r['voltage'], p['voltage'], strict=True)))
    a, b = r['events'], p['events']
    count = len(b)-len(a)
    n = len(a)+len(b)
    f1 = 2*optimal_matches(a, b)/n if n else 1.
    return dict(loss=err+abs(count)/10, rmse=err, rateMAE=abs(count), bias=count,
                f1=f1, silentBoth=int(n == 0), f1Active=f1 if a else None)


def interval(vector, record):
    x = [v for v in vector if v is not None]
    check(len(x) == record['n'], 'number of independent donors')
    equal(statistics.fmean(x) if x else None, record['mean'], 'mean')
    if not x:
        check(record['ci'] is None, 'unexpected interval')
        return
    sample = np.random.default_rng(7331).integers(len(x), size=(10000, len(x)))
    ordered = np.sort(np.asarray(x, dtype=float)[sample].sum(axis=1)/len(x))
    for quantile, found in zip((.025, .975), record['ci'], strict=True):
        pos = quantile*9999
        k = int(pos)
        expected = ordered[k]+(ordered[k+1]-ordered[k])*(pos-k)
        equal(expected, found, 'percentile')


def independent():
    registry = load('development') + load('test')
    check([d['split'] for d in registry] == ['train']*8+['validation']*4+['test']*16, 'unexpected split')
    banned = {312883165, 313401544, 313401532, 320827603, 320827627, 320827615}
    check(not banned.intersection(r['donor'] for r in registry), 'overlap with RC1')
    for name in ('donor', 'specimen', 'file', 'sha256'):
        check(len({r[name] for r in registry}) == 28, f'nonunique {name}')
    archived = load('report')
    score_file = load('scores')
    scores = {(s['donor'], s['sweep']): s for s in score_file}
    check(len(scores) == len(score_file), 'duplicated keys')
    by_family = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    count = 0
    for source in load('trace-index'):
        donor = source['donor']
        data = gzip.decompress((ROOT/'public/pilot'/f'{donor}.json.gz').read_bytes())
        check(hashlib.sha256(data).hexdigest() == source['uncompressedSHA256'], 'derived trace bytes')
        traces = json.loads(data)
        steps = sorted([s for s in traces if s['amplitude'] is not None], key=lambda s: s['amplitude'])
        for s in traces:
            table = scores.pop((donor, s['sweep']))
            predictions = s['predictions'].copy()
            predictions['zero'] = dict(events=[], voltage=[0.]*1000)
            endpoint = 'secondary'
            if s['family'] == 'Long Square':
                endpoint = 'primary'
                previous = steps[steps.index(s)-1]
                check(table['shiftedFrom'] == previous['sweep'], 'control permutation')
                predictions['shifted'] = previous['predictions']['constrained']
            check(set(predictions) == set(table['scores']), 'arm missing')
            for name, p in predictions.items():
                measured = metrics(s['recorded'], p)
                for key, value in measured.items():
                    equal(value, table['scores'][name][key], 'sweep '+key)
                by_family[endpoint][donor][name].append(measured)
                count += 1
    check(not scores, 'unmatched scores')
    print(f'No donor or source overlap. All {count} per-command model and control records agree.')
    for endpoint, donors in sorted(by_family.items()):
        report = archived[endpoint]
        n = len(donors)
        check(n == report['n'], 'wrong donor count')
        arms = report['summaries']
        estimates = defaultdict(lambda: defaultdict(list))
        for donor, batch in sorted(donors.items()):
            for arm, rows in batch.items():
                for key in rows[0]:
                    values = [r[key] for r in rows if r[key] is not None]
                    estimates[arm][key].append(statistics.fmean(values) if values else None)
        for arm in arms:
            for key, series in estimates[arm].items():
                interval(series, arms[arm][key])
        decision = True
        for arm, effect in report['effects'].items():
            for key, target in {'loss': effect, **effect['components']}.items():
                x = [v-u for u, v in zip(estimates['constrained'][key], estimates[arm][key], strict=True)
                     if u is not None and v is not None]
                interval(x, target)
                if key != 'loss':
                    continue
                wins = sum(d > .5 for d in x)
                p = sum(sum(b) >= wins for b in itertools.product((0, 1), repeat=n))/(2**n)
                check(wins == target['wins'], 'wins')
                equal(p, target['tail'], 'sign tail')
                equal(statistics.median(x), target['median'], 'median')
                sd = statistics.stdev(x)
                equal(statistics.fmean(x)/sd if sd else None, target['dz'], 'standardized effect')
                decision &= ((p <= .05 and statistics.fmean(x) > .5)
                             if arm in ARMS else statistics.fmean(x) > 0.)
        if endpoint == 'primary':
            check(decision == report['superiority'], 'decision')
        print(f'{endpoint}: {n} donors. Means, paired differences, percentile intervals,'
              ' standardized effects and enumerated sign probabilities agree.')
    print('Primary joint superiority:', archived['primary']['superiority'])


def sources(directory):
    """Read cached native traces independently. No network, model fitting or new score."""
    import h5py
    seen, keys = set(), set()
    for row in load('development')+load('test'):
        file = directory / f"{row['file']}.nwb"
        with file.open('rb') as h:
            check(hashlib.file_digest(h, 'sha256').hexdigest() == row['sha256'], 'NWB hash')
        with h5py.File(file) as f:
            check(int(f['general/aibs_specimen_id'][()]) == row['specimen'], 'specimen')
            for s in row['sweeps']:
                name = 'Sweep_'+str(s['sweep'])
                start, hz = s['onsetIndex'], s['rate_Hz']
                def signal(group, scale):
                    group = f[group + '/' + name]
                    d = group['data']
                    check(float(group['starting_time'].attrs['rate']) == hz, 'sample frequency')
                    check(group['aibs_stimulus_name'][()].decode() == s['family'], 'stimulus')
                    conversion = 1. if row['IVSCC'] == '1.0' else float(d.attrs['conversion'])
                    return d[start-hz//10:start+hz].astype('d')*conversion*scale

                current = signal('stimulus/presentation', 1e12)
                voltage = signal('acquisition/timeseries', 1e3)
                baseline = float(np.median(voltage[:hz//10]))
                equal(baseline, s['baseline_mV'], 'pre-onset median')
                check(np.max(abs(current[:hz//10])) <= .1, 'holding current')
                if s['amplitude'] is not None:
                    check(abs(float(np.median(current[-hz:]))-s['amplitude']) <= .1, 'step level')
                below = voltage[hz//10-1:-1] < -20.
                crossing = np.nonzero(np.logical_and(below, voltage[-hz:] >= -20.))[0]
                events, next_allowed = [], 0
                for i in crossing:
                    if i >= next_allowed:
                        next_allowed = i + hz//500
                        events.append(float(i)*1000/hz)
                signals = dict(eventsSHA256=events,
                               currentSHA256=current[-hz:].reshape((10000, -1)).mean(1),
                               deltaVSHA256=(voltage[-hz:]-baseline).reshape((1000, -1)).mean(1))
                for key, x in signals.items():
                    check(hashlib.sha256(np.array(x, dtype='<f8').tobytes()).hexdigest() == s[key],
                          'independent extraction failed '+key)
                check(s['deltaVSHA256'] not in seen, 'voltage duplication')
                seen.add(s['deltaVSHA256'])
                keys.add((row['specimen'], s['sweep']))
    check(len(keys) == len(seen), 'sweep overlap')
    print(f'All {len(keys)} selected sweeps in 28 cached NWBs match native waveforms and event hashes.')


if __name__ == '__main__':
    independent()
    if len(sys.argv) > 1:
        sources(Path(sys.argv[1]))
