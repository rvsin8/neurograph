"""Apply frozen response curves to independent Allen donors."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path
import h5py
import numpy as np
from analyze import check, estimate, fit_hinge, results, sweep

folder = Path(sys.argv[1])
training = json.loads((results/"study.json").read_text())["allen"]
check(training["gain"] == 1.3, "training changed")
retained, excluded = {}, {}
for meta in json.loads(Path("research/donors.json").read_text()):
    file, sid = meta["file"], meta["specimen"]
    if not meta["sha256"]:
        excluded[sid] = "100 MB download limit"
        continue
    path = folder / f"{file}.nwb"
    if not path.exists():
        subprocess.run(["curl", "-fsSL", "--max-time", "120", "--max-filesize", "100000000",
                        f"https://api.brain-map.org/api/v2/well_known_file_download/{file}",
                        "-o", str(path)], check=True)
    check(hashlib.sha256(path.read_bytes()).hexdigest() == meta["sha256"], "file hash")
    measurements, rejected = {}, {}
    with h5py.File(path) as f:
        check(int(f["general/aibs_specimen_id"][()]) == sid and
              f["general/aibs_cre_line"][()] == b"Sst-IRES-Cre", "metadata")
        commands = f["stimulus/presentation"]
        for name in sorted(commands, key=lambda k: int(k.split("_")[1])):
            g = commands[name]
            if g["aibs_stimulus_name"][()] != b"Long Square":
                continue
            amp = round(float(g["aibs_stimulus_amplitude_pa"][()]))
            if not -110 <= amp <= 230 or amp in measurements:
                continue
            i = int(name.split("_")[1])
            try:
                _, count = sweep(f, i)
            except ValueError as e:
                rejected[name] = str(e)
                continue
            measurements[amp] = (i, count)
    if len(measurements) < 6 or max(measurements) < 90:
        excluded[sid] = dict(reason="insufficient commands", rejected=rejected)
        continue
    x = np.array(sorted(measurements))
    ids, y = np.array([measurements[v] for v in x]).T
    curves = np.array(json.loads(subprocess.check_output(
        ["node", "research/study.ts", json.dumps(x.tolist())])))
    hinge = fit_hinge(np.array(training["pA"][::2]), np.array(training["recorded"][::2]), x)
    predictions = dict(fitted=curves[21], nominal=curves[15], hinge=hinge)
    retained[sid] = dict(sweeps=ids.tolist(), pA=x.tolist(), recorded=y.tolist(), rejected=rejected,
                         predictions={k: p.tolist() for k, p in predictions.items()},
                         mae={k: float(abs(p-y).mean()) for k, p in predictions.items()})

check(len(retained) > 0, "no eligible cells")
loss = {k: np.array([r["mae"][k] for r in retained.values()]) for k in ["fitted","nominal","hinge"]}
diff = {k: estimate(loss["fitted"]-loss[k]) for k in ["nominal","hinge"]}
output = dict(retained=retained, excluded=excluded, mae={k: estimate(v) for k,v in loss.items()},
              differences=diff, advantage=len(retained) >= 4 and all(v[2] < 0 for v in diff.values()))
print(json.dumps(output, indent=2, allow_nan=False))
