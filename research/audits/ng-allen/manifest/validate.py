"""Regenerate in memory and verify the NG-Allen-1 audit inventory."""
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[4]
HERE = Path(__file__).parent
MODELS = ['constrained', 'lif', 'nominal', 'wide']
EXPECTED = 'ca8f31e78f0c47c0106dc453f2c2f251528f55b4a23a79311999ef574859405b'


def require(ok, detail):
    if not ok:
        raise ValueError(str(detail))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def index(rows, key):
    result = {}
    for row in rows:
        k = row[key]
        require(k not in result, ('duplicate', key, k))
        result[k] = row
    return result


def check_trace(trace, rate=None):
    v, times = trace['voltage'], trace['events']
    require(len(v) == 1000 and all(map(math.isfinite, v)), 'voltage bins')
    for i, t in enumerate(times):
        if rate:
            require(0 <= t < 1000, 'recorded endpoint')
            grid = t * rate / 1000
        else:
            require(0 < t <= 1000, 'model endpoint')
            grid = t * 10
        require(abs(grid-round(grid)) < 1e-8, 'event grid')
        if i:
            require(t > times[i-1] and (not rate or t-times[i-1] >= 2-1e-10),
                    'event order or dead time')


def build(root=ROOT):
    hashes = {}

    def read(name):
        data = (root/'research/pilot'/name).read_bytes()
        hashes[name] = sha(data)
        return json.loads(data)

    selected = read('cohort.json')['selected']
    require(hashes['cohort.json'] == 'f3c147649a88510fe0c680a1c6975df4c4c931dffa958861d505923d6eb30728', 'split hash')
    for key in ('donor', 'specimen', 'file'):
        index(selected, key)
    cohort = {r['donor']: r for r in selected if r['split'] == 'test'}
    tests = index(read('results/test.json'), 'donor')
    archives = index(read('results/trace-index.json'), 'donor')
    require(len(tests) == 16 and cohort.keys() == tests.keys() == archives.keys(), 'donors')
    require(read('results/lock.json')['protocol'] == 'NG-Allen-1', 'lock')
    donors, commands = [], []
    for donor, d in sorted(tests.items()):
        a = archives[donor]
        require(all(d[k] == v for k, v in cohort[donor].items()) and
                a['specimen'] == d['specimen'] and 'excluded' not in d, donor)
        path = f'public/pilot/{donor}.json.gz'
        raw = gzip.decompress((root/path).read_bytes())
        traces = json.loads(raw)
        meta = index(d['sweeps'], 'sweep')
        require(index(traces, 'sweep').keys() == meta.keys() and
                len(traces) == a['sweeps'], 'sweep inventory')
        targets = index(d['sweeps'], 'target')
        require(-70 in targets and any(t in targets for t in (70, 150, 230)), 'polarity')
        donors.append(dict(**cohort[donor], archive=path, rawSHA256=sha(raw),
                           nwbSHA256=d['sha256'], unlisted=[
                               t for t in (-70, 70, 150, 230, None) if t not in targets]))
        for i, r in enumerate(traces):
            s = meta[r['sweep']]
            noise = s['family'] == 'Noise 1'
            require(s['family'] in ('Long Square', 'Noise 1') and 'rejected' not in s
                    and noise == (s['target'] is None) and noise == (s['amplitude'] is None)
                    and all(r[k] == d[k] for k in ('donor', 'specimen'))
                    and all(r[k] == s[k] for k in ('family', 'amplitude')), 'identity')
            rate = s['rate_Hz']
            require(rate > 0 and rate % 10000 == 0 and s['onsetIndex'] >= rate/10
                    and math.isfinite(s['origin_s']), 'timing')
            obs = r['recorded']
            check_trace(obs, rate)
            require(len(r['drive']) == 10000 and all(map(math.isfinite, r['drive'])), 'drive')
            for values, key in [(r['drive'], 'current'), (obs['voltage'], 'deltaV'),
                                (obs['events'], 'events')]:
                require(sha(struct.pack(f'<{len(values)}d', *values)) == s[key+'SHA256'], key)
            preds = r['predictions']
            require(set(preds) == set(MODELS + (['reverse'] if noise else [])), 'model pairs')
            for p in preds.values():
                require('failed' not in p, 'unexpected failure in frozen archive')
                check_trace(p)
            commands.append(dict(donor=donor, specimen=d['specimen'], row=i,
                                 **{k: s[k] for k in ('sweep', 'family', 'amplitude',
                                                      'origin_s', 'rate_Hz', 'onsetIndex')},
                                 events=True, primary=not noise, secondary=noise,
                                 primaryExclusion='Noise 1' if noise else None))
        require(sha(raw) == a['uncompressedSHA256'], path)
    commands.sort(key=lambda r: (r['donor'], r['specimen'], r['sweep']))
    require(len(commands) == 76 and sum(r['primary'] for r in commands) == 63, 'population')
    result = dict(study='d52bbd6c8e484759bcc252dcd8b784422a77d04d', inputs=hashes,
                  models=MODELS, windows_ms=dict(recorded='[0,1000)', predicted='(0,1000]'),
                  donors=donors, commands=commands)
    return (json.dumps(result, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()


if __name__ == '__main__':
    data = build()
    require(data == (HERE/'manifest.json').read_bytes() and sha(data) == EXPECTED, 'manifest mismatch')
    print(sha(data), '16 donors, 76 commands, 63 primary, 13 secondary, 304 model pairs')
