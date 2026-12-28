"""Describe the RC1 failure without changing its cohort, window, detector or fit."""
import json
import sys
from pathlib import Path

import h5py
import numpy as np

from cohort import ROOT, encode, require, sha

sys.path.insert(0, str(ROOT / 'research'))
from analyze import sweep  # noqa: E402  (exact frozen RC1 detector)


def audit(folder):
    meta = json.loads((ROOT / 'research/donors.json').read_text())
    original = json.loads((ROOT / 'research/results/transfer.json').read_text())
    output = []
    for item in meta:
        if not item['sha256']:
            continue
        sid = str(item['specimen'])
        old = original['retained'][sid]
        path = folder / f"{item['file']}.nwb"
        require(sha(path) == item['sha256'], 'RC1 hash')
        ladder = []
        with h5py.File(path) as f:
            for name, g in f['stimulus/presentation'].items():
                if g['aibs_stimulus_name'][()] != b'Long Square':
                    continue
                number = int(name.split('_')[1])
                try:
                    amp, count = sweep(f, number)
                except ValueError:
                    continue
                ladder.append((amp, number, count))
        for amp, number, count in zip(old['pA'], old['sweeps'], old['recorded'], strict=True):
            require((amp, number, count) in ladder, 'old counts changed')
        delta = old['mae']['fitted'] - old['mae']['nominal']
        output.append({
            'specimen': int(sid), 'donor': item['donor'],
            'commandsInOriginal': len(old['recorded']), 'highestInOriginal_pA': max(old['pA']),
            'spikesInOriginal': sum(old['recorded']),
            'allValidLongSquare_pA_sweep_count': sorted(ladder),
            'lowestObservedSpiking_pA': min((x for x, _, n in ladder if n), default=None),
            'fittedMinusNominal_Hz': delta,
        })
    effects = [r['fittedMinusNominal_Hz'] for r in output]
    require(np.isclose(np.mean(effects), original['differences']['nominal'][0]), 'mean changed')
    for j, row in enumerate(output):
        row['meanIfOmitted_Hz'] = float(np.delete(effects, j).mean())
    return output


if __name__ == '__main__':
    print(encode(audit(Path(sys.argv[1]))), end='')
