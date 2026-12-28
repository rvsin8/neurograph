"""Check every frozen prediction from its archived 0.1 ms drive, without fitting or opening NWBs."""
import gzip
import json

from cohort import require
from evaluate import TRACES
from fit import OUTPUT, verify_lock
from models import MODELS, simulate


def replay():
    lock = verify_lock()
    entries = json.loads((OUTPUT/'trace-index.json').read_text())
    records = [r for item in entries for r in json.loads(
        gzip.decompress((TRACES/f"{item['donor']}.json.gz").read_bytes()))]
    runs = simulate([lock['selected'][k] for k in MODELS], [r['drive'] for r in records])
    for arm, pred in zip(MODELS, runs, strict=True):
        for row, check in zip(records, pred, strict=True):
            require(check == row['predictions'][arm], f"{arm} drift for {row['donor']} / {row['sweep']}")
    noise = [r for r in records if 'reverse' in r['predictions']]
    if noise:
        reverse, = simulate([lock['selected']['constrained']], [row['drive'][::-1] for row in noise])
        for row, check in zip(noise, reverse, strict=True):
            require(check == row['predictions']['reverse'], 'reverse control drift')
    print(f'{len(MODELS)*len(records)} locked model and {len(noise)} reversed-drive predictions match '
          'every archived voltage bin and event. No fitting or NWB access.')


if __name__ == '__main__':
    replay()
