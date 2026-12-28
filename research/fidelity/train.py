"""Change only the ranking criterion. Reuse the original solver and proposal geometry."""
import argparse
from collections import defaultdict
import gzip
import json
from pathlib import Path
import platform
import subprocess
import time

import numpy as np
from development_cache import HERE, SPLITS, development, write
from cohort import require, sha, encode
from fit import verify_choices, verify_lock, rank
from metrics import score, observed, average
from models import ANCHOR, ARMS, simulate, candidates, plausibility


def criterion(result):
    if "failure" in result:
        return 1000.
    return result["rmse"] + result["rateMAE"] + 10 * (1 - result["f1"])


def losses(proposals, trials):
    for batch in simulate(proposals, [t.current for t in trials]):
        donors, errors = defaultdict(list), {}
        for trial, pred in zip(trials, batch, strict=True):
            s = score(observed(trial), pred)
            donors[trial.donor].append(criterion(s))
            if "failure" in s:
                errors[trial.key] = s["failure"]
        means = {str(k): average(v) for k, v in sorted(donors.items())}
        yield dict(loss=average(list(means.values())), donors=means, failures=errors)


def fit_arm(arm, train, validation):
    rows = []
    for stage in range(2):
        center = rank(rows, "train")[0]["params"] if stage else None
        proposals = candidates(arm, center)
        for model, loss in zip(proposals, losses(proposals, train), strict=True):
            rows.append(dict(id=len(rows), params=model, train=loss))
    short = rank(rows, "train")[:8]
    for row, value in zip(short, losses([x["params"] for x in short], validation), strict=True):
        row["validation"] = value
    best = rank(short, "validation")[0]
    require(not any(best[key]["failures"] for key in SPLITS), "selected model failed")
    return dict(selected=best["id"], proposals=rows, diagnostics=plausibility(best["params"]))


def selected(ledger):
    verify_choices(ledger)
    old = verify_lock()["selected"]
    models = {"nominal": old["nominal"], **{"old_" + a: old[a] for a in ARMS}}
    for a, arm in ledger["arms"].items():
        row = arm["proposals"][arm["selected"]]
        require(not any(row[k]["failures"] for k in SPLITS), "selected failure")
        models[a] = row["params"]
    return models


def run(path, replay):
    require(sha(HERE/"PROTOCOL.md") == "11068543b1c78e99cd4a5cb0635638aee0b1ea101eec3aba33873d5cc5def78d",
            "protocol changed")
    verify_lock()
    target = HERE/"fit.json.gz"
    require(replay == target.exists(), "frozen fit, use --replay only for replication")
    data = development(path)
    ids = {s: sorted({str(t.donor) for t in data[s]}) for s in SPLITS}
    require([len(ids[s]) for s in SPLITS] == [8, 4] and not set(ids["train"]) & set(ids["validation"]),
            "donor separation")
    ledger = dict(arms={}, nominal=ANCHOR, donors=ids)
    cost = dict(wall_seconds={}, commands_per_arm=128*len(data["train"])+8*len(data["validation"]),
                python=platform.python_version(), numpy=np.__version__, system=platform.platform(),
                node=subprocess.check_output(["node", "-v"], text=True).strip())
    for arm in ARMS:
        start = time.perf_counter()
        part = fit_arm(arm, **data)
        cost["wall_seconds"][arm] = time.perf_counter() - start
        ledger["arms"][arm] = part
        print(arm, part["selected"], cost["wall_seconds"][arm], flush=True)
    choices = selected(ledger)
    if replay:
        require(ledger == json.loads(gzip.decompress(target.read_bytes())), "fit ledger mismatch")
    else:
        write(target, ledger)
        (HERE/"cost.json").write_text(encode(cost))
        (HERE/"models.json").write_text(encode(choices))
    require(choices == json.loads((HERE/"models.json").read_text()), "selection drift")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("signals", type=Path)
    parser.add_argument("--replay", action="store_true")
    args = parser.parse_args()
    run(args.signals, args.replay)
