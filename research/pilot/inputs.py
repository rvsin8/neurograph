"""Allen current clamp input boundary. Do not pass voltage to the simulator."""
import hashlib
import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import h5py
import numpy as np

from cohort import PILOT, require, sha, validate

FROZEN = {
    'PROTOCOL.md': 'cf27786b245dbda56af3913c3cdff8c972dfa64ceb1d414f8d79f1559ff0fea8',
    'cohort.json': 'f3c147649a88510fe0c680a1c6975df4c4c931dffa958861d505923d6eb30728',
    'cohort.py': 'cda140a6f2e8bc48ee5969b15babbd60c772f36aca2dfa665fcd1fcf35f5f6cc',
    'power.json': '1558bb11ed9d546b840413402697185704b8d885084780304ec118df418f3994',
}
URL = 'https://api.brain-map.org/api/v2/well_known_file_download/{}'
CAP = 175_000_000
BANDS = [(-130, -10, -70), (10, 109, 70), (110, 189, 150), (190, 280, 230)]


def cohort():
    for name, expected in FROZEN.items():
        require(sha(PILOT / name) == expected, f'protocol drift: {name}')
    return validate(json.loads((PILOT / 'cohort.json').read_text()))


def download(item, cache):
    dest = cache / f"{item['file']}.nwb"
    if not dest.exists():
        cache.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix('.part')
        try:
            subprocess.run(['curl', '-fsSL', '--max-filesize', str(CAP), '--max-time', '180',
                            '--retry', '2', '--retry-max-time', '360', '--output', str(tmp),
                            URL.format(item['file'])], check=True)
            require(tmp.stat().st_size <= CAP, 'over cap')
            tmp.replace(dest)
        finally:
            tmp.unlink(missing_ok=True)
    require(dest.stat().st_size <= CAP, 'cached file over cap')
    return dest


def decode(value):
    return value.decode() if isinstance(value, bytes) else str(value)


def file_check(f, row):
    require(int(f['general/aibs_specimen_id'][()]) == row['specimen'], 'specimen id mismatch')
    require(decode(f['general/aibs_cre_line'][()]) == 'Sst-IRES-Cre', 'Cre line mismatch')
    require(decode(f['general/subject/species'][()]) == 'Mus musculus', 'species mismatch')
    fields = iter(map(decode, f['general/generated_by'][()]))
    meta = dict(zip(fields, fields, strict=True))
    require(meta['pipeline'] == 'IVSCC', 'unknown pipeline')
    version = tuple(map(int, meta['version'].split('.')))
    require(version == (1, 0) or version >= (1, 1), 'unsupported IVSCC')
    return version


def select(commands, test):
    """Choose commands using only metadata and sweep number, before response QC."""
    steps, noise = [], []
    for name, command in commands.items():
        kind = decode(command['aibs_stimulus_name'][()])
        index = int(name.removeprefix('Sweep_'))
        if kind == 'Long Square':
            steps.append((index, round(float(command['aibs_stimulus_amplitude_pa'][()]))))
        if test and kind == 'Noise 1':
            noise.append(index)
    chosen = []
    for low, high, target in BANDS:
        near = [(abs(amp - target), i, amp) for i, amp in steps if low <= amp <= high]
        if near:
            _, i, amp = min(near)
            chosen.append(dict(sweep=i, family='Long Square', amplitude=amp, target=target))
    if noise:
        chosen.append(dict(sweep=min(noise), family='Noise 1', amplitude=None, target=None))
    return chosen


def values(group, unit, version):
    data = group['data']
    require(decode(data.attrs['unit']) == unit, 'incorrect SI unit')
    factor = 1.0 if version == (1, 0) else float(data.attrs['conversion'])
    require(np.isfinite(factor) and factor > 0, 'invalid conversion')
    samples = data[:].astype(np.float64) * factor * {'Amps': 1e12, 'Volts': 1e3}[unit]
    require(samples.ndim == 1 and np.isfinite(samples).all(), 'invalid samples')
    return samples


def detect(voltage, start, rate):
    v = voltage[start-1:start+rate]
    candidates = np.flatnonzero((v[:-1] < -20) & (v[1:] >= -20))
    spikes = []
    for t in candidates:
        if not spikes or t-spikes[-1] >= rate // 500:
            spikes.append(int(t))
    return [1000*t/rate for t in spikes]


