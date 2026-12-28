"""Fail closed if a reported contrast cannot be reconstructed from its inputs."""
import json
import numpy as np
from analyze import check, decoder, estimate, results


def read(name):
    return json.loads((results/f"{name}.json").read_text())


def same(a, b):
    np.testing.assert_allclose(a, b, rtol=1e-12, atol=1e-12, equal_nan=False)


def comparison(a, b):
    check(a.keys() == b.keys(), "different metrics")
    for key in a:
        same(a[key], b[key])


study = read("study")
comparison(study["decoder"], decoder())
replication = read("replication")
for seed in range(8, 20):
    current = decoder(results/f"wiring-{seed}.json", True)
    comparison(replication["runs"][str(seed)], {k: v[0] for k, v in current.items()})
for key, interval in replication["summary"].items():
    same(interval, estimate(np.array([r[key] for r in replication["runs"].values()])))


def losses(record, subset):
    y = np.array(record["recorded"])[subset]
    return {k: abs(np.array(p)[subset] - y) for k, p in record["predictions"].items()}


def verify(record, values):
    comparison(record["mae"], {k: estimate(v) for k, v in values.items()})
    comparison(record["differences"], {k: estimate(values["fitted"]-v)
                                        for k, v in values.items() if k != "fitted"})


verify(study["allen"], losses(study["allen"], slice(1, None, 2)))
transfer = read("transfer")
for cell in transfer["retained"].values():
    comparison(cell["mae"], {k: v.mean() for k, v in losses(cell, slice(None)).items()})
verify(transfer, {k: np.array([cell["mae"][k] for cell in transfer["retained"].values()])
                  for k in transfer["mae"]})
check(len(transfer["retained"]) == 4 and len(transfer["excluded"]) == 1, "donors")
check(read("reference")["passed"] and not read("reference-failed")["passed"], "reference")
timing = read("timing")
check(timing["passed"] and timing["max_mV"] <= 1e-8 and timing["engine_bin_cell"] == timing["nest_bin_cell"] and len(timing["nest_bin_cell"]) == 32, "NEST timing")
check(all(r["digest"] == digest for r, digest in zip(read("scale-94")["samples"],
      ["1fd6b22f", "7d3d2d77", "d900ce8e"], strict=True)), "profile compatibility")
for n in [100, 1000, 10000, 100000]:
    for row in read(f"scale-{n}")["samples"]:
        same(n*row["steps"]*1000/row["ms"], row["updatesPerSecond"])
print("Verified paired readouts, 12 wiring controls, Allen MAEs and intervals, scaling arithmetic and digests.")
