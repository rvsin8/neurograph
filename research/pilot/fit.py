"""Fit once using development splits. Never import test data, test ids as observations or test results."""
import argparse
import json
import time
from collections import defaultdict
from pathlib import Path

from cohort import PILOT, ROOT, encode, require, sha
from development import DEVELOPMENT, get_development, sufficient
from inputs import FROZEN, cohort, signal_sha
from metrics import average, observed, score
from models import ANCHOR, ARMS, candidates, plausibility, simulate

OUTPUT = PILOT/'results'
SOURCE = [
    *[f'research/pilot/{name}' for name in FROZEN],
    *[f'research/pilot/{name}' for name in (
        'cell.ts', 'predict.ts', 'models.py', 'metrics.py', 'inputs.py', 'development.py',
        'fit.py', 'evaluate.py', 'results/development.json')],
    'research/donors.json', 'research/full.txt',
    'src/sim/cells.ts', 'src/sim/circuit/build.ts', 'src/sim/engine.ts', 'src/sim/lif.ts',
    'src/sim/detmath.ts', 'src/sim/rng.ts', 'src/sim/interventions.ts', '.nvmrc',
    'src/sim/circuit/dendrites.ts', 'src/sim/circuit/soma.ts', 'src/sim/circuit/tree.ts',
]


def check_partition(trials, expected, split):
    """Bind each scored trial to its immutable specimen, selected sweep and arrays."""
    known = {}
    for row in expected:
        if row['split'] != split or 'excluded' in row:
            continue
        for sweep in row['sweeps']:
            if 'rejected' not in sweep:
                known[f"{row['specimen']}/{sweep['sweep']}"] = (row['donor'], sweep)
    require(len(known) == len(trials) == len({t.key for t in trials}), 'missing or duplicate trial')
    for t in trials:
        require(t.split == split and t.key in known, 'out of partition')
        donor, spec = known[t.key]
        require(donor == t.donor and t.family == spec['family'] and t.amplitude == spec['amplitude'],
                'trial metadata changed')
        require(signal_sha(t.current) == spec['currentSHA256'] and
                signal_sha(t.voltage) == spec['deltaVSHA256'] and
                signal_sha(t.events) == spec['eventsSHA256'], 'trial signal changed')


def losses(proposals, trials):
    drives = [t.current for t in trials]
    for simulations in simulate(proposals, drives):
        groups, errors = defaultdict(list), {}
        for trial, pred in zip(trials, simulations, strict=True):
            result = score(observed(trial), pred)
            groups[trial.donor].append(result['loss'])
            if 'failure' in result:
                errors[trial.key] = result['failure']
        per_donor = {str(k): average(v) for k, v in sorted(groups.items())}
        yield dict(loss=average(list(per_donor.values())), donors=per_donor, failures=errors)


def rank(rows, field):
    return sorted(rows, key=lambda r: (r[field]['loss'], r['id']))


def fit_arm(arm, train, validation):
    rows = []
    for stage in ('global', 'local'):
        center = None if stage == 'global' else rank(rows, 'train')[0]['params']
        proposals = candidates(arm, center)
        for model, summary in zip(proposals, losses(proposals, train), strict=True):
            rows.append(dict(id=len(rows), params=model, train=summary))
    short = rank(rows, 'train')[:8]
    for row, summary in zip(short, losses([r['params'] for r in short], validation), strict=True):
        row['validation'] = summary
    require(any(not (r['train']['failures'] or r['validation']['failures']) for r in short),
            f'{arm}: no complete shortlist survivor')
    best = rank(short, 'validation')[0]
    return dict(selected=best['id'], proposals=rows, diagnostics=plausibility(best['params']))


