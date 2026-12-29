"""Audit the original private M1 bundle without extracting or executing it.

Usage: python recount_m1.py PATH/NeuroGraph-M1-Study.zip
"""
import csv
import gzip
import hashlib
import io
import itertools
import json
from pathlib import Path
import sys
import zipfile

import numpy as np


def check(value, message):
    if not value:
        raise ValueError(message)


def audit(filename):
    digest = hashlib.file_digest(filename.open('rb'), 'sha256').hexdigest()
    check(digest == 'c17f877d780609f5128153649c00cbb934503d81ddde6d396a400c5fe1add4e1', 'private archive changed')
    z = zipfile.ZipFile(filename)
    root = 'NeuroGraph-M1/'
    exp = root + 'experiments/m1_als_disinhibition/'
    assets = {path: sha for sha, path in (line.split() for line in z.read(root+'SHA256SUMS').decode().splitlines())}
    check(len(assets) == len(z.namelist()) - 1 == 94, 'unexpected archive')
    for path, sha in assets.items():
        check(hashlib.sha256(z.read(root+path)).hexdigest() == sha, path)

    summary = json.loads(z.read(exp+'results/summary.json'))
    for path, sha in summary['raw_sha256'].items():
        check(assets[exp[len(root):]+'raw/'+path] == sha, path)
    xvals = [0, .45, .9, 1.8, 3.6, 7.2, 14.4]
    yvals = [0, .225, .45, .9, 1.8, 3.6, 7.2]
    points = list(itertools.product(xvals, yvals))
    groups = [(None, None)] + points
    pri = groups.index((.9, 3.6))
    # Axes: setting (S1 first), wiring, blocked, driven, population/window
    counts = np.zeros((50, 12, 2, 2, 4), dtype=np.int64)
    identical = np.zeros((50, 12), dtype=np.int64)
    n = events = 0
    for w, seed in itertools.product(range(20, 32), range(1, 5)):
        raw = z.read(exp+f'raw/runs-{w}-{seed}.jsonl.gz')
        trials = {}
        for line in gzip.decompress(raw).splitlines():
            r = json.loads(line)
            g = groups.index((r['x'], r['y']))
            b, d = int(r['blocked']), r['drive'] // 100
            key = (g, b, d)
            check(r['wiring'] == w and r['noise'] == seed and r['ticks'] == 53000 and
                  r['model'] == ('M1' if g else 'S1') and key not in trials and
                  r['drive'] in (0, 100) and (g or not b), 'trial assignment')
            check(r['stimuli'] == [dict(start=0, end=51000, targets=list(range(90, 94)), amplitude=100*d),
                                   dict(start=41000, end=51000, targets=list(range(67, 85)), amplitude=400)], 'stimulus')
            check(r['gI_min'] >= 0 and r['gE_min'] >= 0 and (not b or r['gI_max'] == 0), 'conductance')
            a = np.asarray(r['spikes'], dtype=np.int64)
            tick = a // 128 - 2000
            cell = a % 128
            check(len(a) == r['count'] and np.all(np.diff(a) > 0) and np.all(cell < 94)
                  and tick[0] >= -2000 and tick[-1] < 51000, 'events')
            n += 1
            events += len(a)
            e = (cell >= 67) & (cell < 85)
            sp = (tick >= 1000) & (tick < 41000)
            counts[g, w-20, b, d] += [(e & sp).sum(), (e & (tick >= 41000)).sum(),
                                      (sp & (cell >= 85) & (cell < 90)).sum(), (sp & (cell >= 90)).sum()]
            trials[key] = (a[tick < 0], a[(tick >= 0) & e], r['noiseKeys'])
        check(len(trials) == 198, 'coverage')
        for g in range(50):
            for b in range(1 if g == 0 else 2):
                ctrl, driven = [trials[g, b, d] for d in (0, 1)]
                check(np.array_equal(ctrl[0], driven[0]) and ctrl[2] == driven[2], 'pairing')
                if b:
                    identical[g, w-20] += int(np.array_equal(ctrl[1], driven[1]))

    diff = counts[:, :, 0, 1] - counts[:, :, 0, 0]
    sp, ev, pv, sst = diff.transpose(2, 0, 1)
    r1, r2, r3 = sp > 0, ev >= 72, (np.abs(ev) >= 72) & (identical == 4)
    joint = r1 & r2 & r3
    reversal = r1 & (sp[0] < 0)
    cut = sp[[0]+[groups.index((0, y)) for x, y in points]]
    mediation = joint & (sst > 0) & (pv < 0) & (cut <= 0)
    flags = dict(r1=r1, r2=r2, r3=r3, joint=joint, reversal=reversal,
                 mediation=mediation, blocked_equal=identical == 4)
    csvrows = list(csv.DictReader(io.StringIO(z.read(exp+'results/per_wiring.csv').decode())))
    seen = set()
    for row in csvrows:
        ix = (groups.index((float(row['x']), float(row['y']))), int(row['wiring']) - 20)
        check(ix not in seen and 1 <= ix[0] <= 49 and 0 <= ix[1] < 12, 'wiring ID')
        seen.add(ix)
        for name, flag in flags.items():
            check(row[name] == str(flag[ix]), f'{ix} {name}')
        for k, name in enumerate(('sp', 'ev', 'pv', 'sst')):
            check(int(row[name+'_delta_spikes']) == diff[ix][k], f'{ix} {name} counts')
    check(len(seen) == 588, 'wiring coverage')
    for g, row in enumerate(summary['grid'], 1):
        check((row['x'], row['y']) == groups[g], 'grid order')
        for name, flag in flags.items():
            voters = flag[g].sum()
            check(row[name+'_n'] == voters and row[name+'_pass'] == (voters >= 10), name)
        for k, name in enumerate(('sp', 'ev', 'pv', 'sst')):
            rates = counts[g, :, :, :, k].sum(axis=0) / (12 * [288, 72, 80, 64][k])
            for b, prefix in enumerate(('', 'blocked_')):
                for measure, rate in zip(('control', 'driven', 'delta'), [*rates[b], rates[b,1]-rates[b,0]]):
                    key = f'{prefix}{name}_{measure}_hz'
                    check(abs(row[key]-rate) < 1e-12, key)
    check(len(summary['grid']) == 49 and summary['primary'] == summary['grid'][pri-1], 'primary')
    verdict = 'PASS' if joint[pri].sum() >= 10 else 'FAIL'
    check(summary['verdict'] == verdict, 'verdict')
    return dict(archive_sha256=digest, records=n, events=events, blocked_matches=int(identical.sum()),
                primary_sp_counts=counts[pri, :, 0, :, 0].sum(axis=0).tolist(),
                primary_ev_counts=counts[pri, :, 0, :, 1].sum(axis=0).tolist(),
                primary_delta_hz=(diff[pri].mean(axis=0)/[288,72,80,64]).tolist(),
                s1_sp_delta_hz=float(sp[0].mean()/288), primary_votes={k: int(v[pri].sum()) for k,v in flags.items()},
                grid_passes={k: int((v[1:].sum(axis=1) >= 10).sum()) for k,v in flags.items()},
                verdict=verdict)


if __name__ == '__main__':
    print(json.dumps(audit(Path(sys.argv[1])), indent=2))
