# NG-Allen-3 · The same noise twice

**The recordings were substantially more repeatable than the restricted model's predictions were accurate.** Mean spike-timing F1 was **0.741** between two recordings of the same neuron and **0.144** between model and recording. The preregistered joint claim failed. The ≥8 active-donor minimum was met exactly. This is a small, conditional transfer experiment on existing mouse recordings.

[Paired spike viewer](../../public/transfer.html) · [Preregistration](https://github.com/rvsin8/neurograph/commit/5a4ed820cc25af4630801da0aa46b64453b25c6e) · [Acquisition job](https://github.com/rvsin8/neurograph/actions/runs/52418950685) · [Frozen records](https://github.com/rvsin8/neurograph/commit/7ded3fdeb5494f009a108fa26389d718db2c19ba) · [Source terms](../fidelity/NOTICE.md)

## What changed

The second pilot had only one active mouse in its first Noise 2 epoch. The new question was whether step-trained models could reproduce joint voltage and spike responses on a different waveform with repeatable firing. The [protocol](PROTOCOL.md) committed the final ten unused mouse donors from the same catalog to a **separate** experiment before retrieving any of their NWBs. No refits. No model saw test responses, IDs or trial counts. No adaptive corrections, replacements or further sampling. Prior results remain closed.

The first two Noise 2 sweeps were selected by number. Each supplied the first second of its third and strongest 3 s epoch. Ranks 46 and 47 (specimens 475465708 and 470581375) had no Noise 2 sweeps. The other eight each supplied two valid active windows. All eight pairs had exactly equal current arrays within mouse. Repeats were averaged within mouse before inference, giving **eight independent donor units**, not sixteen. Independence across mice is assumed. Unobserved donor selection and command availability can bias generalization.

**Stimulus audit.** The [Allen description](https://brain-map.org/support/documentation/cell-types-database-transcriptomics) referenced in the protocol lists nominal amplitudes of 0.75, 1 and 1.5 times rheobase. Measured epoch means in the actual files were approximately in the ratio **1 to 2 to 3**, for example 35, 70 and 105 pA. The third was always largest. We applied the preregistered current-based selection unchanged. No per-mouse rheobase ratio is asserted. Stimulus intensity can encode cell excitability. Real cells experienced earlier epochs, whereas simulated cells started at rest. Cross-study amplitude, cohort and stimulus differences prevent a causal comparison with NG-Allen-2.

## Results

Each bracket is a 95% donor percentile bootstrap interval (10,000 resamples). The F1 tolerance was ±5 ms. All count errors are absolute events per one-second trial. RMSE compares unmasked 1 ms mean changes in voltage, including spike bins. The first four rows use equal development search budgets and zero new fitting. The last row compares the two recordings directly.

| Comparison | Predicted events / 480 | F1 | F1 minus circular shifts | Count MAE | RMSE, mV |
|---|---:|---:|---:|---:|---:|
| Joint restricted LTS | 192 | .144 [.056, .255] | .006 [−.026, .043] | 18.75 [8.06, 31.75] | 18.47 [14.63, 21.45] |
| Earlier restricted LTS | 222 | .183 [.066, .323] | .027 [−.005, .063] | 16.88 [7.19, 28.25] | 17.70 [14.06, 20.62] |
| Joint LIF | 188 | .186 [.066, .324] | .051 [.007, .104] | 18.25 [9.31, 28.75] | 13.50 [9.56, 17.19] |
| Joint wide LTS | 102 | .102 [.021, .193] | .018 [−.019, .053] | 23.62 [10.94, 39.50] | 14.28 [10.65, 18.13] |
| Recording versus repeat | — | .741 [.592, .884] | — | 1.50 [.50, 2.75] | 7.36 [5.61, 9.14] |

**One of ten criteria passed.** Only the RMSE comparison with earlier restricted LTS met the 1 mV allowance (+0.768 mV). Restricted F1 cleared the 0.05 improvement margin for 1/8 donors against earlier LTS, 1/8 against LIF and 3/8 against wide LTS. The respective exact upper tails were .996, .996 and .855. Seven wins were required against each. Against LIF the mean F1 difference was −.042 [−.124, .041] and the RMSE difference was +4.97 mV [2.08, 8.15]. This does not establish a timing winner. The restricted model missed four active windows entirely. Its F1 at ±1 and ±10 ms was .030 and .209. The shift control preserves counts. It is not a permutation test. Repeat F1 is a descriptive comparator, not a ceiling.

No model execution failed. The wide model exceeded the restricted parameter box on C, f, a and d. The restricted fit stayed in bounds. These checks cannot establish physiology. [Elapsed times](cost.json) ranged from 0.231 to 0.266 s per model including process launch for 16 predictions on a shared CPU runner. No speed ranking, GPU validation, network or disease inference.

## Retrospective falsification

Ranks 50 and 51 received identical processed input. Their counts were 53, 54 and 17, 19 respectively. The restricted model predicted 13 each time. Across all 16 trials there were seven distinct waveforms. For each input group a deterministic predictor with common initial state produces one count. Any median minimizes the group's sum of absolute deviations. Pairing extremes gives the same minimum. The minima sum to 80, or **5.0 per window**, because each mouse contributed exactly two. In contrast to the earlier step cohort, five was attainable in count space, but only at that empirical optimum. The observed 18.75 is far above it. This post hoc bound uses the outcomes, supplies no fitted predictor and does not constrain all richer models.

## Reproduce and inspect

On Linux x86-64 with Node 24.22.3, CPython 3.12.14 and [dependencies](../replication/requirements.txt), run from the project root.

~~~sh
python -m pip install -r research/replication/requirements.txt
bash research/transfer/check.sh
~~~

The offline check binds [the lock](LOCK.sha256), [ten donor IDs](roster.json), [model parameters](../fidelity/models.json), [signals and complete NWB manifest](signals.json.gz), [per-command predictions, donor scores, parameter diagnostics and gates](result.json) and [native extraction receipts](native.json). It tests the production TypeScript solver then [recalculates](recount.py) all 64 predictions with the Python scalar solver, dynamic-programming matching, independent bootstrap checks and enumeration of sign outcomes. [Recount](check.json) and [the interactive figure](../../public/transfer.html) are compared byte for byte. Display rounding does not enter scoring.

For an optional raw audit, read the [Allen terms](../fidelity/NOTICE.md) first. The ten NWBs stay outside Git. Download only the locked file IDs for verification, with the same size limit. The independent reader checks native selections, clocks, units, baseline, signals and events without fitting. Each [receipt](native.json) lists file ID, sweep, onset sample and event count. In a clean checkout with a separate cache run

~~~sh
export NWB_CACHE=/absolute/path/outside/the/repo
(cd research/transfer && python - <<'PY'
from study import D, download
import gzip,json,os,pathlib
for r in json.loads(gzip.decompress((D/'signals.json.gz').read_bytes()))['manifest']:
    download(r,pathlib.Path(os.environ['NWB_CACHE']))
PY
)
python research/transfer/native.py research/transfer/signals.json.gz "$NWB_CACHE" > "$NWB_CACHE/transfer-audit.json"
diff -u research/transfer/native.json "$NWB_CACHE/transfer-audit.json"
~~~

Data derived from the Allen Cell Types Database, Allen Institute for Brain Science. Noncommercial research, no endorsement. Raw-file address format is https://api.brain-map.org/api/v2/well_known_file_download/FILE_ID. The [manifest](signals.json.gz) supplies the specimen, file ID, SHA-256, acquisition metadata and exact windows. Original [launch](https://github.com/rvsin8/neurograph/commit/e645aa79d3160b22d1f3e379ebef879f1fb51d42) pinned the preregistration commit. The one-time workflow was retired. No new acquisition is needed to replay the study. The separate [human replication kit](../replication/README.md) intentionally targets the two earlier studies only.
