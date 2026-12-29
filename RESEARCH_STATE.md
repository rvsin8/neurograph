# NeuroGraph research state · 28 December 2026

**9/10 for research use. NG-Allen-3 closed.** [Report](research/transfer/README.md) · [Viewer](public/transfer.html) · [Study lock](research/transfer/LOCK.sha256) · [Human replication kit](research/replication/README.md).

Carry forward the eight documented points below. The ninth is adequate active stimulus transfer coverage under the specified minimum of eight mice. Ten new donors were committed, two lacked Noise 2, and eight supplied two valid active windows each. The inputs matched exactly within mouse. An independent native reader verified all 16 windows and a separate solver verified 64 predictions, the donor intervals and the failed decision. Nine of ten model criteria failed. Evidence coverage is distinct from model accuracy, statistical power, GPU testing and publication.

Only a dated, independent researcher replication of the two earlier studies with discrepancies addressed can close the last point. The runner, example receipt and automated verification supply no human assessment. No external report received. Ranks 45–54 were untouched in NG-Allen-2 and are now consumed by the distinct NG-Allen-3 authorization. All three studies stay frozen.

## Development follow-up · calibration

[One within-cell experiment](research/calibration/README.md) used 12 previously allocated development mice. The calibrated adaptive model improved count and voltage versus its pooled counterpart. Timing F1 exceeded shifts by 0.004 [−0.024, +0.030]. Four of six gates failed. Keep the predictor experimental. Readiness stays 9/10. The three test cohorts, original circuit and M1 evidence are unchanged.

## Historical checkpoint · NG-Allen-2

**NG-Allen-2 closed with a negative result.** [Report](research/fidelity/NeuroGraph-Joint-Fidelity.pdf) · [Replay and audit history](research/fidelity/README.md) · [Claims](CLAIMS_LEDGER.md) · [Failures](FAILED_HYPOTHESES.md) · [Next action](NEXT_ACTION.md).

The verified main base was 549cec0ad268f0890cfb7eca4ee7b78115a615ae. The separate archived M1 study listed local tip 044bad7174a65ce58d4655006c0ccb6d2b012820. It was examined as an independent synthetic study. No circuit edits or additional grid runs. The versioned protocol at 0bd4ca7 preceded fitting. The evaluation ran from 8ae2f1a and its frozen evidence is at c563738566ab2168ae2902012dfe60230910174d.

| Obligation | Acceptance test | Outcome |
|---|---|---|
| Recover prior evidence | Match simulator thresholds, archived donor metrics and 56 physiological judgments | Recovered. Keep the biological misses. |
| Measure new joint fidelity | Equal budgets, locked sign and absolute criteria, no test optimization | 16 donors, 60 steps and 16 Noise 2 traces. All ten numerical gates missed. |
| Falsify explanations | Reconstruct signals from native files, then scores independently, check phase control | All 44 source files verified after one specimen ID reader correction. All 532 new predictions rescored. Post hoc count floor 125/12. |
| Preserve scope | Keep S1, donor and M1 evidence separate, retain failures | No reference solver or prior result changes. M1 raw archive remains private. |

**Readiness for research use, 8/10.** One point each for a pinned solver, numerical comparisons, archived physiological recount, verified native data, prospective separation, equal budgets, independent score replay and an inspectable reproducibility package. No point for adequately sampled active stimulus transfer or independent human replication. This checklist measures evidence coverage. Biological superiority failed, publication and physical GPU validation remain separate gates.

---

## Historical checkpoint · NG-Allen-1