def onset(current, rate, amplitude):
    if amplitude is None:
        active = np.flatnonzero(abs(current[rate//2:]) > .1)
        require(len(active), 'noise stimulus absent')
        start = rate//2 + int(active[0])
        require(np.std(current[start:start+rate]) > 1, 'noise variance')
    else:
        near = abs(current - amplitude) <= .1
        spans = np.flatnonzero(np.diff(np.r_[False, near, False])).reshape(-1, 2)
        require(len(spans), 'square stimulus absent')
        start, end = max(spans, key=lambda p: p[1]-p[0])
        require(abs(end-start-rate) <= rate//1000, 'square duration')
    require(start >= rate//10 and start+rate <= len(current), 'window bounds')
    require(max(abs(current[start-rate//10:start])) <= .1, 'holding current')
    require(np.max(abs(current[start:start+rate])) <= 2000, 'current bounds')
    return int(start)


def signal_sha(array):
    return hashlib.sha256(np.asarray(array, dtype='<f8').tobytes()).hexdigest()


@dataclass(frozen=True)
class Trial:
    split: str
    donor: int
    specimen: int
    family: str
    sweep: int
    amplitude: int | None
    current: np.ndarray
    voltage: np.ndarray
    events: list

    @property
    def key(self):
        return f'{self.specimen}/{self.sweep}'


def extract(f, row, pick, version):
    name = f"Sweep_{pick['sweep']}"
    a = f[f'stimulus/presentation/{name}']
    v = f[f'acquisition/timeseries/{name}']
    require(all(decode(g['aibs_stimulus_name'][()]) == pick['family'] for g in (a, v)), 'protocol')
    t = float(a['starting_time'][()])
    require(np.isfinite(t) and t == v['starting_time'][()], 'time mismatch')
    r = float(a['starting_time'].attrs['rate'])
    require(r == v['starting_time'].attrs['rate'] and r > 0 and r % 10000 == 0, 'rate mismatch')
    rate = int(r)
    current = values(a, 'Amps', version)
    voltage = values(v, 'Volts', version)
    require(current.shape == voltage.shape, 'length mismatch')
    start = onset(current, rate, pick['amplitude'])
    pre = voltage[start-rate//10:start]
    baseline, sd = float(np.median(pre)), float(np.std(pre))
    require(-100 <= baseline <= -35 and sd <= 5, 'baseline QC')
    window = voltage[start:start+rate]
    require(window.min() >= -150 and window.max() <= 100, 'voltage bounds')
    drive = current[start:start+rate].reshape(10000, -1).mean(axis=1)
    trace = (window - baseline).reshape(1000, -1).mean(axis=1)
    events = detect(voltage, start, rate)
    record = dict(**pick, rate_Hz=rate, origin_s=t, onsetIndex=start, baseline_mV=baseline,
                  baselineSD_mV=sd, eventsSHA256=signal_sha(events),
                  currentSHA256=signal_sha(drive), deltaVSHA256=signal_sha(trace))
    return Trial(row['split'], row['donor'], row['specimen'], pick['family'], pick['sweep'],
                 pick['amplitude'], drive, trace, events), record


def process(path, item):
    trials = []
    record = dict(**item, sha256=sha(path), bytes=path.stat().st_size, sweeps=[])
    try:
        with h5py.File(path) as f:
            version = file_check(f, item)
            record['IVSCC'] = '.'.join(map(str, version))
            choices = select(f['stimulus/presentation'], item['split'] == 'test')
            for pick in choices:
                try:
                    trial, entry = extract(f, item, pick, version)
                    trials.append(trial)
                except (ValueError, KeyError) as error:
                    entry = dict(**pick, rejected=str(error))
                record['sweeps'].append(entry)
        amps = [t.amplitude for t in trials if t.family == 'Long Square']
        require(amps and min(amps) < 0 < max(amps), 'missing negative or positive command')
    except (ValueError, KeyError, OSError) as error:
        record['excluded'] = str(error)
        trials = []
    return trials, record


def validate_manifest(records, splits):
    expected = [r for r in cohort() if r['split'] in splits]
    require(len(records) == len(expected), 'manifest incomplete')
    hashes, keys, signals = set(), set(), set()
    for actual, row in zip(records, expected, strict=True):
        require(all(actual[k] == v for k, v in row.items()), 'wrong split / donor / specimen / file')
        if 'sha256' not in actual:
            require('excluded' in actual and not actual['sweeps'], 'missing file hash')
            continue
        require(actual['sha256'] not in hashes, 'repeated NWB bytes')
        hashes.add(actual['sha256'])
        for s in actual['sweeps']:
            key = (actual['specimen'], s['sweep'])
            require(key not in keys, 'duplicate sweep')
            keys.add(key)
            require(s['family'] == 'Long Square' or
                    (s['family'] == 'Noise 1' and actual['split'] == 'test'), 'stimulus leakage')
            if 'rejected' not in s:
                require(s['deltaVSHA256'] not in signals, 'duplicate response bytes')
                signals.add(s['deltaVSHA256'])


def collect(splits, cache: Path, expected=None):
    allowed = [r for r in cohort() if r['split'] in splits]
    if expected is not None:
        validate_manifest(expected, splits)
    records, trials = [], []
    for i, item in enumerate(allowed):
        prior = expected[i] if expected is not None else None
        if prior and 'sha256' not in prior:  # persistent acquisition exclusion
            records.append(prior)
            continue
        try:
            path = download(item, cache)
        except subprocess.CalledProcessError as error:
            if prior:
                raise
            records.append(dict(**item, excluded=f'curl exit {error.returncode}', sweeps=[]))
            print(item['split'], item['file'], 'unavailable', error.returncode, flush=True)
            continue
        if prior:
            require(sha(path) == prior['sha256'], f"changed bytes: {item['file']}")
        rows, entry = process(path, item)
        if prior:
            require(prior == entry, f"changed extraction: {item['file']}")
        trials.extend(rows)
        records.append(entry)
        print(item['split'], item['file'], entry.get('excluded', f'{len(rows)} commands'), flush=True)
    validate_manifest(records, splits)
    return trials, records