def verify_choices(fit):
    """Rebuild the candidate grid and selection solely from the saved training ledger."""
    require(set(fit['arms']) == set(ARMS) and fit['nominal'] == ANCHOR, 'wrong arms')
    for arm in ARMS:
        part = fit['arms'][arm]
        rows = part['proposals']
        require([r['id'] for r in rows] == list(range(128)), 'proposal count')
        expected = candidates(arm) + candidates(arm, rank(rows[:96], 'train')[0]['params'])
        require(expected == [r['params'] for r in rows], 'proposal drift')
        short = rank(rows, 'train')[:8]
        require({r['id'] for r in rows if 'validation' in r} == {r['id'] for r in short},
                'wrong shortlist')
        for row in rows:
            for split in DEVELOPMENT:
                if split in row:
                    s = row[split]
                    require(list(s['donors']) == fit['donors'][split], 'wrong scoring donors')
                    require(s['loss'] == average(list(s['donors'].values())), 'donor weighting')
        require(any(not (r['train']['failures'] or r['validation']['failures']) for r in short),
                'missing complete shortlist candidate')
        best = rank(short, 'validation')[0]
        require(part['selected'] == best['id'] and part['diagnostics'] == plausibility(best['params']),
                'incorrect selection')


def verify_lock(path=OUTPUT/'lock.json'):
    lock = json.loads(path.read_text())
    require(lock['protocol'] == 'NG-Allen-1', 'unexpected protocol')
    require(set(lock['sha256']) == {*SOURCE, 'research/pilot/results/fit.json'}, 'incomplete seal')
    for name, checksum in lock['sha256'].items():
        require(sha(ROOT/name) == checksum, f'lock drift: {name}')
    fit = json.loads((OUTPUT/'fit.json').read_text())
    verify_choices(fit)
    selected = {'nominal': fit['nominal']}
    for name, part in fit['arms'].items():
        selected[name] = part['proposals'][part['selected']]['params']
    require(lock['selected'] == selected, 'selection tampered')
    return lock


def run(cache, replay):
    first = not (OUTPUT/'fit.json').exists()
    require(first != replay, 'first fit only. Use --replay explicitly for independent reproduction')
    if replay:
        verify_lock()
    expected = json.loads((OUTPUT/'development.json').read_text())
    grouped, _ = get_development(cache, expected, first_run=first)
    sufficient(grouped)
    donors = {}
    for split in DEVELOPMENT:
        check_partition(grouped[split], expected, split)
        donors[split] = sorted({str(t.donor) for t in grouped[split]})
    require(not set(donors['train']).intersection(donors['validation']), 'donor overlap')
    fit = dict(donors=donors, nominal=ANCHOR, arms={})
    selected = dict(nominal=ANCHOR)
    for arm in ARMS:
        start = time.perf_counter()
        part = fit_arm(arm, grouped['train'], grouped['validation'])
        elapsed = time.perf_counter()-start
        fit['arms'][arm] = part
        selected[arm] = part['proposals'][part['selected']]['params']
        print(arm, f'{elapsed:.3f} wall seconds including transport and scoring,',
              128*len(grouped['train'])+8*len(grouped['validation']), 'attempted traces, choice',
              part['selected'], 'selected train/validation failures',
              [len(part['proposals'][part['selected']][k]['failures']) for k in DEVELOPMENT],
              flush=True)
    verify_choices(fit)
    if first:
        require(all(not (cache/f"{r['file']}.nwb").exists() for r in cohort() if r['split'] == 'test'),
                'test files present before model lock')
        (OUTPUT/'fit.json').write_text(encode(fit))
        lock = dict(protocol='NG-Allen-1', selected=selected,
                    sha256={p: sha(ROOT/p) for p in [*SOURCE, 'research/pilot/results/fit.json']})
        (OUTPUT/'lock.json').write_text(encode(lock))
        verify_lock()
    else:
        require(encode(fit) == (OUTPUT/'fit.json').read_text(), 'fit reproduction drift')
    print('Fit and source lock verified', sha(OUTPUT/'lock.json'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--replay', action='store_true')
    arguments = parser.parse_args()
    run(arguments.cache, arguments.replay)
