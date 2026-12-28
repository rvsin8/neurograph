"""Repeat the exported runs in Brian2 and compare the spikes.

    node scripts/brian2/export.ts <folder>
    python scripts/brian2/compare.py <folder> [result.json]

Brian2 gets the same wiring, delays, background events and currents, but its
own statement of the equations, its own integrator (4th-order Runge-Kutta at
0.005 ms) and its own event handling. Nothing of the TypeScript engine is used.
Needs a C++ compiler and about three minutes. The spikes of Brian2 are left in
the folder as brian2.npz.
"""

import json
import sys
import time
from pathlib import Path

import brian2 as b2
import numpy as np
from brian2 import ms, mV, nS, pA, pF

FOLDER = Path(sys.argv[1])
RUNS = json.loads((FOLDER / "runs.json").read_text())
FINE = 0.005  # ms

N = len(RUNS["pop"])
SEEDS = RUNS["seeds"]
SCENARIOS = RUNS["scenarios"]
SINGLE = RUNS["single"]
DT = RUNS["dt"]
SETTLE = RUNS["settle"] * DT
TOTAL = SETTLE + RUNS["steps"] * DT
POP = np.array(RUNS["pop"])
TYPES = RUNS["types"]
COPIES = len(SCENARIOS) * len(SEEDS)


def pairs(name):
    return np.fromfile(FOLDER / name, dtype=np.int32).reshape(-1, 2)


def simulate():
    """All runs side by side in one Brian2 network. Returns cell index and time (ms, zero = end of settling)."""
    b2.prefs.devices.cpp_standalone.extra_make_args_unix = ["-j2"]
    b2.set_device("cpp_standalone", directory=str(FOLDER / "build"), build_on_run=True)
    b2.defaultclock.dt = FINE * ms

    p = {key: np.array(v, dtype=float) for key, v in RUNS["neurons"].items()}
    single = np.array([q["cell"] for q in SINGLE])
    row = np.concatenate([np.tile(np.arange(N), COPIES), single])

    equations = """
    dv/dt = (k*(v - vr)*(v - vt) - u + I + gE*(EE - v) + gI*(EI - v)) / C : volt
    du/dt = a*(target - u) : amp
    dgE/dt = -gE/tauE : siemens
    dgI/dt = -gI/tauI : siemens
    target = int(fs)*cubic*clip(v + 55*mV, 0*mV, 1000*mV)**3 + int(not fs)*b*(v - vr) : amp
    I = A1*int(t >= on1 and t < off1) + A2*int(t >= on2 and t < off2) : amp
    A1 : amp (constant)
    on1 : second (constant)
    off1 : second (constant)
    A2 : amp (constant)
    on2 : second (constant)
    off2 : second (constant)
    C : farad (constant)
    k : siemens/volt (constant)
    vr : volt (constant)
    vt : volt (constant)
    vpeak : volt (constant)
    a : hertz (constant)
    b : siemens (constant)
    c : volt (constant)
    d : amp (constant)
    fs : boolean (constant)
    lts : boolean (constant)
    """
    space = {
        "EE": RUNS["synapse"]["eE"] * mV, "EI": RUNS["synapse"]["eI"] * mV,
        "tauE": RUNS["synapse"]["tauE"] * ms, "tauI": RUNS["synapse"]["tauI"] * ms,
        "cubic": 0.025 * pA / mV**3, "drop": 0.1 * mV / pA, "lift": 0.04 * mV / pA, "top": 670 * pA,
    }
    cells = b2.NeuronGroup(
        len(row), equations, method="rk4", namespace=space,
        threshold="v >= vpeak - int(lts)*drop*u",
        reset="""
        v = c + int(lts)*lift*u
        u = int(lts)*clip(u + d, -1*amp, top) + int(not lts)*(u + d)
        """,
    )
    cells.C = p["C"][row] * pF
    cells.k = p["k"][row] * nS / mV
    cells.vr = p["vr"][row] * mV
    cells.vt = p["vt"][row] * mV
    cells.vpeak = p["vpeak"][row] * mV
    cells.a = p["a"][row] / ms
    cells.b = p["b"][row] * nS
    cells.c = p["c"][row] * mV
    cells.d = p["d"][row] * pA
    cells.fs = p["dyn"][row] == TYPES.index("FS")
    cells.lts = p["dyn"][row] == TYPES.index("LTS")
    cells.v = p["vr"][row] * mV

    size = np.zeros((2, len(row)))
    span = np.zeros((2, 2, len(row)))
    for j, scenario in enumerate(SCENARIOS):
        for q, cur in enumerate(scenario["currents"]):
            for seed in range(len(SEEDS)):
                at = (j * len(SEEDS) + seed) * N + np.array(cur["cells"])
                size[q, at] = cur["amplitude"]
                span[q, 0, at], span[q, 1, at] = cur["from"] * DT + SETTLE, cur["to"] * DT + SETTLE
    alone = COPIES * N + np.arange(len(SINGLE))
    size[0, alone] = [q["amplitude"] for q in SINGLE]
    span[0, 0, alone], span[0, 1, alone] = SETTLE, SETTLE + 1000
    cells.A1, cells.A2 = size[0] * pA, size[1] * pA
    cells.on1, cells.off1 = span[0, 0] * ms, span[0, 1] * ms
    cells.on2, cells.off2 = span[1, 0] * ms, span[1, 1] * ms

    objects = [cells]

    # Background: the same events at the same times, one source per cell and noise seed, shared by the scenarios.
    for kind, onto in (("e", "gE"), ("i", "gI")):
        ev = [pairs(f"events-{kind}-{seed}.i32") for seed in SEEDS]
        who = np.concatenate([e[:, 0] + q * N for q, e in enumerate(ev)])
        when = np.concatenate([e[:, 1] for e in ev]) * DT + SETTLE
        order = np.argsort(when, kind="stable")
        source = b2.SpikeGeneratorGroup(N * len(SEEDS), who[order], when[order] * ms)
        syn = b2.Synapses(source, cells, "w : siemens (constant)", on_pre=f"{onto}_post += w")
        src = np.arange(N * len(SEEDS))
        syn.connect(i=np.tile(src, len(SCENARIOS)), j=np.concatenate([src + j * len(src) for j in range(len(SCENARIOS))]))
        syn.w = np.tile(np.array(RUNS["background"][onto]), COPIES) * nS
        objects += [source, syn]

    # Synapses of the circuit, in every wired copy.
    s = {key: np.array(v) for key, v in RUNS["synapses"].items()}
    wired = [j * len(SEEDS) + q for j, scenario in enumerate(SCENARIOS) if scenario["wired"] for q in range(len(SEEDS))]
    for sign, onto in ((1, "gE"), (-1, "gI")):
        m = s["sign"] == sign
        syn = b2.Synapses(cells, cells, "w : siemens (constant)", on_pre=f"{onto}_post += w")
        syn.connect(i=np.concatenate([s["pre"][m] + q * N for q in wired]), j=np.concatenate([s["post"][m] + q * N for q in wired]))
        syn.w = np.tile(s["g"][m], len(wired)) * nS
        syn.delay = np.tile(s["delay"][m], len(wired)) * DT * ms
        objects.append(syn)

    monitor = b2.SpikeMonitor(cells)
    b2.Network(*objects, monitor).run(TOTAL * ms)
    t = np.asarray(monitor.t / ms) - SETTLE
    i = np.asarray(monitor.i)
    keep = t >= 0
    return i[keep], t[keep]


