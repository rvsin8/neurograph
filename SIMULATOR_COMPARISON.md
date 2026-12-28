# Prospective gates for 0.2

Freeze before new comparisons. Use seed 7, RS at rest (−60 mV, recovery 0 pA), disconnected and noise free.

* Inject 40 pA for 100 ms. Compare every 0.1 ms endpoint against Brian2 with explicit trapezoid (Heun) at 0.05 ms. Require no spikes and maximum absolute errors ≤1e-9 mV and ≤1e-9 pA. Identical polynomials and steps should agree to roundoff with allowance for SI conversion and 2,000 updates.
* Inject 150 pA for 100 ms. Brian2 RK4 at 0.005 ms with grid resets serves as a separate discretization check. Require identical nonzero counts and every corresponding spike bin midpoint within 0.1 ms (one output bin, including reference quantization and short-run reset drift). No phase alignment.
* Existing network export, ten paired seeds. Require maximum absolute population mean rate difference ≤0.5 Hz (one spike per cell per 2 s) and Pearson cell-rate correlation ≥0.98 to exclude substantial reordering. Descriptive regression bounds informed by existing published results, not blind tests or equivalence inference.

Stop at any failure and retain the failing output. No tuning the gates. Agreement tests software, not physiology.

## Isolated conductance check (specified before execution)

Initial RS state as above with 1 nS excitation and 2 nS inhibition, no drive or further events for 20 ms. Compare 200 right endpoints against Brian2 RK4 (0.005 ms), including each signed current g(E−v) and ratio of summed magnitudes. Require ≤0.002 mV, ≤0.005 pA per channel and ≤0.001 absolute ratio error. At these loads a 0.1 ms step changes conductance by at most 2% and initial net drive changes v by ~0.03 mV per step. These bounds allow discretization while detecting a bin shift near onset. They apply only to subthreshold decay.

## Outcomes

The first run (0a0788e) failed because the first cell had seeded parameter jitter while the reference used the nominal RS parameters. Maximum voltage error was 0.197 mV. Commit 806ef71 matched the intended parameters without changing criteria or the production solver. Both nominal tests passed on a second Python installation.

Brian2 2.10.1 network run, wiring 7, noise 1–10, 200 ms settling then 4 s including a 15 ms L4 volley. Same exported state, contact delays, background events and input steps. RK4 at 0.005 ms uses Brian2 threshold/reset scheduling, unlike the bin interpolation in production. Synaptic updates in Brian2 follow integration on its fine clock. This is an independent discretization check, not an identical event schedule. The matched Heun test serves the latter numerical purpose for subthreshold voltage.

Largest absolute mean difference 0.105 Hz (L5PV), correlation 0.999662. The half-widths in network.json are paired t intervals across noise seeds. Agreement of population averages is compatible with divergence of individual spikes. Against the larger current ladder, 4 of 7 FS currents differed by one spike in one second. The network run took 287 s for the Brian2 simulation stage including compilation and setup. All 51 exported files (including configuration and TS spike trains) matched byte for byte after changing the queue.

The first NEST 3.11.0 and NEURON 9.0.2 comparisons are passive only. They provide no evidence about cortical network behavior, reset timing or ion-channel models. See [numerics](NUMERICAL_ACCURACY.md). Use the pinned research environment for these results. The older scripts/brian2/requirements.txt and docs/validation/engine.json are historical.

## Prospective NEST timing sentinel

An additional LIF benchmark isolates event ordering without quadratic interpolation. Three cells, step 0.1 ms, duration 200 ms, rest and reset −60 mV, threshold −40 mV, C 100 pF, leak 5 nS, DC 220/170/95 pA, no refractory hold. One feedforward +5 mV jump after each first-cell event with 1.3 ms delay and one −4 mV jump after each second-cell event with 2.7 ms delay target cell 3. Integrate exact leak, then apply due voltage jumps at the right endpoint before threshold and reset. NEST iaf_psc_delta, no current-based approximation. Require identical ordered (cell, bin) pairs including at least one target spike, and ≤1e−8 mV maximum endpoint mismatch across all cells. The tolerance allows roundoff from 2,000 updates but rejects a bin shift. Fail without aligning spike trains. This is a calibration of the discrete jump convention only, separate from the production conductance network.

The [NEST delta model](https://nest-simulator.readthedocs.io/en/stable/models/iaf_psc_delta.html) matched all 32 ordered events, including 5 target spikes, and the maximum difference across 6,000 endpoint voltages was 2.56e−13 mV. See research/results/timing.json. This independent three-cell fixture uses lifStep and a simple future-jump array, separate from the production delay queue. To isolate the jump convention, add the sum of arriving weights in mV to the exact leaky endpoint, then compare to threshold.

## NG-Allen-1 baseline replay · 28 December 2026

The [RC1 replay](research/pilot/RC1.md) recomputed the tagged numerical
comparisons before fitting. The matched Heun subthreshold error was
5.68434×10⁻¹⁴ mV and 2.70894×10⁻¹⁴ pA. The two RS spike midpoint
differences were 0.0175 and 0.0125 ms in magnitude. The independent
ten-seed Brian2 run reproduced a maximum population mean discrepancy
of 0.105 Hz and single-cell rate correlation of 0.999662. The signed
current, passive NEST and NEURON and delayed NEST checks reproduced
their stored output. See [raw logs](research/pilot/evidence).

NG-Allen-1 uses the production LTS solver and exact LIF update with an
explicit hold in the isolated comparison. The [prediction replay](research/pilot/replay_models.py)
checks code against its own archived outputs. No new comparison of fitted
LTS trajectories against a third simulator was performed. The original FS
discrepancies remain. Agreement on the numerical fixtures cannot establish
biological prediction or resolve an empirical failure.
