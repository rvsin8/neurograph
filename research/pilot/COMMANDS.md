# Execution record · NG-Allen-1 · 28 December 2026 UTC

## Identity and ordering

Started from the verified local tag v0.2.0-rc.1 on research/reference-0.2.
All work is on review/allen-donor-pilot. No change to main, no merge,
no deployment. The shell had read-only Git transport. The authorized
GitHub connector published successive tree snapshots to the review branch.
Its commit authorship metadata and grouping differ from local Git history.
For each row the entire Git tree ID is identical across the two histories.
The distribution bundle preserves the local commits and original tag.

|State|Local commit|GitHub commit|Shared Git tree|
|---|---|---|---|
|RC1|2fbead1|[6b19b36](https://github.com/rvsin8/neurograph/commit/6b19b368b610d3015a9a24ebbc4dec6dd371d4c7)|780245f37ca83f02e0a6038a266974366dce2413|
|RC1 audit and preregistration, before new files|08f24d3|[ac4b2ed](https://github.com/rvsin8/neurograph/commit/ac4b2edb1cdf7a9dd472144ad7dd0ce15b439a2c)|5a306193e84cb94eb231377b85375695fd1a271e|
|Development fit and analysis lock, before test files|1e7f2f5|[ce4cab3](https://github.com/rvsin8/neurograph/commit/ce4cab3766bb4fae3c9822c70c26ac247996401b)|516a5f07c5df8d0050bb0dd66619cba20968b07a|
|Single test pass, all outcomes|580023d|[d52bbd6](https://github.com/rvsin8/neurograph/commit/d52bbd6c8e484759bcc252dcd8b784422a77d04d)|cc083fefc0e1b586b4c57f24414a80011569852a|
|Inspector and plots|0988be0|[ba46320](https://github.com/rvsin8/neurograph/commit/ba4632076b5d3e60a4780242295d0f83d5fd6ec6)|bd313b9d98bde82ad8c2c3973679ee607c43db10|

The public history records the order of the commitments. It is not a
third-party blinding service. Check the important artifacts in a full clone.

~~~sh
git show ac4b2ed:research/pilot/PROTOCOL.md | sha256sum
git show ce4cab3:research/pilot/results/lock.json | sha256sum
git show d52bbd6:research/pilot/results/report.json | sha256sum
git diff --exit-code 6b19b36 HEAD -- src/sim research/results
sha256sum -c --quiet research/pilot/SHA256SUMS
~~~

Expected SHA-256, in the same order

~~~
cf27786b245dbda56af3913c3cdff8c972dfa64ceb1d414f8d79f1559ff0fea8
57f5711fbc0246d72fffe78598ffbf3f104ae53911a36a76ce76deff978bb6ab
331db37a95712f860f2b51f124304dcff8d7719c96a6be43c743e37bf31d6f01
~~~

## Discovery and execution

Linux x86-64, AMD EPYC 9V74, quota of four CPUs, 16 GiB memory. Node
24.22.3, npm 11.19.1, CPython 3.12.14, [Python lock](../full.txt) and
[npm lock](../../package-lock.json). The reference environment passed
pip check. See [RC1.md](RC1.md) for the original archive replay, seeds,
file hashes and comparison outputs.

The following records the stages used to produce this study. **For an
independent replay of the published results, use [README.md](README.md).**
The acquisition and first-run commands below are intentionally guarded.
Do not erase evidence to make them run a second time.

~~~sh
export PILOT_CACHE=/workspace/scratch/ngpilot/cache
python research/pilot/cohort.py power | diff - research/pilot/power.json
python research/pilot/development.py "$PILOT_CACHE"
python -m unittest discover -s research/pilot -v
npm test -- tests/unit/pilot.test.ts
time python research/pilot/fit.py "$PILOT_CACHE"
# The code, ledger and lock were committed and published here.
time python research/pilot/evaluate.py "$PILOT_CACHE"
python research/pilot/independent_check.py "$PILOT_CACHE"
~~~

The [identifier projection](cohort.py) can be audited with
`python research/pilot/cohort.py > /tmp/allen-catalog-recheck.json`.
Compare with the frozen [cohort](cohort.json) and stop on a mismatch.
This optional metadata query depends on a mutable service. It is not needed
for reproduction from the frozen allocation. No response values enter the
rank key ng-allen-v1/{donor}. Proposals use PCG64 2417. Paired percentiles
use PCG64 7331 with 10,000 draws, reset per vector. The simulations have no
noise source. No model fit or test set was expanded after the decision.

|Recorded stage|Outcome|
|---|---|
|[Development acquisition](evidence/acquisition-development.txt)|8 train and 4 validation donors, 45 selected steps|
|[Before fitting](evidence/prefit-tests.txt)|19 Python and 4 TypeScript tests passed|
|[Fitting](evidence/fit.txt)|3 × 128 candidates, 8 shortlisted per fit, 3,960 attempted commands per fit. IDs 109, 113, 106 selected|
|[Evaluation](evidence/evaluation.txt)|16 test donors, 63 primary and 13 secondary commands. Original gate passed, LIF and wide gates failed, control and completion gates passed|
|[First software cross-check](evidence/independent.txt)|456 scores, both sets of paired estimates and the native signals at manifest-selected indices matched|
|[Second native extraction](evidence/reselection.txt)|A new extractor selected all 121 sweeps from command headers, reproduced all 121 onsets and verified QC, signal and event hashes without fitting|
|[Offline verification](evidence/offline.txt)|21 Python tests after adding the extraction controls. All 304 model and 13 reversed-drive predictions identical at every stored bin and event|

## Software and presentation checks

~~~sh
npm ci
bash research/pilot/reproduce.sh check
bash research/pilot/reproduce.sh render
npm run typecheck
npm run lint
npm test -- --maxWorkers=2
npm run report -- --check
npm run build
npm run test:e2e -- -g held-out
node research/pilot/gallery.ts
npm run test:e2e
~~~

[Core checks](evidence/core-checks.txt) passed type checking, lint, all
171 tests in 18 files and both legacy publication checks. [Production
build and browser inspection](evidence/inspector.txt) passed three targeted
tests and recorded no horizontal overflow or browser errors at the two
viewports. [All 28 browser tests](evidence/browser.txt) passed in Chromium
on desktop and mobile layouts. See [render log](evidence/render.txt).
Only the final test logs are acceptance evidence. The [hosted numerical
workflow](https://github.com/rvsin8/neurograph/actions/runs/52210327781)
also ran the offline study check at ba46320. The broader engineering
workflow runs on pull requests and main. Its local checks do not certify a hosted run.

## Investigated issues

- The first synthetic contaminated-baseline fixture placed its excursion
  inside the onset search. Corrected the fixture before fitting. Details
  and the other pre-fit clarifications are in [REVIEW.md](REVIEW.md).
- The external time executable was unavailable. Using the shell time
  keyword started the actual fit. No duplicate search was launched.
- Four LIF candidates failed the voltage guard on the negative step.
  Each failure remains in [fit.json](results/fit.json) with the frozen
  penalty. See page 8 of the [paper](NeuroGraph-Donor-Study.pdf).
- An initial lint warning revealed stale dependencies in the chart code.
  The first browser test loader required an explicit JSON import attribute.
  A later Escape test caught a global shortcut closing the underlying panel
  while a donor was loading. The final inspector isolates dialog keys and
  restores focus. Targeted and full suites subsequently passed.
- The first manuscript layout juxtaposed two differential equations with
  a dot. The review correction separated them, clarified the test and
  preserved every estimate and model. No result-based rule change was made.
- Git push from this shell lacked credentials. The GitHub connector
  advanced only the review ref with expected-parent checks. Confirm each
  checkpoint using the tree IDs above.

A second selection implementation and offline predictor replay verify the
released study without repeating the search. The original first-run fit
was performed once. An external clean-environment refit and human review
are still pending.

## Integrity and distribution checks

The [fast-path run](evidence/minimal.txt) used a fresh CPython 3.12.14
environment with only NumPy 2.5.5, h5py 3.16.0 and Node 24.22.3.
The [offline command](evidence/offline.txt) also re-exports the inspector
summary and CSV tables to a temporary directory for byte comparison.
The [additional browser check](evidence/integrity.txt) passed type checking,
lint, the production build and four targeted browser cases, including the
absence of Web Crypto. The inspector now refuses to display unverified
traces in that environment. Use localhost or HTTPS.

To make a review package from a clean Git checkout after building at HEAD,
run `python research/pilot/package.py /tmp/NG-Allen-1-release` with a new
destination. The script verifies the source manifest, embedded build revision,
browser data and ZIP contents. It generates the source, static lab, figures
and data, both manuscripts, inspector captures and an outer SHA-256 manifest.
The supplemental Git history bundle in the original distribution also
carries the local RC1 tag and working history. New packages built from the
public snapshot alone will not contain those original local commit objects.

The first clean-source extraction at local 1af5805 reproduced all model
outputs but reported one checksum mismatch for the manuscript after
rendering. PDF object inspection located absolute-path-dependent image
identifiers on pages 5–7. The extracted text and figure files were unchanged.
Passing ReportLab an ImageReader now keys the figures by content. Rendering
from two paths produced identical PDF bytes and identical extracted text.
The workflow regenerates the paper, plots and tables in its own checkout
and checks the tracked bytes. The PDF has deterministic metadata dates.
The study date and revision history are documented in the text and Git.

## Clean-copy checks

At d1d41d2 the following check passed, including the manuscript hash
`1cebfd0b45bfd09ee07d19418c7ab1cf1b57611642c0f4bc4463a3036450e0e3`.
Use the locked environment and run the block from a Git clone. The Git
archive transformation of next.config.ts is intentional.

~~~sh
set -eu
work=$(mktemp -d)
git archive --format=zip --output="$work/check.zip" HEAD
unzip -q "$work/check.zip" -d "$work/copy"
(
  cd "$work/copy"
  sha256sum --check --quiet research/pilot/SHA256SUMS
  bash research/pilot/reproduce.sh render
  sha256sum --check --quiet research/pilot/SHA256SUMS
)
~~~

In the extracted copy only, we also [checked seven rejection paths](evidence/drift.txt).
The tests append one newline to a single file and restore it in a finally
block. No native data or model parameters are changed. The complete hash
check passed after restoration.

~~~sh
(
  cd "$work/copy"
  PYTHONPATH=research/pilot python - <<'PY'
from pathlib import Path
from export import check_exports
from fit import verify_lock
from evaluate import verify_archive
cases = [
    ('research/pilot/results/inspector.json', check_exports, 'generated export differs'),
    ('research/pilot/results/donors.csv', check_exports, 'generated export differs'),
    ('research/pilot/results/sweeps.csv', check_exports, 'generated export differs'),
    ('research/pilot/PROTOCOL.md', verify_lock, 'lock drift'),
    ('src/sim/engine.ts', verify_lock, 'lock drift'),
    ('research/pilot/results/fit.json', verify_lock, 'lock drift'),
    ('research/pilot/results/report.json', verify_archive, 'archive mismatch'),
]
for name, verify, reason in cases:
    p = Path(name)
    old = p.read_bytes()
    try:
        p.write_bytes(old + b'\n')
        verify()
        raise AssertionError('did not reject drift in '+name)
    except ValueError as exc:
        if reason not in str(exc):
            raise
        print('Expected rejection for', name, '-', exc)
    finally:
        p.write_bytes(old)
PY
  sha256sum --check --quiet research/pilot/SHA256SUMS
)
~~~

## Final application checks

All [29 Chromium tests](evidence/verified-browser.txt) passed in 5.4 min
after the Web Crypto guard was added. A [clean install](evidence/clean-app.txt)
also passed the four commands following installation below. npm warned
that the pinned ESLint 9.39.5 is out of support. The dependency was retained
for baseline reproducibility. No application source changed after these checks.

~~~sh
npm ci --prefer-offline --no-fund --no-audit
npm run typecheck
npm run lint
npm test -- --maxWorkers=1
npm run report -- --check
npm run build
npm run test:e2e
~~~

The frozen evidence remained unchanged. The following diffs are empty
when the GitHub history is available.

~~~sh
git diff --exit-code 6b19b36 HEAD -- src/sim research/results research/NeuroGraph.pdf
git diff --exit-code ce4cab3 HEAD -- research/pilot/PROTOCOL.md research/pilot/results/lock.json research/pilot/results/fit.json
git diff --exit-code d52bbd6 HEAD -- research/pilot/results/test.json research/pilot/results/report.json research/pilot/results/scores.json research/pilot/results/trace-index.json 'public/pilot/*.json.gz'
~~~