def matched(a, b, window):
    """Number of spikes of a that have a partner of their own in b within the window, and the time differences."""
    used, diffs, j = 0, [], 0
    for x in a:
        while j < len(b) and b[j] < x - window:
            j += 1
        if j < len(b) and abs(b[j] - x) <= window:
            diffs.append(b[j] - x)
            used += 1
            j += 1
    return used, diffs


def interval(x):
    """Mean and half-width of the 95% t interval over noise seeds."""
    t975 = {5: 2.776, 10: 2.262, 15: 2.145, 20: 2.093}.get(len(x), 1.96)
    return float(np.mean(x)), float(t975 * np.std(x, ddof=1) / np.sqrt(len(x)))


def main():
    started = time.time()
    i, t = simulate()
    print(f"Brian2 {b2.__version__}: {len(t)} spikes in {time.time() - started:.0f} s")
    order = np.lexsort((t, i))
    i, t = i[order], t[order]
    np.savez_compressed(FOLDER / "brian2.npz", cell=i, time=t)
    train = lambda cell: t[np.searchsorted(i, cell) : np.searchsorted(i, cell + 1)]
    result = {"brian2": b2.__version__, "fineStep": FINE, "circuit": RUNS["circuit"], "seeds": len(SEEDS), "seconds": RUNS["steps"] * DT / 1000}

    print("\nsingle cells, constant current for 1 s: spikes here / in Brian2")
    result["single"] = []
    for k, q in enumerate(SINGLE):
        theirs = train(COPIES * N + k)
        theirs = theirs[theirs < 1000]
        result["single"].append({"type": q["dyn"], "pA": q["amplitude"], "engine": len(q["spikes"]), "brian2": len(theirs),
                                 "first": [q["spikes"][0] * DT + DT / 2, float(theirs[0])] if len(theirs) and q["spikes"] else None})
    for dyn in TYPES:
        print(f"  {dyn:4}", "  ".join(f"{q['pA']} pA {q['engine']}/{q['brian2']}" for q in result["single"] if q["type"] == dyn))

    ours = {}
    for j in range(len(SCENARIOS)):
        for k, seed in enumerate(SEEDS):
            e = pairs(f"spikes-{j}-{seed}.i32")
            for cell in range(N):
                # A spike is somewhere inside its 0.1 ms step.
                ours[(j * len(SEEDS) + k) * N + cell] = e[e[:, 0] == cell, 1] * DT + DT / 2

    print("\ncells without connections, same background: spikes matched within 1 ms")
    result["unconnected"] = {}
    for d, dyn in enumerate(TYPES):
        members = [k * N + cell for k in range(len(SEEDS)) for cell in range(N) if RUNS["neurons"]["dyn"][cell] == d]
        a, b, m, diffs = 0, 0, 0, []
        for cell in members:
            x, y = ours[cell], train(cell)
            used, q = matched(x, y, 1.0)
            a, b, m, diffs = a + len(x), b + len(y), m + used, diffs + q
        result["unconnected"][dyn] = {"engine": a, "brian2": b, "matched": m / max(a, b), "offset": float(np.mean(diffs)), "spread": float(np.std(diffs))}
        print(f"  {dyn:4} {a} / {b} spikes, {100 * m / max(a, b):.1f}% matched, offset {np.mean(diffs):+.3f} ms, spread {np.std(diffs):.3f} ms")

    seconds = RUNS["steps"] * DT / 1000
    counts = {}
    for j, s in enumerate(SCENARIOS):
        for name, get in (("engine", ours.get), ("brian2", train)):
            counts[s["name"], name] = np.array([[len(get((j * len(SEEDS) + k) * N + cell)) for cell in range(N)] for k in range(len(SEEDS))])

    print("\nnetwork: mean rate (Hz) here / in Brian2, difference with 95% interval over noise seeds")
    result["rates"] = {}
    for q, key in enumerate(RUNS["populations"]):
        a = counts["network", "engine"][:, POP == q].mean(axis=1) / seconds
        b = counts["network", "brian2"][:, POP == q].mean(axis=1) / seconds
        d, h = interval(a - b)
        result["rates"][key] = {"engine": float(a.mean()), "brian2": float(b.mean()), "difference": d, "ci": h}
        print(f"  {key:7} {a.mean():6.2f} / {b.mean():6.2f}   {d:+.2f} ± {h:.2f}")
    cells_a, cells_b = (counts["network", s].mean(axis=0) for s in ("engine", "brian2"))
    result["cellCorrelation"] = float(np.corrcoef(cells_a, cells_b)[0, 1])
    print(f"  correlation of single-cell rates {result['cellCorrelation']:.4f}")

    print("\nresponse to the volley, spikes per cell in 60 ms, and silencing all PV cells: change of the rate")
    result["volley"], result["silencing"] = {}, {}
    base = [s["name"] for s in SCENARIOS].index("network") * len(SEEDS)
    for q, key in enumerate(RUNS["populations"]):
        line = f"  {key:7}"
        members = np.flatnonzero(POP == q)
        both = {}
        for name, get in (("engine", ours.get), ("brian2", train)):
            extra = [np.mean([np.sum((get((base + k) * N + cell) >= 1000) & (get((base + k) * N + cell) < 1060)) for cell in members]) for k in range(len(SEEDS))]
            both[name] = float(np.mean(extra))
        result["volley"][key] = both
        line += f" {both['engine']:.2f} / {both['brian2']:.2f}"
        effect = {}
        for name in ("engine", "brian2"):
            control = counts["network", name][:, members].mean(axis=1)
            d, h = interval(counts["silenced", name][:, members].mean(axis=1) - control)
            effect[name] = [d / control.mean(), h / control.mean()]
        result["silencing"][key] = effect
        line += "     " + " / ".join(f"{100 * e[0]:+.1f}% ± {100 * e[1]:.1f}" for e in effect.values())
        print(line)

    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(result, indent=1) + "\n")
        print(f"\nwritten {sys.argv[2]}")


main()
