"""One read of the test split after the development lock. No parameter search."""
import argparse
import gzip
import hashlib
import json
import subprocess
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

from cohort import PILOT, ROOT, encode, require, sha
from fit import OUTPUT, check_partition, verify_lock
from inputs import collect, signal_sha, validate_manifest
from metrics import score, summarize
from models import MODELS, simulate, validate_trace

TRACES = ROOT/'public/pilot'
STEP = 'Long Square'
NOISE = 'Noise 1'
ZERO = dict(voltage=[0.] * 1000, events=[])


def eligible_test(trials):
    n = len({t.donor for t in trials if t.family == NOISE})
    return [t for t in trials if n >= 8 or t.family == STEP], n


def predict_test(trials, selected):
    records = [dict(donor=t.donor, specimen=t.specimen, sweep=t.sweep, family=t.family,
                    amplitude=t.amplitude, drive=t.current.tolist(),
                    current=t.current.reshape(1000, 10).mean(1).tolist(),
                    recorded=dict(voltage=t.voltage.tolist(), events=t.events), predictions={})
               for t in trials]
    for name in MODELS:
        start = time.perf_counter()
        predictions, = simulate([selected[name]], [t.current for t in trials])
        elapsed = time.perf_counter()-start
        print(name, f'{elapsed:.3f} wall seconds including transport, {len(trials)} traces', flush=True)
        for record, prediction in zip(records, predictions, strict=True):
            record['predictions'][name] = prediction
    noisy = [t for t in trials if t.family == NOISE]
    if noisy:
        reverse, = simulate([selected['constrained']], [t.current[::-1] for t in noisy])
        for r, p in zip([r for r in records if r['family'] == NOISE], reverse, strict=True):
            r['predictions']['reverse'] = p
    return records


def score_records(records):
    """No raw NWB or fitted parameters required for independent rescoring."""
    shifted = {}
    groups = defaultdict(list)
    for r in records:
        if r['family'] == STEP:
            groups[r['donor']].append(r)
    for batch in groups.values():
        batch.sort(key=lambda r: r['amplitude'])
        require(len(batch) >= 2, 'cyclic control requires different commands')
        for i, r in enumerate(batch):
            shifted[r['donor'], r['sweep']] = batch[i-1]
    rows = []
    for r in records:
        core = {k: r[k] for k in ('donor', 'specimen', 'sweep', 'amplitude', 'family')}
        predictions = {**r['predictions'], 'zero': ZERO}
        if r['family'] == STEP:
            other = shifted[r['donor'], r['sweep']]
            core['shiftedFrom'] = other['sweep']
            predictions['shifted'] = other['predictions']['constrained']
        rows.append(dict(**core, scores={k: score(r['recorded'], p) for k, p in predictions.items()}))
    return rows


def report(rows, available_noise):
    steps = [r for r in rows if r['family'] == STEP]
    noise = [r for r in rows if r['family'] == NOISE]
    n = len({r['donor'] for r in noise})
    require(n == (available_noise if available_noise >= 8 else 0), 'noise gate')
    return dict(primary=summarize(steps, 'shifted', True),
                secondary=summarize(noise, 'reverse', False) if n >= 8 else dict(n=available_noise, insufficient=True))


def noise_count(manifest):
    return sum('excluded' not in d and any(s['family'] == NOISE and 'rejected' not in s
                                          for s in d['sweeps']) for d in manifest)


def check_records(records, manifest):
    permit_noise = noise_count(manifest) >= 8
    expected = {(d['donor'], d['specimen'], s['sweep']): s for d in manifest
                if 'excluded' not in d for s in d['sweeps'] if 'rejected' not in s
                and (s['family'] == STEP or permit_noise)}
    require(len(records) == len(expected), 'trace count')
    for r in records:
        key = r['donor'], r['specimen'], r['sweep']
        require(key in expected, 'unknown or repeated test trace')
        meta = expected.pop(key)
        require(meta['amplitude'] == r['amplitude'] and meta['family'] == r['family'], 'trace labels')
        require(signal_sha(r['recorded']['voltage']) == meta['deltaVSHA256'] and
                signal_sha(r['recorded']['events']) == meta['eventsSHA256'], 'changed observation')
        require(signal_sha(r['drive']) == meta['currentSHA256'] and
                np.array_equal(np.asarray(r['drive']).reshape(1000, 10).mean(1), r['current']),
                'changed drive or display binning')
        expected_models = set(MODELS)
        if r['family'] == NOISE:
            expected_models.add('reverse')
        require(set(r['predictions']) == expected_models and len(r['current']) == 1000, 'missing trace')
        for p in r['predictions'].values():
            if 'failed' not in p:
                validate_trace(p)


