# NG-Allen-2 · A single prospective test of joint response fidelity

Frozen on the review branch before new fitting or acquisition of evaluation recordings. This is a versioned analysis commitment, not a witnessed registry. The NG-Allen-1 test remains closed. Its disappointing aggregate outcomes motivated this question. No new analysis learns parameters from those test donors. No pilot reroll or outcome-driven correction.

## Target

Does changing the selection objective produce a restricted low-threshold spiking (LTS) population model that predicts both voltage and timed spikes on new mouse Sst-IRES-Cre positive donors? One vector per arm, current waveform only, no test calibration or inferred donor identity. The experiment concerns changes from baseline conditional on commands chosen by experimenters. It cannot identify a donor's physiology, validate the S1 network or establish disease mechanisms.

## Fixed population and data boundary

Use [the original catalog projection](../pilot/cohort.json) (SHA-256 f3c147649a88510fe0c680a1c6975df4c4c931dffa958861d505923d6eb30728). Keep ranks 1–8 train and 9–12 validation with every signal matching [the archived manifest](../pilot/results/development.json). Exclude ranks 13–28 and every earlier RC1 donor. Use exactly ranks **29–44** as test, smallest specimen ID per donor. Ranks 45–54 stay untouched. Resolve unique NWB via the [Specimen query](../pilot/cohort.py), verify IDs, and lock all predictors, selection records and scoring code before test acquisition. Up to two transport retries per file, 175 MB per file, no donor or sweep replacement. Log all exclusions. Stop before inference below 12 retained test donors or 10 with at least one recorded-active primary command. No imputation.

[NG-Allen-1 acquisition, QC, model equations, parameter boxes and solver failure bounds](../pilot/PROTOCOL.md) apply unchanged except as explicitly stated. Use its four Long Square bands, first one-second window at command onset, 100 ms prestimulus median, electrical units pA, mV and ms. Keep all qualifying bands after QC, requiring positive and negative steps. Separately test the lowest sweep number for **Noise 2** in place of Noise 1, same first-second onset and QC, no search for active windows. This changes the stimulus, never the training set. Report counts even if silent. Require ≥8 donors with valid noise windows for a secondary aggregate and ≥8 with recorded spikes for any interpretation of noise timing. No gate or fallback based on noise. Retain secondary failures with missing metrics and report valid denominators.

## Equal work and intervention

Use the same engine and five-coordinate proposal geometry of NG-Allen-1. For each of restricted LTS, wide LTS (unconstrained within numerical bounds) and LIF, minimize
`RMSE_mV + 1.0 × |count error| + 10 × (1 − F1_5ms)`.
This engineering loss values one missed count or 0.1 F1 like 1 mV on a one-second command. It tests a package of stronger count and timing incentives, not their individual effects. Both silent counts as F1=1 during selection. One-sided silence gets zero. Each arm uses one anchor, 95 common Latin hypercube draws and 32 local proposals around its training winner (PCG64 2417, [implementation](../pilot/models.py)). Rank by command mean within donor then donor mean. Validate the best eight, lowest validation score wins, lower index breaks ties. Penalize failed commands by 1000, retain ledger and stop on a selected training or validation failure. Report wall seconds and command evaluations, not just number of parameters.

Include the three *already fitted* NG-Allen-1 vectors as voltage-weighted controls, with precisely the same donors, algorithm, 128+8 budget and original objective. Do not refit or search the test data. Also show nominal unfitted LTS. The three primary competitors for the new restricted fit are **original-objective restricted**, **new LIF**, **new wide LTS**. Original-objective LIF and wide LTS and nominal are descriptive. No post hoc winner substitution.

## Single joint decision

Detect native upward crossings at −20 mV with 2 ms dead time. Model spikes at right edges. Chronological one-to-one matching at inclusive ±5 ms, F1 = 2 matches / total events. Active F1 averages only commands with recorded spikes. Compute RMSE on all unmasked 1 ms bin means and absolute count error on all primary commands. Each endpoint averages commands within donor first, then donors equally. For active records also subtract mean F1 after 19 circular shifts of predicted times by 50, 100, …, 950 ms modulo 1000 (map shifted zero to 1000 ms), re-sorted. This preserves counts and probes timing above a phase control. It is not a permutation p-value.

Require **all** of the following on Long Squares.

1. For each primary competitor, restricted active F1 exceeds competitor active F1 by **strictly more than 0.05** on a significant majority of paired active donors (exact one-sided Binomial(n, 0.5) upper tail ≤0.05 with ties as losses), and by >0.05 on average. At 16 active donors this needs 12 wins, at 10 it needs 9. Joint claim only, no separate significance declarations.
2. Restricted grand donor means (active cohort for timing, all retained for voltage and count) must reach active F1 ≥0.50, shift-adjusted active F1 ≥0.10, count MAE ≤5 events and RMSE ≤12 mV. RMSE must also be ≤1 mV worse than each primary competitor's. These practical thresholds are intentionally demanding engineering criteria, not biological standards, equivalence tests or estimates of repeatability.
3. Every primary model and comparator must complete every primary command. Retain any failure, stop the claim and identify it. No exclusion based on performance.

Report 95% paired donor percentile intervals (10,000 resamples, sorted donor IDs, PCG64 7331 reset per vector, linear percentiles), raw counts, donor rows, silent predictions, ±1 and ±10 ms sensitivity and failures. Report input resistance 1000/G (G is the leak for LIF and the linearized equilibrium slope k(vt−vr)+b for LTS), C/G scale, recovery/hold times and parameter-box violations separately. These summaries do not prove plausibility. No optional stopping, inference on individual spikes or claims about absolute accuracy in a population beyond these donors. Shared development and optimizer make uncertainty conditional. One test pass only, offline verification on frozen arrays is permitted. Stop on invalid inputs or inconsistent computations. At most two documented implementation corrections with the same commitments.
