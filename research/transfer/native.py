"""Second native reader. No study imports, no model calls and no waveform selection by voltage."""
import gzip
import hashlib
import json
from pathlib import Path
import sys

import h5py
import numpy as np


def check(ok, text):
    if not ok:
        raise ValueError(text)


def audit(data, cache):
    receipts = []
    for row in data['manifest']:
        if 'sha256' not in row:
            continue
        path = cache/(str(row['file'])+'.nwb')
        with path.open('rb') as file:
            check(hashlib.file_digest(file, 'sha256').hexdigest() == row['sha256'], 'source digest')
        with h5py.File(path) as f:
            check(int(f['general/aibs_specimen_id'][()]) == row['specimen'], 'identity')
            meta = f['general/generated_by'].asstr()[:]
            info = dict(zip(meta[::2],meta[1::2],strict=True))
            check(info['version'] == row['IVSCC'] and info['pipeline'] == 'IVSCC', 'conversion')
            group = f['stimulus/presentation']
            ids = sorted(int(k.split('_')[1]) for k,g in group.items()
                         if g['aibs_stimulus_name'].asstr()[()] == 'Noise 2')[:2]
            for n, s in zip(ids, row['sweeps'], strict=True):
                check(n == s['sweep'], 'sweep selection')
                if 'rejected' in s:
                    continue
                arrays = []
                rate = s['rate_Hz']
                for folder, si, scale in [('stimulus/presentation','Amps',1e12),
                                          ('acquisition/timeseries','Volts',1e3)]:
                    g = f[f'{folder}/Sweep_{n}']
                    raw, clock = g['data'], g['starting_time']
                    check(clock[()] == s['origin_s'] and clock.attrs['rate'] == rate, 'clock')
                    check(g['aibs_stimulus_name'].asstr()[()] == 'Noise 2', 'protocol')
                    check(raw.attrs['unit'] in (si,si.encode()), 'SI')
                    factor = 1 if info['version'] == '1.0' else raw.attrs['conversion']
                    arrays.append(raw[:].astype(float)*factor*scale)
                current, v = arrays
                # Start after the last long rest before the final nonzero sample.
                idx = np.where(np.abs(current) > .1)[0]
                start = int(idx[1+np.where((idx[1:]-idx[:-1]) > rate/4)[0][-1]])
                check(start == s['onsetIndex'], 'third onset')
                baseline = np.median(v[start-rate//10:start])
                check(baseline == s['baseline_mV'], 'rest')
                window = v[start:start+rate]
                events = []
                for j in np.where((v[start-1:start+rate-1] < -20) & (window >= -20))[0]:
                    if not events or int(j)-events[-1] >= rate//500:
                        events.append(int(j))
                for key, arr in [('events',[1000*t/rate for t in events]),
                                 ('deltaV',(window-baseline).reshape(1000,-1).mean(axis=1)),
                                 ('current',current[start:start+rate].reshape(10000,-1).mean(axis=1))]:
                    digest = hashlib.sha256(np.asarray(arr,dtype='<f8').tobytes()).hexdigest()
                    check(digest == s[key+'SHA256'], key)
                receipts.append([row['file'],n,start,len(events)])
    check(len(receipts) == len(data['signals']), 'incomplete check')
    return receipts


if __name__ == '__main__':
    src, cache = map(Path, sys.argv[1:])
    print(json.dumps(audit(json.loads(gzip.decompress(src.read_bytes())), cache), indent=2))
