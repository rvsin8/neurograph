# Independent replay of two frozen Allen studies

**For a researcher working independently.** The question is whether the recorded
commands, frozen models and donor-level analysis reproduce both negative results.
A successful run verifies a computation. Only the reviewer can describe their
independence, what they actually checked and which conclusions they accept.

The source is [NeuroGraph at 5287ee0](https://github.com/rvsin8/neurograph/tree/5287ee0fa3f7949df34c42ebfff9d1b2e30dd51a).
This kit is a separate overlay for that exact tree. It covers NG-Allen-1 and
NG-Allen-2 only. The archive contains mouse electrophysiology derivatives.
Read [the first notice](../../public/pilot/NOTICE.txt) and [the second notice](../fidelity/NOTICE.md)
before using the data.

## Run from an extracted bundle

Use a clean Linux x86-64 machine with Bash, GNU coreutils, grep and diff.
Activate a matching environment with a `python` executable. The two supported
combinations both require NumPy 2.5.5 and h5py 3.16.0.

| Profile | CPython | Node | Use |
|---|---|---|---|
| Default reference | 3.12.14 | 24.22.3 | Matches the original analysis environment |
| Explicit alternate | 3.12.16 | 24.24.0 | Tests portability across these versions |

With Python and Node installed, create an environment **outside** the
project. From its root, where `research/` and `src/` are siblings, run

~~~sh
python3.12 -m venv ../allen-review-env
. ../allen-review-env/bin/activate
python -m pip install -r research/replication/requirements.txt
~~~

After installation the default check works offline. No npm install, access
token, original NWB files, fitting, browser or GPU is needed. With the reference
pair run

~~~sh
python research/replication/run.py
~~~

With the alternate pair use `python research/replication/run.py --runtime alternate`
instead. The alternate profile labels its receipt and enforces both alternate
versions. Do not change version checks or expected outputs to obtain a pass.

The runner prints a new sibling directory named `allen-receipt-…`. To specify
a different **new** directory outside the project, add `--out ../my-new-receipt`.
Record the process exit code. Verify the receipt with `sha256sum -c SHA256SUMS`
inside that directory. Retain all three files. Review logs for local paths
before sharing. Complete a separate copy of [REPORT.md](REPORT.md) in your own
words. The runner never submits results.

## Reading the receipt

Require exit 0, a final `MATCH`, and a complete `receipt.json` with the expected
profile and stages. The file binds `run.log` to its SHA-256, records the runner
digest, UTC times, environment, stage exit codes, check scope and both decisions.
A missing receipt, a nonzero exit or an `INCOMPLETE` requires investigation.
Keep the failed receipt. Use a fresh directory for any corrected run. Compare the
first differing file or command before attributing a problem to a scientific result.

| Check | Expected evidence |
|---|---|
| [First study](../pilot/PROTOCOL.md) | 21 tests, 456 model and control scores, 304 model predictions and 13 reversed drives. Joint superiority false across 16 step donors. |
| [Second study](../fidelity/PROTOCOL.md) | 6 tests, 532 predictions, 60 steps from 16 donors and 14 active donors. All 10 joint criteria fail. |
| [Independent scalar calculation](../fidelity/verify.py) | Voltage and event scores, donor resampling and exact sign tails agree. Count error floor 125/12 spikes per step. |
| [Source integrity](frozen.sha256) | 411 source files verified before and after replay, including both archived locks and result arrays. |

The count floor is retrospective. It applies to these 60 commands, the fixed
initial state, donor weighting and a deterministic predictor of one current
waveform at a time. Voltage fidelity and spike timing remain separate questions.
Only one Noise 2 donor fired. Its machine interval cannot support inference.
The checks reuse published scripts and include an independent algorithm in
the repository. They do not establish biological validity, replicate a wet-lab
experiment, measure physical GPU performance or constitute human review.

## Verify against an independent checkout

Keep the kit in its extracted directory. If GitHub is available, from the
bundle root create a **separate** checkout and point the same runner at it.

~~~sh
git clone --no-checkout https://github.com/rvsin8/neurograph.git ../allen-frozen
git -C ../allen-frozen -c core.autocrlf=false checkout --detach 5287ee0fa3f7949df34c42ebfff9d1b2e30dd51a
python research/replication/run.py --source ../allen-frozen
~~~

A Git checkout must have the exact HEAD above. A tar or ZIP source is checked
by content. The manifest pins every exported file from `git archive` at this
commit. The single alternative hash allowed is the unexpanded revision in
`next.config.ts` specified by `.gitattributes`. Only Git metadata and the
separate `research/replication/` overlay are outside that source inventory.
Unexpected files, including generated Python caches, stop replay. Keep outputs
outside the checkout. The older pilot manifest covers an earlier UI and
documentation snapshot. The second study script checks the scientific subset
of that older manifest and its own full manifest. This kit checks the **entire**
frozen merge separately. Hashes detect drift. They cannot authenticate the
person who ran a script or replace inspection of the runner.

## Optional original-data audit

After reviewing the data terms, add `--raw /absolute/path/to/NWB-cache` to
the same command. This explicitly authorizes the bundled reader to fetch
missing Allen files with curl. Use a separate cache outside the checkout and
receipt, with at least 3 GB free. The raw mode first performs both offline
checks, then compares all 44 NWBs (2,455,220,749 bytes) and 197 selected sweeps
against the frozen hashes and independently extracts the commands, voltage
changes and events. It fails if any required source cannot be verified.
Record whether the files were cached or fetched. A network error leaves raw
provenance unresolved. No donor may be substituted.

Neither mode repeats the parameter search. To study a separate full refit,
consult the original [first-study](../pilot/README.md) and
[second-study](../fidelity/README.md) methods and document such work separately.
A matching replay alone leaves independent refitting and new-data replication open.

## Package self-check

[Example receipt](engineering-smoke/receipt.json) and
[log](engineering-smoke/run.log) are an automated engineering smoke check on
the alternate pair against a clean archive. Both suites ran offline with 27
tests in total. Separate disposable copies rejected a changed waveform archive
and a reference-profile version mismatch before launching the analysis.
These checks used no fresh downloads or fitting. The example is excluded
from the scientific source inventory. It must never be submitted as the
independent researcher's run.
