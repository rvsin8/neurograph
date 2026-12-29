"""NG-Allen-3. Sealed models, no fitting or replacement."""
import argparse
from collections import defaultdict
import gzip
import json
import math
from pathlib import Path
import subprocess
import sys
import time

import h5py
import numpy as np

D = Path(__file__).resolve().parent
F = D.parent / 'fidelity'
sys.path.insert(0, str(F))
from development_cache import pack, unpack, write
from acquire import verify, roster as second
from cohort import PILOT, SPECIMEN, encode, query, require, sha
from inputs import Trial, cohort, decode, detect, download, file_check, signal_sha, values
from evaluate_joint import COMPARE, f1, measure, summarize
from fit import check_partition
from metrics import interval
from models import simulate, plausibility

ARMS = ('constrained', *COMPARE)
NOISE = 'Noise 2'


def roster():
    old = cohort() + second()
    src = json.loads((PILOT/'cohort.json').read_text())
    fresh = [dict(split='test', rank=i, donor=d['donor'], specimen=min(d['specimens']))
             for i, d in enumerate(src['pool'][44:], 45)]
    for key in ('donor','specimen'):
        require(len(fresh) == 10 and len({r[key] for r in old+fresh}) == 54, 'overlap')
    require(not set(src['excluded']).intersection(x['donor'] for x in fresh), 'RC1')
    return fresh


def seal():
    for line in (D/'LOCK.sha256').read_text().splitlines():
        digest, path = line.split('  ', 1)
        require(sha(D.parents[1]/path) == digest, 'changed '+path)
    require(json.loads((D/'roster.json').read_text()) == roster(), 'changed roster')
    models = verify()
    return {arm: models[arm] for arm in ARMS}


