"""Independent numerical reconstruction, event matching, inference and impossibility check."""
from collections import Counter, defaultdict
from fractions import Fraction
from itertools import product
import gzip
import hashlib
import json
from pathlib import Path
from statistics import fmean

from audit_archive import check, close, check_interval
from scalar import predict, measure

D = Path(__file__).resolve().parent


def bound(batch):
    """Triangle inequality across cuts in count space. No model or best-fit count is computed."""
    sizes = Counter(t["donor"] for t in batch)
    grouped = defaultdict(list)
    for t in batch:
        key = tuple(t["current"])
        grouped[key].append((len(t["events"]), Fraction(1, len(sizes)*sizes[t["donor"]])))
    total = Fraction()
    groups = []
    for current, values in sorted(grouped.items()):
        pairs = sorted(values)
        right = sum(w for _, w in pairs)
        left = cost = Fraction()
        for (lo, w), (hi, _) in zip(pairs, pairs[1:]):
            left += w
            right -= w
            cost += min(left,right) * (hi-lo)
        total += cost
        groups.append(dict(pA=round(current[0]), n=len(pairs), low=pairs[0][0],
                           high=pairs[-1][0], contribution=str(cost)))
    return dict(groups=groups, bound=str(total), count_mae_floor=float(total))


def aggregate(records, data, names, primary):
    grouped = defaultdict(list)
    for r in records:
        grouped[str(r["donor"])].append(r)
    N = sum(any(r["actual"] for r in g) for g in grouped.values())
    check((len(grouped), N, len(records), sum(r["actual"] for r in records),
           sum(bool(r["actual"]) for r in records)) == tuple(data[k] for k in
          ("n", "active", "commands","recorded","active_commands")), "denominators")
    check(set(grouped) == set(data["donors"]), "donor ids")
    means = {}
    for a in names:
        reference = data["summary"][a]
        check(reference["failures"] == 0, "unexpected exclusion")
        check(sum(r["arms"][a]["count"] for r in records) == reference["predicted"], "count")
        check(sum(bool(r["actual"]) and r["arms"][a]["count"]==0 for r in records)
              == reference["silent_misses"], "silent miss")
        means[a] = {}
        for metric in ("rmse", "mae", "active", "bias", "shifted", "tight", "loose", "excess"):
            values = []
            for d in sorted(grouped):
                x = [r["arms"][a].get(metric) for r in grouped[d]]
                x = [v for v in x if v is not None]
                saved = data["donors"][d][a][metric]
                if x:
                    values.append(fmean(x))
                    close(values[-1],saved)
                else:
                    check(saved is None, "invented observation")
            check_interval(values,reference[metric])
            means[a][metric] = values
    if not primary:
        check(data["timing_interpretable"] == (N >= 8), "noise threshold")
        return
    check(len(grouped) >= 12 and N >= 10, "insufficient sample")
    c = means["constrained"]
    flags = dict(active=fmean(c["active"]) >= .5, count=fmean(c["mae"]) <= 5,
                 excess=fmean(c["excess"]) >= .1, voltage=fmean(c["rmse"]) <= 12)
    for a in ("old_constrained","lif","wide"):
        diff = {}
        ref = data["effects"][a]
        for k in ("active","rmse","mae"):
            diff[k] = [x-y for x,y in zip(c[k],means[a][k],strict=True)]
            check_interval(diff[k],ref[k])
        wins = sum(x > .05 for x in diff["active"])
        tail = fmean(sum(bits) >= wins for bits in product((0,1), repeat=N))
        check(wins == ref["wins"] and tail == ref["tail"], "paired sign test")
        flags[a+"_timing"] = tail <= .05 and fmean(diff["active"]) > .05
        flags[a+"_voltage"] = fmean(diff["rmse"]) <= 1
    check(flags == data["gates"] and all(flags.values()) == data["passed"], "decision")


def audit():
    sig = (D/"signals.json.gz").read_bytes()
    result = json.loads((D/"result.json").read_text())
    check(hashlib.sha256(sig).hexdigest() == result["input_sha256"], "input checksum")
    trials = json.loads(gzip.decompress(sig))["signals"]
    models = json.loads((D/"models.json").read_text())
    check(set(models) == {"old_lif","old_constrained","old_wide","nominal","lif","constrained","wide"},
          "arm identity")
    records = []
    for t, saved in zip(trials,result["rows"],strict=True):
        row = dict(key=str(t["specimen"])+"/"+str(t["sweep"]), donor=t["donor"], family=t["family"],
                   pA=t["amplitude"], actual=len(t["events"]))
        check(all(saved[k]==v for k,v in row.items()),"trial identity")
        row["arms"] = {}
        for arm, p in models.items():
            m = measure(t["voltage"], t["events"], predict(p,t["current"]))
            row["arms"][arm] = m
            ref = saved["arms"][arm]
            check(m.keys()==ref.keys(), "score fields")
            for k,v in m.items():
                if v is None:
                    check(ref[k] is None,"silent response counted as timed")
                else:
                    close(v,ref[k])
        records.append(row)
    for family,label in (("Long Square","steps"),("Noise 2","noise")):
        aggregate([r for r in records if r["family"] == family], result[label], models, label=="steps")
    report = bound([t for t in trials if t["family"] == "Long Square"])
    check(report["bound"] == "125/12","count lower bound")
    return dict(predictions=len(records)*len(models), passed=result["steps"]["passed"], **report)


if __name__ == "__main__":
    print(json.dumps(audit(), indent=2))
