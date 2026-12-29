"""Recount the old experiments without importing the estimator, JS engine or dashboard."""
from collections import Counter, defaultdict
import gzip
import json
import math
from pathlib import Path
from statistics import fmean
import numpy as np
from scalar import predict, coincidence

ROOT = Path(__file__).resolve().parents[2]


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def close(x, y):
    check(np.allclose(x, y, atol=1e-9, rtol=0), (x, y))


def read(path):
    return json.loads((ROOT/path).read_text())


def check_interval(x, result):
    check(len(x) == result["n"], "wrong effective n")
    if not x:
        check(result["mean"] is None and result["ci"] is None, "spurious estimate")
        return
    close(fmean(x), result["mean"])
    idx = np.random.default_rng(7331).integers(0, len(x), (10000,len(x)))
    means = np.asarray(x)[idx].sum(axis=1)/len(x)
    close(np.quantile(means,[.025,.975]), result["ci"])


def physiology():
    rows = read("docs/validation/recordings.json")["rows"]
    verdicts = Counter()
    blind = Counter()
    for r in rows:
        g, y, x, ci = (r[k] for k in ("group","published","model","ci"))
        direction = False
        if g == "Order of cell types":
            ok = x == y
        elif g == "Spread between cells":
            ok = x >= y/2
        elif g == "Irregular firing":
            ok = x > .8
        elif r["range"] is None:
            check(g == "Switching off layer 4" and y == -1, "unknown test")
            ok = x-ci <= -1
        else:
            lo, hi = r["range"]
            if lo is None or hi is None:
                ok = -x > ci if lo is None else x > ci
            else:
                ok = lo <= x <= hi
                direction = g in ("Silencing","Driving") and abs(x) > ci and x*y > 0
        value = "agrees" if ok else "right direction" if direction else "differs"
        check(value == r["verdict"], r["test"])
        verdicts[value] += 1
        if r["blind"]:
            blind[value] += 1
    check(len(rows) == 56 and verdicts["agrees"] == 18, "benchmark drift")
    return dict(total=verdicts, blind=blind)


def controls():
    s = read("research/results/transfer.json")
    rc1 = {}
    for arm in s["mae"]:
        errors = []
        for cell in s["retained"].values():
            error = fmean(abs(x-y) for x,y in zip(cell["predictions"][arm],cell["recorded"],strict=True))
            close(error,cell["mae"][arm])
            errors.append(error)
        close(fmean(errors),s["mae"][arm][0])
        rc1[arm] = fmean(errors)
    net = read("research/results/network.json")
    delta = max(abs(r["brian2"]-r["engine"]) for r in net["rates"].values())
    check(delta <= .5 and net["cellCorrelation"] >= .98 and net["seeds"] == 10, "network gate")
    timing = read("research/results/timing.json")
    check(timing["engine_bin_cell"] == timing["nest_bin_cell"] and len(timing["nest_bin_cell"]) == 32,
          "event schedule")
    ref = read("research/results/reference.json")
    error = max(abs(x-y) for x,y in zip(ref["engine_ms"], ref["brian_ms"], strict=True))
    check(error <= .1 and max(ref["max_mV"],ref["max_pA"]) <= 1e-9, "isolated state")
    return dict(rc1_mae=rc1, max_rate_difference=delta, correlation=net["cellCorrelation"],
                nest_events=len(timing["nest_bin_cell"]), spike_error_ms=error)


def original():
    params = read("research/pilot/results/lock.json")["selected"]
    report = read("research/pilot/results/report.json")
    rows = [r for path in sorted((ROOT/"public/pilot").glob("*.json.gz"))
            for r in json.loads(gzip.decompress(path.read_bytes()))]
    out = {}
    for family, name in [("Long Square","primary"),("Noise 1","secondary")]:
        ref = report[name]
        trials = [r for r in rows if r["family"] == family]
        check(len(trials) == ref["commands"], name)
        results, means = {}, {}
        for arm, p in params.items():
            groups = defaultdict(list)
            total = 0
            for r in trials:
                v, e = predict(p, r["drive"])
                saved = r["predictions"][arm]
                close(v, saved["voltage"])
                check(e == saved["events"], "archived event train")
                u = r["recorded"]
                mae = abs(len(e)-len(u["events"]))
                total += len(e)
                rmse = math.dist(v, u["voltage"])/math.sqrt(1000)
                f1 = coincidence(u["events"],e)
                groups[r["donor"]].append(dict(rmse=rmse, loss=rmse+.1*mae, rateMAE=mae,
                    f1Active=f1 if u["events"] else None, f1=f1, bias=len(e)-len(u["events"]),
                    silentBoth=int(not e and not u["events"])))
            check(len(groups) == ref["n"], "archived donors")
            for k in next(iter(groups.values()))[0]:
                donor_values = []
                for d in sorted(groups):
                    vals = [x[k] for x in groups[d] if x[k] is not None]
                    if vals:
                        donor_values.append(fmean(vals))
                check_interval(donor_values, ref["summaries"][arm][k])
                if k == "loss":
                    means[arm] = donor_values
            results[arm] = dict(spikes=total, loss=fmean(means[arm]))
        if name == "primary":
            for a in ("nominal","lif","wide"):
                diffs = [x-y for x,y in zip(means[a], means["constrained"], strict=True)]
                check_interval(diffs, ref["effects"][a])
                wins = sum(x > .5 for x in diffs)
                check(wins == ref["effects"][a]["wins"], "win count")
                results[a]["wins_for_restricted"] = wins
        out[name] = dict(commands=len(trials), recorded=sum(len(r["recorded"]["events"]) for r in trials),
                         arms=results)
    return out


if __name__ == "__main__":
    print(json.dumps(dict(physiology=physiology(), controls=controls(), allen=original()), indent=2))