def epochs(current, rate):
    samples = np.flatnonzero(abs(current[rate//2:]) > .1) + rate//2
    chunks = np.split(samples, np.flatnonzero(np.diff(samples) > rate//4)+1)
    require(len(chunks) == 3, 'expected three epochs')
    spans = [(int(c[0]), int(c[-1])+1) for c in chunks]
    require(all(abs((b-a)-3*rate) <= .05*rate for a,b in spans), 'epoch duration')
    levels = [float(current[a:b].mean()) for a,b in spans]
    require(levels[2] > max(levels[:2]), 'third is not strongest')
    start = spans[-1][0]
    require(np.max(abs(current[start-rate//10:start])) <= .1, 'holding')
    win = current[start:start+rate]
    require(np.std(win) > 1 and np.max(abs(win)) <= 2000, 'command QC')
    return start, spans, levels


def choices(group):
    return sorted(int(k.removeprefix('Sweep_')) for k, v in group.items()
                  if decode(v['aibs_stimulus_name'][()]) == NOISE)[:2]


def extract(f, row, version, pick):
    name = 'Sweep_'+str(pick['sweep'])
    a = f['stimulus/presentation/'+name]
    v = f['acquisition/timeseries/'+name]
    require(decode(v['aibs_stimulus_name'][()]) == NOISE, 'mismatched response')
    r, t = float(a['starting_time'].attrs['rate']), float(a['starting_time'][()])
    require(r == v['starting_time'].attrs['rate'] and r > 0 and r % 10000 == 0 and
            t == v['starting_time'][()] and np.isfinite(t), 'alignment')
    rate = int(r)
    current = values(a, 'Amps', version)
    try:
        i, spans, levels = epochs(current, rate)
    except ValueError as err:
        pick['rejected'] = str(err)
        return None
    pick.update(rate_Hz=rate, origin_s=t, onsetIndex=i, spans=spans, epochMean_pA=levels)
    volts = values(v, 'Volts', version)
    require(volts.shape == current.shape, 'length mismatch')
    pre = volts[i-rate//10:i]
    base, sd = float(np.median(pre)), float(pre.std())
    pick.update(baseline_mV=base, baselineSD_mV=sd)
    window = volts[i:i+rate]
    if not (-100 <= base <= -35 and sd <= 5 and window.min() >= -150 and window.max() <= 100):
        pick['rejected'] = 'voltage QC'
        return None
    drive = current[i:i+rate].reshape(10000, -1).mean(axis=1)
    trace = (window-base).reshape(1000, -1).mean(axis=1)
    events = detect(volts, i, rate)
    pick.update(eventsSHA256=signal_sha(events), currentSHA256=signal_sha(drive),
                deltaVSHA256=signal_sha(trace))
    return Trial('test', row['donor'], row['specimen'], NOISE, pick['sweep'],
                 None, drive, trace, events)


def acquire(cache, dest):
    require(not dest.exists(), 'refuse to overwrite')
    rows, batch = [], []
    for item in roster():
        row = dict(**item, sweeps=[])
        rows.append(row)
        try:
            meta, = query(SPECIMEN.format(item['specimen']))['msg']
            require((meta['donor_id'],meta['id']) == (item['donor'],item['specimen']), 'identity')
            file, = [f['id'] for f in meta['ephys_result']['well_known_files']
                     if f['path'].endswith('_ephys.nwb')]
            require(isinstance(file,int) and file > 0, 'file ID')
            row['file'] = file
            path = download(row, cache)
        except subprocess.CalledProcessError as e:
            row['excluded'] = 'transport exit '+str(e.returncode)
            print(row['donor'], row['excluded'], flush=True)
            continue
        row.update(sha256=sha(path), bytes=path.stat().st_size)
        with h5py.File(path) as f:
            version = file_check(f, row)
            row['IVSCC'] = '.'.join(map(str,version))
            picks = choices(f['stimulus/presentation'])
            for n in picks:
                pick = dict(sweep=n, family=NOISE, amplitude=None)
                row['sweeps'].append(pick)
                trial = extract(f, row, version, pick)
                if trial:
                    batch.append(trial)
            if not picks or all('rejected' in p for p in row['sweeps']):
                row['excluded'] = 'no valid Noise 2 window'
        print(row['donor'], row['sha256'], len(picks), row.get('excluded',''), flush=True)
    write(dest, dict(lock=sha(D/'LOCK.sha256'), manifest=rows, signals=pack(batch)))


def validate(data):
    require(data['lock'] == sha(D/'LOCK.sha256'), 'wrong seal')
    previous = [x for s in ('development', 'test')
                for x in json.loads((PILOT/f'results/{s}.json').read_text())]
    previous += json.loads(gzip.decompress((F/'signals.json.gz').read_bytes()))['manifest']
    ids = {r['file'] for r in previous}
    hashes = {r['sha256'] for r in previous}
    traces = {s.get('deltaVSHA256') for r in previous for s in r['sweeps']}
    for r, expected in zip(data['manifest'], roster(), strict=True):
        require(all(r[k] == v for k,v in expected.items()), 'roster mismatch')
        if 'file' in r:
            require(r['file'] not in ids, 'duplicate NWB ID')
            ids.add(r['file'])
        if 'sha256' not in r:
            require('excluded' in r and not r['sweeps'], 'source missing')
            continue
        require('file' in r and r['sha256'] not in hashes, 'duplicate NWB')
        hashes.add(r['sha256'])
        picks = [s['sweep'] for s in r['sweeps']]
        require(len(picks) <= 2 and picks == sorted(set(picks)), 'repeat selection')
        require(('excluded' in r) == all('rejected' in s for s in r['sweeps']), 'invalid exclusion')
        for s in r['sweeps']:
            require(s['family'] == NOISE and s['amplitude'] is None, 'stimulus drift')
            if 'rejected' not in s:
                require(s['deltaVSHA256'] not in traces, 'duplicate voltage')
                traces.add(s['deltaVSHA256'])
    batch = unpack(data['signals'])
    check_partition(batch, data['manifest'], 'test')
    return batch


def repeats(batch):
    groups = defaultdict(list)
    for t in batch:
        groups[t.donor].append(t)
    pairs = []
    for d, group in sorted(groups.items()):
        entry = dict(donor=d, sweeps=[t.sweep for t in group], matched=False)
        pairs.append(entry)
        if len(group) < 2:
            continue
        a, b = group
        delta = float(np.max(abs(a.current-b.current)))
        entry['driveDifference_pA'] = delta
        if delta <= .1:
            entry.update(matched=True, rmse=float(np.sqrt(np.mean((a.voltage-b.voltage)**2))),
                         mae=abs(len(a.events)-len(b.events)),
                         active=f1(a.events,b.events,5) if a.events or b.events else None)
    return pairs


def decision(rows):
    out = summarize(rows, ARMS, False)
    if out['n'] < 8:
        return dict(out, passed=None)
    if any(x['failures'] for x in out['summary'].values()):
        return dict(out, status='model failure', passed=False)
    if out['active'] < 8:
        return dict(out, status='insufficient active donors', passed=None)
    out['status'] = 'complete'
    totals, donors, active = out['summary'], out['donors'], out['active']
    c = totals["constrained"]
    gates = dict(active=c["active"]["mean"] >= .50, excess=c["excess"]["mean"] >= .10,
                 count=c["mae"]["mean"] <= 5, voltage=c["rmse"]["mean"] <= 12)
    effects = {}
    for a in COMPARE:
        diff = {k: [d["constrained"][k]-d[a][k] for d in donors.values()
                    if d[a][k] is not None] for k in ("active", "rmse", "mae")}
        wins = sum(x > .05 for x in diff["active"])
        tail = sum(math.comb(active, j) for j in range(wins, active+1))/2**active
        effects[a] = dict(wins=wins, tail=tail, **{k: interval(v) for k,v in diff.items()})
        gates[a+"_timing"] = tail <= .05 and effects[a]["active"]["mean"] > .05
        gates[a+"_voltage"] = effects[a]["rmse"]["mean"] <= 1.
    return dict(**out, effects=effects, gates=gates, passed=all(gates.values()))


def evaluate(batch, models):
    rows = [dict(key=t.key, donor=t.donor, actual=len(t.events), arms={}, events={}) for t in batch]
    elapsed = {}
    for a, model in models.items():
        start = time.perf_counter()
        predictions, = simulate([model], [t.current for t in batch])
        elapsed[a] = time.perf_counter()-start
        for trial, row, pred in zip(batch, rows, predictions, strict=True):
            row['arms'][a] = measure(trial, pred)
            row['events'][a] = pred.get('events')
    pairs = repeats(batch)
    repeat_summary = {k:interval([p.get(k) for p in pairs]) for k in ('rmse','mae','active')}
    return dict(rows=rows, repeats=pairs, agreement=repeat_summary, test=decision(rows),
                diagnostics={a:plausibility(m) for a,m in models.items()}), elapsed


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--acquire', type=Path, help='initial acquisition only, native cache directory')
    parser.add_argument('--output', type=Path, default=D)
    args = parser.parse_args()
    models = seal()
    src, target = args.output/'signals.json.gz', args.output/'result.json'
    if args.acquire:
        require(not target.exists(), 'study already evaluated')
        acquire(args.acquire, src)
    batch = validate(json.loads(gzip.decompress(src.read_bytes())))
    result, elapsed = evaluate(batch, models)
    result['input_sha256'] = sha(src)
    if args.acquire:
        with target.open('x') as f:
            f.write(encode(result))
        with (args.output/'cost.json').open('x') as f:
            f.write(encode(elapsed))
    else:
        require(result == json.loads(target.read_text()), 'numerical drift')
    print(result['test']['status'], result['test']['passed'])
