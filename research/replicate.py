"""Re-run paired readouts over alternative wirings, including direct-only."""
import json
import subprocess
import numpy as np
from analyze import decoder, estimate, results

runs = {}
for seed in range(8, 20):
    path = results / f"wiring-{seed}.json"
    path.write_bytes(subprocess.check_output(["node", "research/study.ts", "--wiring", str(seed)]))
    runs[seed] = {k: v[0] for k, v in decoder(path, True).items()}
    print(seed, runs[seed]["intact_minus_direct"], flush=True)

summary = {k: estimate(np.array([run[k] for run in runs.values()])) for k in runs[8]}
(results/"replication.json").write_text(json.dumps(dict(runs=runs, summary=summary), indent=2)+"\n")
