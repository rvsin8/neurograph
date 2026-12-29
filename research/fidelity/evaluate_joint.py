"""Locked evaluation. No fitting, lag search, or access to nominal test cell parameters."""
import argparse
from collections import defaultdict
import gzip
import json
import math
from pathlib import Path
import time

from acquire import STEP, NOISE, roster, verify
from development_cache import HERE, unpack
from cohort import require, encode, sha, PILOT
from fit import check_partition
from metrics import score, observed, average, interval
from models import simulate, plausibility

COMPARE = ("old_constrained", "lif", "wide")
KEYS = ("rmse", "mae", "bias", "active", "shifted", "excess", "tight", "loose")


def validate(data):
    require(data["lock"] == sha(HERE/"lock.json"), "wrong model seal")
    prior = [r for name in ("development", "test")
             for r in json.loads((PILOT/f"results/{name}.json").read_text())]
    files = {r["file"] for r in prior}
    hashes = {r.get("sha256") for r in prior}
    signals = {s.get("deltaVSHA256") for r in prior for s in r["sweeps"]}
    for item, expected in zip(data["manifest"], roster(), strict=True):
        require(all(item[k] == v for k,v in expected.items()), "cohort drift")
        if "file" in item:
            require(item["file"] not in files, "duplicate NWB ID")
            files.add(item["file"])
        if "sha256" not in item:
            require("excluded" in item and not item["sweeps"], "missing file digest")
            continue
        require(item["sha256"] not in hashes and "file" in item, "duplicate NWB")
        hashes.add(item["sha256"])
        for s in item["sweeps"]:
            if "rejected" not in s:
                require(s["deltaVSHA256"] not in signals, "duplicate recording")
                signals.add(s["deltaVSHA256"])
    batch = unpack(data["signals"])
    check_partition(batch, data["manifest"], "test")
    return batch


def f1(actual, predicted, width):
    j = matches = 0
    for t in actual:
        while j < len(predicted) and predicted[j] < t-width-1e-10:
            j += 1
        if j < len(predicted) and predicted[j] <= t+width+1e-10:
            matches += 1
            j += 1
    return 2*matches/(len(actual)+len(predicted)) if actual or predicted else 1.


def measure(trial, pred):
    if "failed" in pred:
        return dict(failed=pred["failed"])
    result = score(observed(trial), pred)
    actual, events = trial.events, pred["events"]
    d = dict(rmse=result["rmse"], mae=result["rateMAE"], bias=result["bias"],
             count=len(events), active=result["f1Active"])
    if actual:
        shifted = average([f1(actual, sorted((t+s) % 1000 or 1000 for t in events), 5)
                           for s in range(50, 1000, 50)])
        d.update(shifted=shifted, excess=d["active"]-shifted,
                 tight=f1(actual, events, 1), loose=f1(actual, events, 10))
    return d


def summarize(rows, names, primary):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row["donor"]].append(row)
    n = len(grouped)
    active = sum(any(r["actual"] for r in items) for items in grouped.values())
    out = dict(n=n, active=active, commands=len(rows),
               active_commands=sum(r["actual"] > 0 for r in rows),
               recorded=sum(r["actual"] for r in rows))
    if (primary and (n < 12 or active < 10)) or (not primary and n < 8):
        return dict(**out, status="insufficient donors")
    donors = {}
    for donor, items in sorted(grouped.items()):
        donors[str(donor)] = {a: {k: average([r["arms"][a].get(k) for r in items])
                                  for k in KEYS} for a in names}
    totals = {}
    for a in names:
        metrics = [r["arms"][a] for r in rows]
        totals[a] = {k: interval([d[a][k] for d in donors.values()]) for k in KEYS}
        totals[a].update(predicted=sum(x.get("count",0) for x in metrics),
                         silent_misses=sum(r["actual"] > 0 and r["arms"][a].get("count")==0
                                           for r in rows),
                         failures=sum("failed" in x for x in metrics))
    out.update(donors=donors, summary=totals)
    if not primary:
        out["timing_interpretable"] = active >= 8
        return out
    if any(t["failures"] for t in totals.values()):
        return dict(**out, status="primary model failure", passed=False)
    c = totals["constrained"]
    gates = dict(active=c["active"]["mean"] >= .50, excess=c["excess"]["mean"] >= .10,
                 count=c["mae"]["mean"] <= 5, voltage=c["rmse"]["mean"] <= 12)
    effects = {}
    for a in COMPARE:
        diff = {k: [d["constrained"][k]-d[a][k] for d in donors.values()
                    if d[a][k] is not None] for k in ("active", "rmse", "mae")}
        wins = sum(x > .05 for x in diff["active"])
        tail = sum(math.comb(active, j) for j in range(wins, active+1))/2**active
        effects[a] = dict(wins=wins, tail=tail, **{k: interval(v) for k,v in diff.items()})
        gates[a+"_timing"] = tail <= .05 and effects[a]["active"]["mean"] > .05
        gates[a+"_voltage"] = effects[a]["rmse"]["mean"] <= 1.
    return dict(**out, effects=effects, gates=gates, passed=all(gates.values()))


def evaluate(batch, models):
    rows = [dict(key=t.key, donor=t.donor, family=t.family, pA=t.amplitude,
                 actual=len(t.events), arms={}) for t in batch]
    elapsed = {}
    for a, model in models.items():
        start = time.perf_counter()
        predictions, = simulate([model], [t.current for t in batch])
        elapsed[a] = time.perf_counter()-start
        for trial, row, pred in zip(batch, rows, predictions, strict=True):
            row["arms"][a] = measure(trial, pred)
    return dict(steps=summarize([r for r in rows if r["family"]==STEP], models, True),
                noise=summarize([r for r in rows if r["family"]==NOISE], models, False),
                rows=rows, diagnostics={a: plausibility(m) for a,m in models.items()}), elapsed


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("signals", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    models = verify()
    target = HERE/"result.json"
    require(target.exists() == args.check, "refuse overwrite or missing result")
    data = json.loads(gzip.decompress(args.signals.read_bytes()))
    batch = validate(data)
    result, elapsed = evaluate(batch, models)
    result["input_sha256"] = sha(args.signals)
    if args.check:
        require(result == json.loads(target.read_text()), "numerical drift")
    else:
        (HERE/"test_cost.json").write_text(encode(elapsed))
        target.write_text(encode(result))
    print("Joint test", result["steps"].get("passed"), result["steps"].get("status", "complete"))
