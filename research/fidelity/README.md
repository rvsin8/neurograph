# NG-Allen-2 · Joint response fidelity

[Four-page paper](NeuroGraph-Joint-Fidelity.pdf) · [Interactive evidence](../../public/fidelity.html) · [Protocol](PROTOCOL.md) · [Frozen results](result.json) · [Signals](signals.json.gz) · [Count bound](check.json) · [Data notice](NOTICE.md)

**Negative result.** The new restricted model failed every numerical criterion. Its active timing F1 was 0.118 versus 0.130 under a timing shift. A retrospective lower bound shows why a deterministic model with exactly these inputs could never meet the count requirement. This finite-sample limitation does not explain away poor voltage or timing.

## Offline replication

Use the repository archive or a clean clone on Linux x86-64, Node 24.22.3 and CPython 3.12.14. Run from the root. Both independent numerical checks and model inference work without original NWBs, network access or npm after dependencies are installed.

~~~sh
python3.12 -m venv ../ng-review
. ../ng-review/bin/activate
python -m pip install numpy==2.5.5 h5py==3.16.0
bash research/fidelity/reproduce.sh check
bash research/pilot/reproduce.sh check
~~~

Exit 0 means the negative conclusions reproduced. Expect 532 predictions in the new cohort, 304 model predictions plus 13 reversed drives in the earlier cohort, and a count MAE floor of 125/12. The [scalar Python reference](scalar.py) uses separate state updates, dynamic-programming coincidence counts and a separate [donor analysis](verify.py). It compares every new command metric, every donor mean, paired intervals and exact tails. [Archive audit](audit_archive.py) also checks every old modeled voltage and event, 56 original physiology verdicts and four earlier transfer cells. The original study's own verifier covers all 456 old model and control scores.

The original NG-Allen-1 whole-tree manifest predates main's evidence console. Already at base 549cec0 the README, layout and ModelPanel differed. We retain the original manifest. The offline check verifies its scientific paths and a separate [new manifest](SHA256SUMS). Reproduce the historic distribution from the [original submission](../pilot/COMMANDS.md).

## Rebuild figures and inspect individual commands

Open `public/fidelity.html` locally or follow the link in the Model panel. All 76 dropdown entries pair a donor, current, specimen and sweep. Silent records show no timing score. The interactive raster is computed by [render.py](render.py) using the scalar implementation and archived commands. Display rounding never enters analysis. `bash research/fidelity/reproduce.sh render` rebuilds the dashboard and both SVGs and checks their bytes. For PDF export install Playwright 1.62.0 and Chromium and run `python research/fidelity/print_report.py`, optionally setting CHROMIUM_PATH. Run PDF export on a copy because timestamps and fonts affect PDF hashes.

| Display | Scoring inputs | Machine-readable calculation |
|---|---|---|
| [Counts under identical current](counts.svg) | [16 native-derived steps at +150 pA](signals.json.gz) | [rows with pA = 150](result.json) |
| [Active F1 and shifts](timing.svg) | [All 60 steps](signals.json.gz) | [steps.summary and steps.donors](result.json) |
| [Interactive event raster](../../public/fidelity.html) | [Recorded events and drives](signals.json.gz), [parameters](models.json) | [Scalar integrator](scalar.py), [all sweep scores](result.json) |
| Post hoc count bound | [Identical sampled commands and recorded events](signals.json.gz) | [Exact contributions](check.json), [gap proof](NeuroGraph-Joint-Fidelity.pdf) |

Decompress the JSON with gzip. The manifest lists Allen specimen, donor, file, source bytes and SHA-256, IVSCC version, sweep selection, baseline, onset, sample rate and all signal hashes. Each entry in signals carries the 0.1 ms command in pA, baseline-subtracted 1 ms voltage in mV and crossing times in ms. Fetch an original via `https://api.brain-map.org/api/v2/well_known_file_download/{file}`. Never replace a failed donor. [Allen sources and terms](NOTICE.md). No original NWB files are distributed.

## Optional independent checks

