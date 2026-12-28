"""Read development files only. The evaluation path is separate."""
import argparse
import json
from pathlib import Path

from cohort import PILOT, encode, require
from inputs import cohort, collect

DEVELOPMENT = ('train', 'validation')


def get_development(cache, expected=None, first_run=False):
    if first_run:
        require(all(not (cache/f"{x['file']}.nwb").exists() for x in cohort() if x['split'] == 'test'),
                'test files present before model lock')
    trials, manifest = collect(DEVELOPMENT, cache, expected)
    return {key: [t for t in trials if t.split == key] for key in DEVELOPMENT}, manifest


def sufficient(grouped):
    require(len({t.donor for t in grouped['train']}) >= 6, 'insufficient training donors')
    require(len({t.donor for t in grouped['validation']}) >= 3, 'insufficient validation donors')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    args = parser.parse_args()
    path = PILOT/'results/development.json'
    expected = json.loads(path.read_text()) if path.exists() else None
    grouped, records = get_development(args.cache, expected, first_run=expected is None)
    if not path.exists():
        path.write_text(encode(records))
    sufficient(grouped)
