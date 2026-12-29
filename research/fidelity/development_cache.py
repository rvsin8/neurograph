"""Portable signal cache for the original development donors only."""
import argparse
import json
import gzip
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "pilot"))
from cohort import PILOT, require, sha
from inputs import Trial, collect
from fit import check_partition

MANIFEST = PILOT / "results/development.json"
SPLITS = ("train", "validation")


def manifest():
    require(sha(MANIFEST) == "d9c0a8ec587945b050821e7ede80e53225a7e941af4eb470520da9622f67a497",
            "development manifest drift")
    return json.loads(MANIFEST.read_text())


def pack(trials):
    return [dict(vars(t), current=t.current.tolist(), voltage=t.voltage.tolist()) for t in trials]


def write(path, data):
    raw = json.dumps(data, allow_nan=False, separators=(",", ":"), sort_keys=True)
    with path.open("xb") as out:
        out.write(gzip.compress(raw.encode(), mtime=0))
    print(path.name, sha(path), path.stat().st_size, flush=True)


def unpack(data):
    return [Trial(**dict(t, voltage=np.array(t["voltage"]), current=np.array(t["current"])))
            for t in data]


def development(path):
    trials = unpack(json.loads(gzip.decompress(path.read_bytes())))
    partition = {s: [t for t in trials if t.split == s] for s in SPLITS}
    require(sum(map(len, partition.values())) == len(trials), "unexpected split")
    for s, batch in partition.items():
        check_partition(batch, manifest(), s)
    return partition


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    trials, _ = collect(SPLITS, args.cache, manifest())
    write(args.output, pack(trials))
    development(args.output)
