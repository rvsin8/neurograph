# RC1 recovery and failure analysis · 28 December 2026

Local tag `v0.2.0-rc.1` and `research/reference-0.2` both resolve to
`2fbead125003905b803d2e965b8ce97e4c33e459`. The five distributed
archive hashes and Git bundle verified. Work continued in a separate review branch.
The original reports, source, data exclusions and outcome remain in place.

## Replay

In a fresh Git archive of that commit, on Linux x86-64, CPython 3.12.14,
`research/full.txt`, Node 24.22.3, `pip check` clean. The two Allen inputs below
point at a local cache of the five original NWBs. To start without a cache,
omit those exports and use the downloads in the RC1 script. For the diagnostic,
retain the four external NWBs in a directory named by ALLEN_DIR.

```sh
export ALLEN_NWB=/tmp/allen.nwb ALLEN_DIR=/tmp/transfer
for f in quick passive timing study transfer verify network; do
  bash research/reproduce.sh "$f" > "../logs/rc1-$f.log" 2>&1 || exit 1
done
# Compare recomputed results to an untouched checkout
diff -qr research/results /workspace/neurograph/research/results
# From this review checkout
(cd research/results && sha256sum -c ../pilot/evidence/rc1-reproduced.sha256)
python research/pilot/rc1_audit.py "$ALLEN_DIR" | diff - research/pilot/results/rc1_audit.json
```

Exit 0, no directory differences. See [hashes](evidence/rc1-reproduced.sha256),
[equation checks](evidence/rc1-quick.txt), [passive](evidence/rc1-passive.txt),
[timing](evidence/rc1-timing.txt), [network](evidence/rc1-network.txt) and
[rescoring](evidence/rc1-verify.txt). Study and transfer stdout are identical
to their original JSON. This replay regenerated the 10-seed Brian network
comparison, the original readout (wiring 7, lesion stream 111, paired seeds
1–80) and biological results (original 5,000-draw bootstrap seed 7). It
rescored the 12 additional archived wiring arrays. It did not regenerate
those arrays, benchmark costs or the site's entire historical evidence suite.
See [original data provenance](../../DATASET_PROVENANCE.md) and [protocol](../protocol.md).

## Diagnostic, after seeing the outcome

A gain of 1.30 learned on one cell increased external MAE by 2.232 Hz
(95% paired percentile interval −2.976 to 8.525) relative to nominal.
The [diagnostic](results/rc1_audit.json) rechecks all 67 included counts
and scans the remaining Long Square sweeps only to explain the failure.

|Specimen|Lowest tested current with any detected spike, pA|Fitted − nominal MAE, Hz|Mean difference omitting this donor, Hz|
|---|---:|---:|---:|
|313862134|110|−4.053|4.327|
|313862274|90|−1.900|3.610|
|322500634|110|2.882|2.016|
|323452196|270|12.000|−1.023|

The last cell had no detected spikes in the original range but did fire above
it. Its original 11 commands gave 25.27 versus 13.27 Hz error. Removing it
would reverse the mean sign, which shows instability and does not justify
removal. The minimum spiking command is not a precise rheobase estimate.
Command availability, cell variation and detector behavior may all contribute.
Gain can move an input curve in the wrong direction for a high-threshold
cell. No new fit or rule was scored on these donors.
