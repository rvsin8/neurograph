# NG-Allen-1 independent audit freeze

Run `python3 research/audits/ng-allen/manifest/validate.py` from the root.
It rebuilds the inventory in memory, compares bytes and checks the pinned
SHA-256. Stop on mismatch. Run test_manifest.py the same way for the negative test.

Base 0822e8475a6943f48f9db22f4eab0ff5b656b0cf merged PR #2
(study tip fee2d9ae7c73377067492e9f8c89c7091905176b).
The manifest's study revision d52bbd6 introduced the test results.
Source references below are relative to research/pilot at the base.

## Join and population

Use cohort.json selected (PROTOCOL.md 43–68), one specimen and NWB file
per donor. Join commands by numeric (donor, specimen, sweep), never amplitude
or position across files. inputs.py 130–151 uses specimen/sweep within split.
Look up donors[].archive from repository root, decompress JSON, take zero-based
row, then recorded or predictions[model] (models.py 12–13, evaluate.py 89–111,
124–163). The four models apply to every row. Ignore embedded scores until
independent results are fixed. Exclude zero, shifted and reverse controls from
ranking (evaluate.py 51–81). inputs hashes cover exact pilot files including
results/test.json with per-signal little-endian float64 hashes (inputs.py
122–123,165–167). rawSHA256 covers all decompressed bytes including predictions.
NWB digests are provenance only. Native voltage and original files are absent.

Selection and QC follow PROTOCOL.md 79–108 and inputs.py 64–80,104–119,
143–192. Nearest step per band before QC, lowest sweep on ties, first Noise 1,
no replacement, require both polarities. No rejected or excluded entries.
unlisted records absent targets in pA (null means noise), outside both jobs.
The archive cannot establish why those choices were unavailable. Noise clears
the eight-donor gate (evaluate.py 75–94). Count events on all events=true
commands, report by family and overall. Reconstruct primary only on primary=true
(Long Square, 63 across 16 donors). Keep secondary=true Noise 1 separate
(13 across 13). Noise is excluded solely by endpoint from primary.

## Independent outputs

Time zero in seconds is origin_s + onsetIndex/rate_Hz. amplitude is pA
(null for noise). drive is 10,000 successive 0.1 ms means. Use archived
events in ms, never redetect from display bins. inputs.py 94–101 uses
previous sample below −20 mV to current at or above it, including the
pre-onset predecessor, with at least 2 ms between accepted crossings in
[0,1000). cell.ts 52–86 uses Engine firing or exact LIF step firing with
reset hold at right edges (0,1000]. Count list lengths per command and
source, including empty lists as zero. Report raw totals and donor means.
Event definitions differ physically (PROTOCOL.md 166–173).

For each model compute RMSE of the 1,000 paired voltage changes in mV
plus 0.10 times absolute count difference (one second gives Hz).
Recorded bins subtract preceding 100 ms median, predicted bins subtract
own rest and average ten post-step values. Use bins as stored without
realignment. Average commands equally within donor then donors equally
within endpoint (metrics.py 30–67,103–119, PROTOCOL.md 23–40,157–159).
Explicit simulation failure retains loss 1000 with missing components.
Skip null components at each mean and report denominators. Missing arrays
without failure stop verification. No failures here.

Rank four unrounded primary donor means ascending. Report second place
minus fitted lif if lif leads, otherwise best non-lif minus lif and flag
the ranking. Report ties explicitly, resolve display order by model key.
This descriptive margin differs from the original constrained sign gate.
Require exact identities and counts and absolute error ≤1e-9 mV-equivalent
for losses and margins against full precision, allowing float64 reduction
order well below source resolution. Never use tolerance to change ranks.

For the secondary cross-check intersect event and score eligibility with
all four successes and identical onset and duration, separately by family.
Compare native counts to score inputs using each source's own endpoints.
For strictly shared time support also recount on (0,1000) for both sources,
report endpoint removals and paired absolute count errors with the same
donor weighting. Keep this sensitivity out of original losses. No exact
sample alignment is implied. Review the smallest numeric primary eligible
triple with all inputs, (322489543, 324466628, 21), regardless of outcomes.
