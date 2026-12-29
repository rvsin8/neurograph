"""New donor acquisition only. Never call the fitter or select sweeps using responses."""
import argparse
import gzip
import json
import subprocess
from pathlib import Path

import h5py
from development_cache import HERE, pack, write
from cohort import SPECIMEN, PILOT, require, sha, query
from inputs import cohort, decode, download, extract, file_check, select
from train import selected

STEP, NOISE = "Long Square", "Noise 2"


def verify():
    seal = json.loads((HERE/"lock.json").read_text())
    for file, digest in seal.items():
        require(sha(HERE/file) == digest, f"changed lock input {file}")
    models = selected(json.loads(gzip.decompress((HERE/"fit.json.gz").read_bytes())))
    require(models == json.loads((HERE/"models.json").read_text()), "model drift")
    return models


def roster():
    prior = cohort()
    catalog = json.loads((PILOT/"cohort.json").read_text())
    out = [dict(donor=d["donor"], specimen=min(d["specimens"]), split="test")
           for d in catalog["pool"][28:44]]
    require(len(out) == 16, "wrong number of fresh donors")
    for k in ("donor", "specimen"):
        require(len({r[k] for r in prior+out}) == 44, "overlap "+k)
    require(not set(catalog["excluded"]) & {x["donor"] for x in out}, "RC1 overlap")
    return out


def choices(commands):
    chosen = select(commands, False)
    noise = [int(k.removeprefix("Sweep_")) for k, g in commands.items()
             if decode(g["aibs_stimulus_name"][()]) == NOISE]
    if noise:
        chosen.append(dict(sweep=min(noise), family=NOISE, amplitude=None, target=None))
    return chosen


def process(path, row):
    trials = []
    record = dict(**row, bytes=path.stat().st_size, sha256=sha(path), sweeps=[])
    with h5py.File(path) as f:
        version = file_check(f, row)
        record["IVSCC"] = ".".join(map(str, version))
        for pick in choices(f["stimulus/presentation"]):
            try:
                trial, entry = extract(f, row, pick, version)
                trials.append(trial)
            except (ValueError, KeyError) as err:
                entry = dict(**pick, rejected=str(err))
            record["sweeps"].append(entry)
    steps = [t.amplitude for t in trials if t.family == STEP]
    if not steps or not min(steps) < 0 < max(steps):
        record["excluded"] = "missing negative or positive step"
        trials = []
    return record, trials


def acquire(cache, output):
    verify()
    require(not output.exists(), "never overwrite an acquisition")
    files = {r["file"] for r in cohort()}
    hashes = set()
    records, trials = [], []
    for row in roster():
        try:
            meta, = query(SPECIMEN.format(row["specimen"]))["msg"]
            require((meta["donor_id"], meta["id"]) == (row["donor"], row["specimen"]), "identity")
            file, = [f["id"] for f in meta["ephys_result"]["well_known_files"]
                     if f["path"].endswith("_ephys.nwb")]
            require(file not in files and isinstance(file, int) and file > 0, "file identity")
            files.add(file)
            row["file"] = file
            path = download(row, cache)
        except subprocess.CalledProcessError as e:
            records.append(dict(**row, excluded=f"transport exit {e.returncode}", sweeps=[]))
            print(row["donor"], "unavailable", e.returncode, flush=True)
            continue
        record, batch = process(path, row)
        require(record["sha256"] not in hashes, "duplicate recording")
        hashes.add(record["sha256"])
        print(row["donor"], record["sha256"], len(batch), flush=True)
        records.append(record)
        trials.extend(batch)
    write(output, dict(manifest=records, signals=pack(trials), lock=sha(HERE/"lock.json")))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    acquire(args.cache, args.output)
