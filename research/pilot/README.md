# NG-Allen-1 · Prediction across mouse donors

**The constrained fit failed the prespecified test.** On 63 Long Square
commands from 16 new donors, its mean loss was lower than the original
model's and higher than either fitted alternative's. The original parameters
already satisfy the restrictions. Comparison with the wide fit tests the
restriction and search strategy together.

[Study PDF](NeuroGraph-Donor-Study.pdf) · [Protocol](PROTOCOL.md) ·
[Data provenance](../../DATASET_PROVENANCE.md) · [Commands and logs](COMMANDS.md) ·
[Review worksheet](REVIEW.md) · [RC1 failure analysis](RC1.md)

|Population model|Mean loss [95% donor interval]|Voltage RMSE, mV|Rate MAE, Hz|Active F1|Spikes|
|---|---:|---:|---:|---:|---:|
|Original LTS|18.330 [16.217, 20.666]|17.143|11.875|0.177|771|
|Constrained LTS|15.521 [13.677, 17.527]|14.314|12.068|0.134|467|
|Fitted LIF|11.069 [9.218, 13.036]|9.655|14.141|0.015|54|
|Wide LTS|12.620 [10.680, 14.636]|11.278|13.417|0.030|122|

LTS means low-threshold spiking and LIF means leaky integrate-and-fire.
The primary loss in mV-equivalent adds voltage RMSE and 0.10 mV per Hz of
absolute rate error. Donors have equal weight. Spike totals are unweighted.
Fitted LIF scored lowest but emitted 54 spikes on commands with 919 recorded
events. The active F1 calculation uses the 33 commands with recorded spikes
from 15 donors. The original model had the lowest descriptive rate error.
All 13 selected Noise 1 windows lacked detected spikes. Spiking under
fluctuating drive remains untested on active recordings.

[![Paired losses for each donor](figures/paired-effects.png)](figures/paired-effects.pdf)

Each mark compares the same animal across two models. The green dashed
line is the required 0.5 margin. The restricted model cleared it for 16 of
16 animals against the original model and zero against either fitted
alternative. The design required at least 12 wins **against each** plus
mean, control and completion checks. These are one-sided tests. Failure
does not establish equivalence. See [all contrasts](results/report.json),
[component errors](figures/components.pdf) and [example traces](figures/traces.pdf).

## Fast path from a clean source directory

Run from the repository root. The recorded environment was Linux x86-64,
Node 24.22.3 and CPython 3.12.14. Use an LF checkout. No private service,
browser, compiler, npm dependencies or raw recordings are needed for the
offline pilot check after installing these Python wheels.

~~~sh
sha256sum -c --quiet research/pilot/SHA256SUMS
node --version
python3.12 -m venv ../ng-allen-venv
. ../ng-allen-venv/bin/activate
python -m pip install numpy==2.5.5 h5py==3.16.0
bash research/pilot/reproduce.sh check
~~~

The correct exit code is 0 and the expected decision is
`Primary joint superiority: False`. It tests split isolation and failure handling, verifies the original
source lock, re-scores all 456 model and control records, checks the statistics
by a second method, and replays all 304 model predictions and 13 reversed
inputs from the saved 0.1 ms commands. No fitting occurs. Compare the
[offline log](evidence/offline.txt) and [minimal environment run](evidence/minimal.txt). Failure to establish superiority is
the scientific result.

## Full reproduction and inspection

The pinned [Python environment](../full.txt) includes plotting tools
and the Brian2, NEURON and NEST reference dependencies. On Linux x86-64
with the environment above active, run

~~~sh
python -m pip install -r research/full.txt
python -m pip check
bash research/pilot/reproduce.sh render
sha256sum -c --quiet research/pilot/SHA256SUMS
~~~

Render rewrites the two CSVs, UI summary, figures and companion paper in
place using archived outputs. Work on a copy. The manifest covers tracked
files except itself and the revision-substituted next.config.ts. Compare
scientific arrays first if a different font, PDF library or platform gives
different graphics bytes. See [RC1 replay](RC1.md) to recover the earlier
biological and numerical comparisons.

**Optional raw replay.** Review [Allen terms and attribution](../../public/pilot/NOTICE.txt)
first. With curl and approximately 2 GB free for an external cache, set

