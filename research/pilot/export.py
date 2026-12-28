"""Export the evidence consumed by the Model panel and a flat table for independent reviewers."""
import argparse
import csv
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from cohort import PILOT, encode, require, sha
from evaluate import verify_archive
from fit import OUTPUT
from models import COMPARATORS, MODELS

PROTOCOL_REVISION = 'ac4b2edb1cdf7a9dd472144ad7dd0ce15b439a2c'
LOCK_REVISION = 'ce4cab3766bb4fae3c9822c70c26ac247996401b'


def read(name):
    return json.loads((OUTPUT/f'{name}.json').read_text())


def summary():
    report = read('report')
    meta = {r['donor']: r for r in read('test')}
    minimum = {r['n']: r['required'] for r in json.loads((PILOT/'power.json').read_text())}
    archive = []
    for r in read('trace-index'):
        item = meta[r['donor']]
        archive.append({**r, 'file': item['file'], 'sourceSHA256': item['sha256'],
                        'onsets': {str(s['sweep']): s['onsetIndex']/s['rate_Hz']
                                   for s in item['sweeps'] if 'rejected' not in s}})
    trials = [trial for item in archive for trial in json.loads(gzip.decompress(
        (PILOT.parents[1]/'public/pilot'/f"{item['donor']}.json.gz").read_bytes()))]
    primary = report['primary']
    result = dict(protocol='NG-Allen-1', registration=PROTOCOL_REVISION, revision=LOCK_REVISION,
                  lock=sha(OUTPUT/'lock.json'), analysis=sha(OUTPUT/'report.json'),
                  archive=archive, minimum=minimum[primary['n']], passed=primary['superiority'],
                  models=read('lock')['selected'], noiseDonors=report['secondary']['n'])
    for split, family in report.items():
        if family.get('insufficient'):
            continue
        matched = [r for r in trials if r['family'] == ('Long Square' if split == 'primary' else 'Noise 1')]
        require(len(matched) == family['commands'], 'wrong display denominator')
        spikes = {name: sum(len(t['predictions'][name].get('events', [])) for t in matched)
                  for name in MODELS}
        spikes['recorded'] = sum(len(t['recorded']['events']) for t in matched)
        result[split] = dict(n=family['n'], commands=family['commands'], spikes=spikes,
                             loss={k: family['summaries'][k]['loss'] for k in MODELS},
                             effects={k: {key: family['effects'][k][key] for key in ('mean', 'ci', 'wins')}
                                      for k in COMPARATORS})
    require(len(archive) == primary['n'], 'cohort size')
    return result


def tables(directory):
    rows = read('scores')
    ids = {d['donor']: d for d in read('test')}
    with (directory/'sweeps.csv').open('w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['donor', 'specimen', 'NWB', 'sweep', 'family', 'step_pA', 'arm',
                         'loss_mVeq', 'rmse_mV', 'abs_rate_error_Hz', 'rate_bias_Hz', 'spike_F1',
                         'silent_both', 'F1_recorded_active', 'failure', 'shifted_from'])
        for r in rows:
            for arm, values in sorted(r['scores'].items()):
                writer.writerow([r['donor'], r['specimen'], ids[r['donor']]['file'], r['sweep'],
                                 r['family'], r['amplitude'], arm,
                                 *[values.get(k) for k in ('loss', 'rmse', 'rateMAE', 'bias', 'f1',
                                                           'silentBoth', 'f1Active', 'failure')],
                                 r.get('shiftedFrom') if arm == 'shifted' else None])
    with (directory/'donors.csv').open('w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['endpoint', 'donor', 'commands', 'arm', 'loss_mVeq', 'rmse_mV',
                         'abs_rate_error_Hz', 'rate_bias_Hz', 'spike_F1', 'silent_both_fraction',
                         'F1_recorded_active', 'success_n', 'recorded_active_n', 'failure_n'])
        for family, report in read('report').items():
            for r in report.get('donors', []):
                for arm, values in sorted(r['arms'].items()):
                    writer.writerow([family, r['donor'], r['n'], arm, *[values[k] for k in (
                        'loss', 'rmse', 'rateMAE', 'bias', 'f1', 'silentBoth', 'f1Active',
                        'successfulCommands', 'activeCommands', 'failures')]])


def write(directory):
    tables(directory)
    (directory/'inspector.json').write_text(encode(summary()))


def check_exports():
    """Catch stale display summaries and table drift without overwriting the evidence."""
    with TemporaryDirectory() as temporary:
        directory = Path(temporary)
        write(directory)
        for name in ('sweeps.csv', 'donors.csv', 'inspector.json'):
            require((directory/name).read_bytes() == (OUTPUT/name).read_bytes(),
                    f'generated export differs from archive: {name}')
    print('Inspector summary and both CSVs match the archived scores and traces byte for byte.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='Compare in a temporary directory')
    args = parser.parse_args()
    verify_archive()
    if args.check:
        check_exports()
    else:
        write(OUTPUT)
