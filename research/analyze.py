"""Run from repository root with the Allen NWB path as first argument."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import h5py
import numpy as np

results = Path("research/results")


def estimate(values):
    draws = np.random.default_rng(7).choice(values, (5000, len(values)))
    return [float(values.mean()), *np.percentile(draws.mean(axis=1), [2.5, 97.5]).tolist()]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sweep(f, i):
    v, a = [f[f"{group}/Sweep_{i}"] for group in ("acquisition/timeseries", "stimulus/presentation")]
    check(v["starting_time"][()] == a["starting_time"][()], "time origin")
    amp = round(float(a["aibs_stimulus_amplitude_pa"][()]))
    rate = float(a["starting_time"].attrs["rate"])
    # AllenSDK v2.16.2 NwbDataSet.get_sweep: IVSCC 1.0 stores SI
    # directly, even when the dataset advertises a non-unit conversion.
    meta = dict(zip(*[iter(f["general/generated_by"][()])]*2, strict=True))
    check(meta[b"pipeline"] == b"IVSCC", "pipeline")
    version = tuple(map(int, meta[b"version"].split(b".")))
    check(version >= (1, 0), "pipeline version")
    data = []
    for g, unit, scale in [(v, b"Volts", 1e3), (a, b"Amps", 1e12)]:
        d = g["data"]
        check(g["aibs_stimulus_name"][()] == b"Long Square", "protocol")
        check(g["starting_time"].attrs["rate"] == rate >= 10000, "sampling rate")
        check(d.attrs["unit"] == unit, "unit")
        factor = 1.0 if version == (1, 0) else float(d.attrs["conversion"])
        x = d[:].astype(float) * factor * scale
        check(np.isfinite(x).all(), "invalid samples")
        data.append(x)
    voltage, current = data
    check(voltage.shape == current.shape, "alignment")
    mask = abs(current - amp) <= 0.1
    spans = np.flatnonzero(np.diff(np.r_[False, mask, False])).reshape(-1, 2)
    check(len(spans) > 0, "command absent")
    start, end = max(spans, key=lambda p: p[1]-p[0])
    check(abs(end-start-rate) <= rate/1000 and start > 0, "pulse duration")
    crossings = np.flatnonzero((voltage[:-1] < -20) & (voltage[1:] >= -20)) + 1
    spikes = []
    for t in crossings:
        if start <= t < end and (not spikes or t-spikes[-1] >= rate/500):
            spikes.append(t)
    return amp, len(spikes)


def fit_hinge(x, y, query):
    threshold = np.arange(-110, 231)
    b = np.maximum(x - threshold[:, None], 0)
    slope = (b @ y) / np.maximum(1, (b*b).sum(axis=1))
    best = ((b*slope[:, None]-y)**2).sum(axis=1).argmin()
    return np.maximum(query-threshold[best], 0)*slope[best]


def physiology(path):
    check(hashlib.sha256(path.read_bytes()).hexdigest() ==
          "6e663e329261c4302748df0286edd6a3168ff3e20f2433f413e2ac6240d10ddb", "file hash")
    with h5py.File(path) as f:
        check(f["general/aibs_specimen_id"][()] == b"464212183" and
              f["general/aibs_cre_line"][()] == b"Sst-IRES-Cre", "specimen")
        x, y = np.array([sweep(f, i) for i in range(19, 37)]).T
    trials = np.array(json.loads(subprocess.check_output(
        ["node", "research/study.ts", json.dumps(x.tolist())])))
    train = np.arange(len(x)) % 2 == 0
    j = np.abs(trials[:, train] - y[train]).mean(axis=1).argmin()
    affine = np.polyval(np.polyfit(x[train], y[train], 1), x)
    hinge = fit_hinge(x[train], y[train], x)
    predictions = dict(hinge=hinge, fitted=trials[j], nominal=trials[15], affine=affine)
    losses = {k: abs(p[~train]-y[~train]) for k, p in predictions.items()}
    return dict(pA=x.tolist(), recorded=y.tolist(), gain=float((j+5)/20),
                predictions={k: p.tolist() for k, p in predictions.items()},
                mae={k: estimate(l) for k, l in losses.items()},
                differences={k: estimate(losses["fitted"]-l) for k, l in losses.items() if k != "fitted"})


def decoder(path=results/"pairs.json", follow_up=False):
    rows = json.loads(path.read_text())
    labels = ["intact", "partial", "disconnected"]
    if follow_up:
        labels.append("direct")
    scores = {}
    for condition, row in zip(labels, rows, strict=True):
        pairs = np.array(row["pairs"], dtype=float)
        check(pairs.shape == (80, 2, 70) and np.isfinite(pairs).all(), "pairs")
        for label, data in [("pattern", pairs), ("sum", pairs.sum(axis=2, keepdims=True))]:
            x = data.reshape(160, -1)
            center = x[:80].mean(axis=0)
            train = x[:80]-center
            y = np.tile([-1, 1], 40)
            w = np.linalg.solve(train.T@train + np.eye(train.shape[1]), train.T@y)

            def accuracy(mu, weights):
                predicted = np.where((x[80:]-mu) @ weights > 0, 1, -1)
                return (predicted == y).reshape(40, 2).mean(axis=1)

            scores[condition+"_"+label] = accuracy(center, w)
            if label == "pattern":
                if condition == "intact":
                    frozen = center, w
                else:
                    scores[condition+"_frozen"] = accuracy(*frozen)
    if follow_up:
        scores["intact_minus_direct"] = scores["intact_pattern"]-scores["direct_pattern"]
    for name in ["intact_sum", "partial_pattern", "partial_frozen"]:
        scores["intact_minus_"+name] = scores["intact_pattern"]-scores[name]
    return {k: estimate(v) for k, v in scores.items()}


if __name__ == "__main__":
    print(json.dumps(dict(allen=physiology(Path(sys.argv[1])), decoder=decoder()), indent=2, allow_nan=False))
