"""Regenerate vector figures and high-resolution manuscript panels."""
import json
from pathlib import Path
import os
os.environ.setdefault("SOURCE_DATE_EPOCH", "0")
import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

out = Path("research/figures")
out.mkdir(exist_ok=True)
ink, blue, red, gray = "#152f40", "#096984", "#ad4219", "#576972"
mpl.rcParams.update({"font.size": 8, "axes.titlesize": 9, "axes.titleweight": "bold",
    "axes.titlepad": 10, "text.color": ink, "axes.labelcolor": ink, "axes.edgecolor": gray,
    "axes.spines.right": False, "axes.spines.top": False, "axes.linewidth": .6,
    "xtick.color": gray, "ytick.color": gray, "legend.frameon": False,
    "svg.fonttype": "path", "svg.hashsalt": "neurograph", "pdf.fonttype": 42})


def read(name):
    return json.loads(Path(f"research/results/{name}.json").read_text())


def panel():
    fig, axes = plt.subplots(1, 2, figsize=(7.2, 2.8), layout="constrained")
    for ax in axes:
        ax.grid(axis="y", lw=.45, color="#dfe5e7")
        ax.set_axisbelow(True)
        ax.tick_params(length=2)
    return fig, *axes


def save(fig, name):
    for ext in ["pdf", "svg", "png"]:
        path = out/f"{name}.{ext}"
        fig.savefig(path, dpi=360)
        if ext == "svg":
            path.write_text("\n".join(line.rstrip() for line in path.read_text().splitlines())+"\n")
    plt.close(fig)


fig, a, b = panel()
network = read("network")
rows = network["rates"]
a.set_title("A    Population rate differences", loc="left")
a.axvline(0, lw=.8, color=gray)
a.errorbar([r["difference"] for r in rows.values()], list(rows),
           xerr=[r["ci"] for r in rows.values()], color=blue, fmt="o", ms=4, capsize=2)
a.invert_yaxis()
a.set_xlabel("NeuroGraph − Brian2 (Hz per cell)")
a.set_xlim(-.32,.32)
b.set_title("B    Fast-spiking count discrepancy", loc="left")
fs = [q for q in network["single"] if q["type"] == "FS"]
x = [q["pA"] for q in fs]
y = [q["engine"]-q["brian2"] for q in fs]
b.vlines(x, 0, y, color=red, lw=1)
b.scatter(x, y, color=red, s=18)
b.set(ylim=(-.12,1.18), yticks=[0,1], xlabel="Injected current (pA)", ylabel="Excess spikes in 1 s")
save(fig, "agreement")

fig, a, b = panel()
study = read("study")
data = study["allen"]
x = np.array(data["pA"])
obs = np.array(data["recorded"])
a.set_title("A    Response to a one-second pulse", loc="left")
for key, label, c, style in [("fitted", "Scaled LTS", blue, "-"), ("hinge", "Hinge", red, "--")]:
    a.plot(x, data["predictions"][key], style, color=c, lw=1.5, label=label)
a.scatter(x[::2], obs[::2], facecolors="white", edgecolors=ink, s=16, label="Fit", zorder=4)
a.scatter(x[1::2], obs[1::2], color=ink, marker="s", s=13, label="Test", zorder=4)
a.set(xlabel="Command (pA)", ylabel="Spike count", ylim=(-4,74))
a.legend(loc="upper left", fontsize=7)
b.set_title("B    Held-out absolute error", loc="left")
for i, (key, label) in enumerate([("nominal","LTS"), ("affine","Affine"), ("fitted","Scaled LTS"), ("hinge","Hinge*")]):
    m,l,h = data["mae"][key]
    b.errorbar(i, m, yerr=[[m-l],[h-m]], fmt="o", color=[gray,gray,blue,red][i], capsize=3)
b.set(xticks=range(4), xticklabels=["LTS","Affine","Scaled LTS","Hinge*"], ylabel="Mean error (spikes)", xlim=(-.5,3.5), ylim=(0,17))
save(fig, "recording")

fig, a, b = panel()
a.set_title("A    Test accuracy on circuit 7", loc="left")
for i, key in enumerate(["intact_pattern","intact_sum","partial_pattern","partial_frozen","disconnected_pattern"]):
    m,l,h = np.array(study["decoder"][key])*100
    a.errorbar(m,i,xerr=[[m-l],[h-m]], fmt="o", color=[blue,gray,blue,red,gray][i], capsize=2)
a.axvline(50, ls="--", color=gray, lw=.7)
a.set(yticks=range(5), yticklabels=["Intact","Sum only","50% cut, refit","50% cut, fixed","All cut"],
      xlabel="Correct classifications (%)", ylim=(4.55,-.55), xlim=(42,103))
b.set_title("B    Does the full circuit help?", loc="left")
runs = read("replication")["runs"]
delta = [100*r["intact_minus_direct"] for r in runs.values()]
b.axhline(0, color=gray, lw=.7)
b.bar(list(runs), delta, color=[blue if d > 0 else red for d in delta])
b.set(xlabel="Wiring seed", ylabel="Full − direct (percentage points)")
save(fig, "readout")

fig, a, b = panel()
a.set_title("A    Transfer to unseen donors", loc="left")
donors = read("transfer")["retained"]
for i, (sid, record) in enumerate(donors.items()):
    errors = record["mae"]
    a.plot([errors["nominal"], errors["fitted"]], [i,i], color="#bdc6cc", lw=1)
    for name, c, marker in [("nominal", gray, "o"), ("fitted", blue, "s")]:
        a.scatter(errors[name], i, color=c, marker=marker, s=20, label=name.capitalize() if i == 0 else None)
a.set(yticks=range(4), yticklabels=list(donors), xlabel="Mean absolute error (spikes)", xlim=(0,28), ylim=(4.45,-.6))
a.legend(loc="lower left", ncol=2)
b.set_title("B    Simulation throughput", loc="left")
for i, n in enumerate([100,1000,10000,100000]):
    rates = [sample["updatesPerSecond"]/1e6 for sample in read(f"scale-{n}")["samples"]]
    b.plot([i,i], [min(rates),max(rates)], color=blue, lw=1)
    b.scatter([i]*3, rates, s=18, facecolors="white", edgecolors=blue, zorder=3)
b.set(xticks=range(4), xticklabels=["100","1k","10k","100k"], ylim=(0,20), xlim=(-.5,3.5),
      xlabel="Cells at 16 contacts per cell", ylabel="Million cell updates / s")
save(fig, "transfer")