28 December 2026 · review/allen-donor-pilot · 0.2.0-rc.1 preserved at local
tag 2fbead1. The [GitHub review branch](https://github.com/rvsin8/neurograph/tree/review/allen-donor-pilot)
contains tree-matched snapshots. Main remains at c53cea5. No merge or deployment.

**Closed pilot.** The constrained model improved over the default on all
16 held-out donors and lost to both fitted alternatives on all 16. Its
prespecified joint claim failed. LIF minimized the combined loss but predicted
only 54 events on steps with 919 recorded spikes. The 13 Noise 1 windows
contained no recorded spikes. Do not select a new window, tune on these
donors or expand this pilot.

- [Nine-page study](research/pilot/NeuroGraph-Donor-Study.pdf) · [primary paired figure](research/pilot/figures/paired-effects.pdf) · [traces](research/pilot/figures/traces.pdf)
- [Frozen protocol](research/pilot/PROTOCOL.md) · [cohort](research/pilot/cohort.json) · [choices and source hashes](research/pilot/results/lock.json) · [all estimates](research/pilot/results/report.json)
- [Reproduce](research/pilot/README.md) · [commands, logs and branch history](research/pilot/COMMANDS.md) · [hashes](research/pilot/SHA256SUMS)
- [Milestones](MILESTONES.md) · [limits](LIMITATIONS.md) · [scorecard](SCIENTIFIC_VALIDATION.md) · [review](research/pilot/REVIEW.md)

At the next session, inspect git status, log and refs, then verify the
manifest and run the offline check. A passing replay reports a negative
scientific result. The next measurable task is a fresh researcher-run
replication of the existing protocol and completion of the reviewer
worksheet. Require all source hashes, selections, fitted values, signals,
estimates and decisions to agree. Record any drift before investigating
it. The AI review and local checks do not supply external validation.

## RC1 archive · historical state at 2fbead1

2026-12-28 · Local review branch `research/reference-0.2` · base `c53cea57372d0c026e3c0aa84478c0b53b56eeb0`. No merge, remote publication, institutional approval or independent review.

Start here after checking `git status -sb` and `git log -5 --oneline`. Read [milestones](MILESTONES.md), [open problems](OPEN_PROBLEMS.md) and [scorecard](SCIENTIFIC_VALIDATION.md) before further experiments. At RC1 the proposed next question was whether a delayed readout retains an advantage over direct projections when the stimulus is weaker. Freeze the new protocol before collecting results.

## Evidence index

- [Technical manuscript](research/NeuroGraph.pdf) · [Vector figures](research/figures) · [Code and results](research)
- [Experiment outcomes](EXPERIMENT_LOG.md) · [Prospective protocols](research/protocol.md) · [Literature](LITERATURE_REVIEW.md)
- [Numerics](NUMERICAL_ACCURACY.md) · [Reference checks](SIMULATOR_COMPARISON.md) · [Data provenance](DATASET_PROVENANCE.md)
- [Performance](PERFORMANCE_LEDGER.md) · [Limits](LIMITATIONS.md) · [Review form](REVIEW.md) · [Contributing](CONTRIBUTING.md)

## Reproduce from a clean extraction

Use a fresh directory because reproduction writes generated results. Linux x86-64, Node 24.22.3 with npm 11.19.1, CPython 3.12, a C++ compiler, Make, curl, sha256sum, and internet access for dependencies and NWB files. The JavaScript lockfile pins the install. No service account is needed. Use the Node version in .nvmrc where available.

~~~bash
npm ci
npm run typecheck
npm run lint
npm test -- --maxWorkers=2
npm run validate
npm run report -- --check
npm run build
npx playwright install chromium
npm run test:e2e
npm run measure
~~~

For a minimal numerical check, no build or Python system installation changes are required. Node can run the TypeScript engine directly.

~~~bash
python3.12 -m venv /tmp/neurograph-ref
source /tmp/neurograph-ref/bin/activate
python -m pip install -r research/requirements.txt
bash research/reproduce.sh quick
~~~

For full numerical reproduction, use the same version of Python and a fresh environment. Check the [Allen terms and data restrictions](DATASET_PROVENANCE.md) before downloading the recordings. The two data stages fetch about 362 MB combined. The 100 MB per-file cap excluded one additional specimen. The passive controls and simulation-only stages need no Allen access.

~~~bash
python3.12 -m venv /tmp/neurograph-full
source /tmp/neurograph-full/bin/activate
python -m pip install -r research/full.txt
python -m pip check
bash research/reproduce.sh all
~~~

Individual stages can replace all as the argument. Use quick for Brian2 state, spike times and signed currents, passive for NEST and NEURON, timing for the active NEST triplet, network for ten paired seeds, study for the original fitted response and readout, transfer for other donors, replicate for twelve additional wirings, scale for headless performance, verify for recalculating archived metrics and figures for rebuilding the panels and PDF. The network stage uses a fresh temporary directory and checks 51 input and spike files against SHA-256 digests before compiling Brian2. Different platforms can introduce small floating-point differences. Never update checksums solely to get a pass.

`npm run recordings` separately rebuilds the original literature comparison. Compare docs/validation against the original files. The historical sensitivity study is a separate, slower `npm run sensitivity` command. Only the measurements specified in the log were rerun here. Timing fields, host descriptions, and timing-dependent test logs are not reproducibility targets.

## Explore the application

After building, run `npm start`, then visit http://localhost:3000. Use the experiment tabs to choose a question. Inspect **Method and limits** for the default prediction and window, then set a current or pathway strength, run, repeat with matched noise, and export. Manual interventions can depart from the default hypothesis. Use Simulation to download the run, including the revision and intervention log.

- Search for a population with **/**. Open **Population activity and wiring**. A matrix entry counts structural connections before intervention. Its target button selects a population. Scrub to compare recorded test bins without future spikes.
- In **View → Optical section**, move the z centre to project a 40 µm slab. Save the SVG or select a soma. This view is structural only.
- In **Model → Archived experiments**, switch among donors or wiring seeds. These tables reference source commit 9c2113f, independent of the active session.
- The run export includes both spike trains for retained history. Revision metadata uses the built source commit, a modified marker for tracked build inputs in a working tree, or an explicit unknown fallback. Archives use Git export substitution. Changing an extracted archive does not automatically update that marker.

See [the command record](research/COMMANDS.md) for executed runs, failure paths and environment details.

## RC1 session close

Latest local evidence includes 167 unit tests across 17 files, 25 Chromium cases, an optimized build, type checking, lint, reference checks and byte-identical legacy measurements. See [release instructions](RELEASE.md) and [the internal 74/100 assessment](SCIENTIFIC_VALIDATION.md). This is a local release candidate. The isolated branch and history are retained. External feedback and public hosting are outstanding.