- For new and earlier native extraction only, set NWB_CACHE to an absolute directory outside the repo with 3 GB free. Run `bash research/fidelity/reproduce.sh native`. The second extractor reconstructs onset from byte runs, squares and Noise 2 selection, units, baseline and events without simulating. It targets these IVSCC 1.0 files. Development-only replication with `bash research/fidelity/reproduce.sh development` additionally refits the original 12 development donors against the new objective and checks the full proposal ledger. The fixed evaluation set never enters training.
- Run simulator checks on a **disposable checkout** because reference scripts write files. Install `python -m pip install -r research/full.txt`, then run `for s in quick passive timing network verify; do bash research/reproduce.sh "$s" || exit 1; done`. Run `npm ci && npm run recordings && git diff --exit-code docs/validation` for a fresh circuit measurement. Do not infer GPU performance from CPU or SwiftShader results.
- If authorized to use the private original NeuroGraph-M1-Study.zip, set M1_ARCHIVE to its absolute path and run `bash research/fidelity/reproduce.sh m1`. This reads the 48 compressed raster files without executing the archive or launching a sweep. [Recount](m1.json) covers 9,504 runs, 41,826,707 events including settling and masked slots, and 588 wiring decisions. Primary spontaneous and evoked L5E changes were −0.335 and −0.603 Hz. All 2,352 blocked pairs matched by construction. Zero of 49 grid settings passed jointly. The private original, hash c17f877d780609f5128153649c00cbb934503d81ddde6d396a400c5fe1add4e1, is required for that optional check. This is synthetic evidence only.

## Audit trail

| Stage | Immutable record |
|---|---|
| Starting main, no M1 worktree in the shared workspace | [549cec0](https://github.com/rvsin8/neurograph/commit/549cec0ad268f0890cfb7eca4ee7b78115a615ae) |
| Fresh Brian2 network and numerical controls | [51 exports and 10 seeds](https://github.com/rvsin8/neurograph/actions/runs/52411455852) · [Brian2, NEST, NEURON, old pilot](https://github.com/rvsin8/neurograph/actions/runs/52411455757) |
| Original development signals only | [45 commands recovered](https://github.com/rvsin8/neurograph/actions/runs/52411632235) |
| Design before any new fitting | [0bd4ca7](https://github.com/rvsin8/neurograph/commit/0bd4ca78abfd5c4d072deb574a93a721cfcb2296) |
| One training pass | [5bf9ca1](https://github.com/rvsin8/neurograph/actions/runs/52412230520) · [128+8 per arm](fit.json.gz) · [wall times](cost.json) |
| Evaluation and model lock before fresh acquisition | [8ae2f1a](https://github.com/rvsin8/neurograph/commit/8ae2f1acf8a6d04b493508f53e149ae62306797d) · [digests](lock.json) |
| One test pass | [Clean runner at sealed commit](https://github.com/rvsin8/neurograph/actions/runs/52412537284) · [all outcomes](https://github.com/rvsin8/neurograph/commit/c563738566ab2168ae2902012dfe60230910174d) · [test times](test_cost.json) |
| Independent native verification | [ID type mismatch](https://github.com/rvsin8/neurograph/actions/runs/52413327355) · [corrected verification of 44 files](https://github.com/rvsin8/neurograph/actions/runs/52413513205) |

The native audit first compared a stored specimen scalar with an integer without decoding it. The independent reader now uses the same integer representation as the source manifest. No data, parameters or scoring rules changed. A separate document pass kept the generalization paragraph on the same page. No outcome-driven rerun. Temporary one-shot workflows are retained at their historical commits only. Standard CI performs offline checks.

The first 96 proposals matched across old and new objectives for each architecture. The last 32 differed for restricted LTS because the training winner changed. Both LIF and wide LTS retained their proposal grids. This comparison includes adaptive search consequences. Four failed LIF development traces received the fixed penalty. No finalist failed. The 16 Noise 2 windows contain one active mouse. Its machine-generated interval is degenerate and has no inferential interpretation.
