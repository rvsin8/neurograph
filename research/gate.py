import json
from pathlib import Path

r = json.loads(Path("research/results/network.json").read_text())
rates = r["rates"]
delta = max(abs(row["engine"] - row["brian2"]) for row in rates.values())
corr = r["cellCorrelation"]
print(f"Max rate error {delta:.6f} Hz, cell correlation {corr:.6f}")
if not (len(rates) == 8 and r["seeds"] == 10 and r["circuit"] == 7 and
        r["seconds"] == 4 and delta <= 0.5 and 0.98 <= corr <= 1):
    raise SystemExit("Circuit comparison failed")
