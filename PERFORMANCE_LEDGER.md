# Performance ledger

Measured on Linux, Node 24.22.3, AMD EPYC 9V74, four available CPU cores. One engine thread. Use bash research/reproduce.sh scale. Separate Node processes per size. Each measures three sequential seeds. RSS is process high water in KiB, including the runtime, graph construction, previous allocations and warm-up. Rates are medians. No confidence interval from three runs.

|Cells|Directed contacts|Steps per timed sample|Million cell updates/s|Peak KiB|
|---:|---:|---:|---:|---:|
|94|1,614|10,000|14.11|101656|
|100|1,600|1,000|11.85|63036|
|1,000|16,000|1,000|16.28|63956|
|10,000|160,000|1,000|13.71|77524|
|100,000|1,600,000|1,000|13.44|216752|

The original 94-cell timings after 2,000 settling steps were 60.0, 79.3 and 78.4 ms for 1 simulated second (profile.txt). After the queue change the same digests were observed. The hosts were shared. No speedup inference is justified. At larger sizes the graph is synthetic with no geometry, 80% RS, 20% FS, 16 random distinct non-self targets per cell and 1–40 bin delays. The 100,000-cell 100 ms runs took 7.44, 7.27 and 7.78 seconds after 20 ms warmup. These are finite feasibility demonstrations, without simulation control, rendering or recording.

## Memory and implementation

The previous contact ID storage silently truncated after 65535 and allocated two bytes times all contacts times all delay slots. A dense widened 1.6M × 41 allocation would require 262.4 MB just for IDs. The growable queue stores 32-bit IDs at occupied slots with geometric capacity growth. Stable CSR ordering preserves transmission order. The synthetic builder also widens cell IDs. The geometric builder and UI remain specialized to the small network. Scaling all interactions requires a separate recording and rendering design.

The synchronous 65,600-contact regression checks every index, absolute delay, E/I decay, snapshot restore and population sums. research/smoke.ts checks the 10k seed-1 result and rejects times above 30 s, a coarse CI guard. Existing workers generate geometry and repeated trials. A compute worker could return binned summaries for large runs. Browser WebGPU lacks general f64 support and unordered accumulation could change threshold crossings. WASM SIMD would require a duplicate solver and deterministic reduction tests. No accelerator speed or equivalence claim.

## Browser

npm run measure on build 557648a after repairing the readiness race, using software SwiftShader and six-second windows. Desktop 1440×900, 1.28 drawn frames/s, median/p95 animation interval 806.5/1497.2 ms. Emulated phone 390×844, 2.39 frames/s and 413.1/572.3 ms. Both settled to 85% resolution. Both drew zero frames in a paused second. This is slow. Frame capping preserves the simulation sequence but limits perceived speed. Device GPU performance remains unknown. The paired circuit with recording cost 13.7 µs per step in that run. See research/results/browser.txt. The later optional section view was closed and absent from this measurement.

## NG-Allen-1 · measured cost of this fit and test

Same CPU environment, four CPU equivalents and 16 GiB memory limit, Linux
x86-64, Node 24.22.3 and CPython 3.12.14. Each fitted model attempted
128 × 30 training and 8 × 15 validation traces. The original LTS is fixed.
Times are single wall-clock observations using perf_counter, without
download latency. Fitting includes proposal generation, Node transfer
and scoring. The per-arm prediction windows include transfer and 76
one-second commands, excluding the reverse control and inference.

|Model|Fit attempts|Fit seconds|Test predictions|Test seconds|
|---|---:|---:|---:|---:|
|Constrained LTS|3,960|8.748|76|1.162|
|Original LTS|0|—|76|0.940|
|Fitted LIF|3,960|3.784|76|0.854|
|Wide LTS|3,960|9.369|76|1.001|

[Fit log](research/pilot/evidence/fit.txt) · [Evaluation log](research/pilot/evidence/evaluation.txt).
Whole commands took 25.887 s for fitting with cached inputs and 173.522 s
for test acquisition, prediction, controls, archiving and statistics. Four
failed LIF attempts terminated early. Equal proposal counts do not imply
equal arithmetic or time. No repeated benchmark, memory comparison or GPU
claim is inferred. The earlier network scaling measurements are unchanged.
