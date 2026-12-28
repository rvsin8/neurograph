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
import re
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


def select_native(stimuli, allow_noise):
    """Reconstruct the shortlist without the manifest, voltage data or production code."""
    steps = {}
    noise = []
    for key in sorted(stimuli, key=lambda x: int(x.split('_')[1])):
        index = int(key.split('_')[1])
        entry = stimuli[key]
        family = entry['aibs_stimulus_name'].asstr()[()]
        if family == 'Noise 1' and allow_noise:
            noise.append(index)
        if family != 'Long Square':
            continue
        amp = int(np.rint(float(entry['aibs_stimulus_amplitude_pa'][()])))
        target = (-70 if -130 <= amp <= -10 else 70 if 10 <= amp < 110 else
                  150 if 110 <= amp < 190 else 230 if 190 <= amp <= 280 else None)
        if target is not None and (target not in steps or abs(amp-target) < abs(steps[target][1]-target)):
            steps[target] = (index, amp)
    result = [(i, 'Long Square', a, goal) for goal, (i, a) in sorted(steps.items())]
    if noise:
        result.append((noise[0], 'Noise 1', None, None))
    return result


def native_onset(x, hz, amp):
    """Detect runs on the stimulus alone, using byte spans instead of a differenced mask."""
    if amp is None:
        driven = np.abs(x[hz//2:]) > .1
        check(driven.any(), 'missing noise')
        start = hz//2 + int(np.argmax(driven))
        check(np.std(x[start:start+hz]) > 1, 'noise variance')
    else:
        mask = (np.abs(x-amp) <= .1).astype('u1').tobytes()
        spans = [match.span() for match in re.finditer(b'\x01+', mask)]
        check(spans, 'missing step')
        start, end = max(spans, key=lambda pair: pair[1]-pair[0])
        check(abs((end-start)-hz) <= hz//1000, 'step length')
    check(start >= hz//10 and len(x) >= start+hz, 'incomplete window')
    check(np.max(abs(x[start-hz//10:start])) <= .1, 'holding current')
    check(np.max(abs(x[start:start+hz])) <= 2000, 'drive out of range')
    return start


def sources(directory):
    """Rebuild choices, onsets and native signals from cached NWBs, with no model calls."""
    import h5py
    seen, keys = set(), set()
    for row in load('development')+load('test'):
        file = directory / f"{row['file']}.nwb"
        with file.open('rb') as h:
            check(hashlib.file_digest(h, 'sha256').hexdigest() == row['sha256'], 'NWB hash')
        with h5py.File(file) as f:
            check(int(f['general/aibs_specimen_id'][()]) == row['specimen'], 'specimen')
            check(f['general/aibs_cre_line'].asstr()[()] == 'Sst-IRES-Cre', 'line')
            check(f['general/subject/species'].asstr()[()] == 'Mus musculus', 'species')
            provenance = f['general/generated_by'].asstr()[:]
            tags = dict(zip(provenance[::2], provenance[1::2], strict=True))
            # This independent path targets the released 1.0 archive only, already SI.
            check(tags['pipeline'] == 'IVSCC' and tags['version'] == '1.0' == row['IVSCC'], 'version')
            inputs = f['stimulus/presentation']
            picks = select_native(inputs, row['split'] == 'test')
            check(all(any(a is not None and sign*a > 0 for _, _, a, _ in picks)
                      for sign in (-1, 1)), 'missing polarity')
            for (index, family, amp, target), s in zip(picks, row['sweeps'], strict=True):
                check((index, family, amp, target) == (s['sweep'], s['family'], s['amplitude'], s['target']),
                      'disagrees with prespecified sweep selection')
                name = 'Sweep_'+str(index)
                stimulus, response = inputs[name], f['acquisition/timeseries/'+name]
                hz = int(stimulus['starting_time'].attrs['rate'])
                check(hz > 0 and hz % 10000 == 0 and hz == s['rate_Hz'], 'sample frequency')
                for group, unit in [(stimulus, b'Amps'), (response, b'Volts')]:
                    check(group['starting_time'].attrs['rate'] == hz, 'paired rate')
                    check(group['starting_time'][()] == s['origin_s'], 'origin')
                    check(group['aibs_stimulus_name'].asstr()[()] == family, 'stimulus family')
                    check(group['data'].attrs['unit'] == unit, 'bad SI unit')
                x = stimulus['data'][:].astype('d')*1e12
                check(x.ndim == 1 and np.isfinite(x).all(), 'invalid current')
                start = native_onset(x, hz, amp)
                check(start == s['onsetIndex'], 'onset disagreement')
                y = response['data'][:].astype('d')*1e3
                check(y.shape == x.shape and np.isfinite(y).all(), 'invalid recording')
                current, voltage = [v[start-hz//10:start+hz] for v in (x, y)]
                baseline = float(np.median(voltage[:hz//10]))
                sd = float(np.std(voltage[:hz//10]))
                equal(baseline, s['baseline_mV'], 'pre-onset median')
                equal(sd, s['baselineSD_mV'], 'pre-onset SD')
                check(-100 <= baseline <= -35 and sd <= 5, 'baseline')
                check(voltage[-hz:].min() >= -150 and voltage[-hz:].max() <= 100, 'voltage bounds')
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
    print(f'All {len(keys)} sweeps in 28 cached NWBs match independent selection, onsets, QC,'
          ' waveform and event hashes.')


if __name__ == '__main__':
    independent()
    if len(sys.argv) > 1:
        sources(Path(sys.argv[1]))