def emit(file, data, replay):
    text = encode(data)
    if replay:
        require(text == file.read_text(), f'archive mismatch: {file.name}')
    else:
        require(not file.exists(), 'refusing to overwrite ' + str(file))
        file.write_text(text)


def archive(records, rows, replay):
    """Single copy of binned traces for both public inspection and offline analysis."""
    TRACES.mkdir(parents=True, exist_ok=True)
    index = []
    grouped = defaultdict(list)
    for trial, row in zip(records, rows, strict=True):
        grouped[row['donor']].append(dict(**trial, scores=row['scores']))
    for donor, data in grouped.items():
        file = TRACES/f'{donor}.json.gz'
        raw = json.dumps(data, separators=(',', ':'), sort_keys=True, allow_nan=False).encode()
        if replay:
            require(gzip.decompress(file.read_bytes()) == raw, f'trace mismatch: {donor}')
        else:
            require(not file.exists(), f'cannot overwrite {donor}')
            file.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
        index.append(dict(donor=donor, specimen=data[0]['specimen'], sweeps=len(data),
                          uncompressedSHA256=hashlib.sha256(raw).hexdigest()))
    emit(OUTPUT/'trace-index.json', index, replay)


def verify_archive():
    lock = verify_lock()
    development = json.loads((OUTPUT/'development.json').read_text())
    manifest = json.loads((OUTPUT/'test.json').read_text())
    validate_manifest(development+manifest, ('train', 'validation', 'test'))
    entries = json.loads((OUTPUT/'trace-index.json').read_text())
    trials, scores = [], []
    for entry in entries:
        raw = gzip.decompress((TRACES/f"{entry['donor']}.json.gz").read_bytes())
        require(hashlib.sha256(raw).hexdigest() == entry['uncompressedSHA256'], 'trace digest')
        data = json.loads(raw)
        require(len(data) == entry['sweeps'] and all(
            r['donor'] == entry['donor'] and r['specimen'] == entry['specimen'] for r in data), 'trace index')
        for trial in data:
            scores.append(trial.pop('scores'))
            trials.append(trial)
    check_records(trials, manifest)
    rows = score_records(trials)
    require([row['scores'] for row in rows] == scores, 'archived scoring mismatch')
    emit(OUTPUT/'scores.json', rows, True)
    emit(OUTPUT/'report.json', report(rows, noise_count(manifest)), True)
    print(lock['protocol'], len(entries), 'donors,', len(rows), 'traces. Recomputed all controls, scores, '
          'donor means, intervals, exact tails and decision.')


def run(cache, replay):
    lock = verify_lock()
    seal = sha(OUTPUT/'lock.json')
    test_path = OUTPUT/'test.json'
    require(test_path.exists() == replay, 'test previously opened. Use --replay for reproduction')
    if not replay:
        committed = subprocess.check_output(['git', 'show', 'HEAD:research/pilot/results/lock.json'], cwd=ROOT)
        require(hashlib.sha256(committed).hexdigest() == seal, 'first evaluation requires committed fit')
    print('Verified before acquiring test files', seal, flush=True)
    prior = json.loads(test_path.read_text()) if replay else None
    trials, manifest = collect(('test',), cache, prior)
    emit(test_path, manifest, replay)
    development = json.loads((OUTPUT/'development.json').read_text())
    validate_manifest(development+manifest, ('train', 'validation', 'test'))
    check_partition(trials, manifest, 'test')
    require(len({t.donor for t in trials if t.family == STEP}) >= 12, 'insufficient test donors')
    trials, n_noise = eligible_test(trials)
    records = predict_test(trials, lock['selected'])
    check_records(records, manifest)
    rows = score_records(records)
    archive(records, rows, replay)
    emit(OUTPUT/'scores.json', rows, replay)
    results = report(rows, n_noise)
    emit(OUTPUT/'report.json', results, replay)
    print('Primary gates:', results['primary']['gates'])
    print('Joint superiority:', results['primary']['superiority'])
    verify_archive()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path, nargs='?')
    parser.add_argument('--replay', action='store_true')
    args = parser.parse_args()
    if args.cache is None:
        require(not args.replay, '--replay requires cache directory')
        verify_archive()
    else:
        run(args.cache, args.replay)