~~~sh
export PILOT_CACHE="$HOME/.cache/neurograph/NG-Allen-1"
bash research/pilot/reproduce.sh raw
~~~

This downloads 28 original NWB files if absent (1,558,328,346 bytes in
this run). It verifies hashed files and preprocessed signals, reproduces the
frozen fitting ledger on the 12 development donors and compares the 16
test donors' predictions, controls and aggregates to the release. A different
source file, fitted vector or prediction stops verification. Keep an intact
copy of the evidence. Do not relabel donors or replace a failed download.
The final independent extraction checks native sweep selection, timing,
QC, baseline, protocol version and signal hashes. To perform only this last
audit with an existing cache and no fitting or network access, run

~~~sh
python research/pilot/independent_check.py "$PILOT_CACHE"
~~~

**Browser.** Use npm 11.19.1 with Node 24.22.3.

~~~sh
npm ci
npm run build
npm start
~~~

Visit [localhost](http://localhost:3000), open **Model → Inspect held-out
traces**, select a donor and command, then switch between model predictions.
Use the 1 s, 250 ms and 50 ms ranges or move the time cursor with the
keyboard. Choose **Model losses** for the group means or **Paired
differences** for the effects. **Save sweep JSON** includes the inputs,
measured and simulated events, parameters, source identifiers and hashes.
The inspector requires Web Crypto on localhost or HTTPS. It reads
verified archived traces and leaves the live 94-cell circuit untouched. [Desktop capture](evidence/inspector-1440.png) ·
[Phone capture](evidence/inspector-390.png).

## Audit trail

|Question|Source|
|---|---|
|What was fixed before acquisition?|[Published protocol](https://github.com/rvsin8/neurograph/blob/ac4b2edb1cdf7a9dd472144ad7dd0ce15b439a2c/research/pilot/PROTOCOL.md), [eligible frame and split](cohort.json), [power](power.json)|
|Which bytes and commands were used?|[Development](results/development.json) and [test](results/test.json) manifests. Use the file identifier in the Allen well_known_file_download endpoint.|
|What was selected before test access?|[Published lock](https://github.com/rvsin8/neurograph/blob/ce4cab3766bb4fae3c9822c70c26ac247996401b/research/pilot/results/lock.json), [all proposals and penalties](results/fit.json), [fit times](evidence/fit.txt)|
|Where are the individual results?|[Sweep CSV](results/sweeps.csv), [donor CSV](results/donors.csv), [full precision scores](results/scores.json), [paired results](results/report.json), [elapsed times](evidence/evaluation.txt)|
|Where are the waveforms?|[Trace index](results/trace-index.json) and [per-donor gzip JSON](../../public/pilot). Original NWBs remain at Allen.|
|What generated the estimates?|[Inputs](inputs.py), [solvers](cell.ts), [search](models.py), [fitting](fit.py), [test execution](evaluate.py), [statistics](metrics.py), [second implementation](independent_check.py)|
|How were the results displayed?|[Export](export.py), [figures](figures.py), [paper](paper.py), [inspector](../../src/ui/heldout)|
|How can I verify the history?|[Public checkpoints and matching tree IDs](COMMANDS.md), [SHA-256 manifest](SHA256SUMS)|

Each record in a decompressed donor file corresponds to one selected command.
The key is specimen plus sweep. The drive field has 10,000 pA values and
current has 1,000 display means. Voltage arrays hold 1,000 baseline-relative
mV values. Events are ms from command onset. The shifted-command control
is reconstructed using shiftedFrom in scores.json. The zero control has
no events and zero voltage change. Empty CSV component fields mean undefined
or inapplicable. They do not stand for zero.

This is one bounded, preregistered-in-Git pilot. Its bootstrap intervals
condition on the realized split and fit. The donor sampling assumptions,
parameter restrictions and score trade-off are open to review. The work
has received internal AI review only. **No external peer review or clinical
validity is claimed.**

## Build a review copy

After a clean checkout, verification and production build at the same
commit, run `python research/pilot/package.py /tmp/NG-Allen-1-release`.
Choose a new output directory outside the checkout. The script checks
the embedded revision and source manifest, bundles the static lab, full
source, figures, tables and derived traces, copies both PDFs and creates an outer checksum
file. No external publication is performed. See [the history map](COMMANDS.md)
for the original local and public commit IDs.
