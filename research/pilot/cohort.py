"""Project a catalog onto identifiers only. No NWB downloads or response features."""
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PILOT = ROOT / 'research/pilot'
CATALOG = 'https://api.brain-map.org/api/v2/data/query.json?q=model::ApiCellTypesSpecimenDetail,rma::options%5Bnum_rows$eq%27all%27%5D'
SPECIMEN = 'https://api.brain-map.org/api/v2/data/Specimen/{}.json?include=ephys_result(well_known_files)'
EXCLUDED = {312883165, *[r['donor'] for r in json.loads((ROOT/'research/donors.json').read_text())]}
SPLITS = ['train'] * 8 + ['validation'] * 4 + ['test'] * 16


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(path):
    with Path(path).open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def encode(data):
    return json.dumps(data, indent=2, allow_nan=False, sort_keys=True) + '\n'


def rank(donor):
    return hashlib.sha256(f'ng-allen-v1/{donor}'.encode()).hexdigest()


def query(url):
    return json.loads(subprocess.check_output(
        ['curl', '-fsSL', '--retry', '2', '--max-time', '40', url]))


def eligible(catalog):
    candidates = {}
    for r in catalog['msg']:
        donor, specimen = int(r['donor__id']), int(r['specimen__id'])
        if (donor not in EXCLUDED and r['donor__species'] == 'Mus musculus'
                and r['line_name'] == 'Sst-IRES-Cre' and r['cell_reporter_status'] == 'positive'):
            candidates.setdefault(donor, []).append(specimen)
    return [dict(donor=d, specimens=sorted(candidates[d])) for d in sorted(candidates, key=rank)]


def make(catalog):
    pool = eligible(catalog)
    selected = []
    for slot, split in enumerate(SPLITS):
        item = pool[slot]
        sid = item['specimens'][0]
        meta, = query(SPECIMEN.format(sid))['msg']
        require((meta['donor_id'], meta['id']) == (item['donor'], sid), 'donor / specimen')
        file, = [r['id'] for r in meta['ephys_result']['well_known_files']
                 if r['path'].endswith('_ephys.nwb')]
        selected.append(dict(donor=item['donor'], specimen=sid, file=file, split=split))
        print(f'{slot+1} {split} {sid} {file}', file=sys.stderr, flush=True)
    return dict(excluded=sorted(EXCLUDED), pool=pool, selected=selected, source=CATALOG,
                catalogRows=len(catalog['msg']))


def validate(data):
    pool, rows = data['pool'], data['selected']
    require(set(data['excluded']) == EXCLUDED, 'RC1 exclusions')
    donors = [item['donor'] for item in pool]
    cells = [s for item in pool for s in item['specimens']]
    require(len(pool) == 54 and len(cells) == 103, 'catalog changed')
    require(not EXCLUDED.intersection(donors), 'RC1 donor leakage')
    require(donors == sorted(set(donors), key=rank), 'donor rank or overlap')
    require(len(cells) == len(set(cells)), 'specimen overlap')
    require(len(set(r['file'] for r in rows)) == len(SPLITS), 'NWB file overlap')
    for i, (row, split) in enumerate(zip(rows, SPLITS, strict=True)):
        require(row['split'] == split and row['donor'] == donors[i], 'donor split')
        require(row['specimen'] == min(pool[i]['specimens']), 'cell mismatch')
        require(isinstance(row['file'], int) and row['file'] > 0, 'NWB identifier')
    return rows


def power(n):
    def tail(k, p):
        return sum(math.comb(n,j) * p**j * (1-p)**(n-j) for j in range(k, n+1))
    k = next(k for k in range(1, n+1) if tail(k, .5) <= .05)
    return dict(n=n, required=k, null=tail(k,.5), if70=tail(k,.7), if80=tail(k,.8),
                if90=tail(k,.9), joint90Lower=max(0.,1-3*(1-tail(k,.9))))


if __name__ == '__main__':
    if sys.argv[1:] == ['power']:
        print(encode([power(n) for n in range(12,17)]), end='')
    else:
        data = make(json.loads(Path(sys.argv[1]).read_text()) if len(sys.argv) > 1 else query(CATALOG))
        validate(data)
        print(encode(data), end='')
