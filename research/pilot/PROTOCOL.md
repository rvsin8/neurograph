# NG-Allen-1 · prospective protocol for one bounded pilot

28 December 2026, following the [RC1 audit](RC1.md). This is a local, versioned
analysis commitment, not an independently witnessed registry entry. The ids
below were selected using a projection of the Allen catalog. No new NWB has
been read or used for fitting at the time of writing. No additional pilot,
substitution, choice of subgroup or outcome-driven revision is allowed.

## Question and claim

For a new mouse donor from the Allen Cell Types Sst-IRES-Cre positive
population, does a **single population parameter vector** fit with
physiological restrictions improve one-second, current-conditional electrical
predictions over (i) the original LTS parameters, (ii) a fitted leaky
integrate-and-fire neuron, and (iii) the same LTS fitting scheme without the
physiological restrictions? A donor supplies only the command waveform at
prediction. No voltage, metadata, calibration response or fitted parameter
from the new donor is an input. We predict *changes* from rest, not absolute
resting potential. Choices of stimuli in the originating study can themselves
reflect a recorded cell's excitability. Inference is conditional on the
available commands. This is not a blind prediction of rheobase or cell type.

**Primary**. For each held-out donor average the following loss over eligible
Long Square commands, giving each command equal weight and each donor one vote.

    L [mV-equivalent] = RMSE of 1 ms voltage changes [mV]
                     + 0.10 mV/Hz × |predicted rate − recorded rate| [Hz]

The exchange rate gives a 10 Hz count miss the weight of a persistent 1 mV
error. It is a fixed engineering trade-off, not a biological utility function.
A win means L(comparator) − L(constrained) **strictly exceeds 0.5 mV-equivalent**.
This practical margin resolves a sustained 0.5 mV change or a 5 Hz count
difference. It is a proposal, not a clinical threshold. Ties count against.
For each comparator test H0: win probability ≤ 1/2 by the exact one-sided
Binomial(n, 1/2) upper tail at 0.05. Claim a benefit only if **all three**
pass, all three observed mean improvements exceed 0.5, the constrained mean
loss beats both command controls, and there are no selected-model failures
on primary commands. This intersection-union decision controls a single
joint claim at 0.05 under independent, exchangeable donor sampling. No
positive claim from one comparator, a secondary endpoint, or a subset.
If the rule fails, report a failure to establish superiority, not equivalence.

## Cohort and power, before any training

[cohort.json](cohort.json), SHA-256
`f3c147649a88510fe0c680a1c6975df4c4c931dffa958861d505923d6eb30728`,
is authoritative. [cohort.py](cohort.py) projects 2,333 ApiCellTypesSpecimenDetail
rows onto ids for Mus musculus, Sst-IRES-Cre, reporter positive. Exclude the
RC1 training donor **and all five RC1 transfer donors**, including the excluded
one. No other physiological fields inform eligibility. Of 103 cells across 54
fresh donors, retain the lowest specimen id per donor. Rank by ascending
SHA-256 of ASCII `ng-allen-v1/{decimal donor id}`. Resolve the unique
`_ephys.nwb` via the Specimen API and verify the donor and specimen. Take
ranks 1–8 for training, 9–12 for validation, 13–28 for testing. Other donors
are unused. No cell, file or sweep crosses a split. Validation selects a
candidate only from the training shortlist. Test files stay absent until
model lock. Reserve Noise 1 entirely for secondary testing.

This size holds data transfer below 28 × 175 MB of accepted source files
and provides a majority of the acquisition budget for independent tests.
Minimum 6 train, 3 validation and 12 test donors after QC. Stop before
training if development minima fail. Stop before testing if the frozen
fit cannot be verified. Stop without inferential scoring below the test
minimum. Require ≥8 test donors with Noise 1 to summarize that secondary
endpoint, otherwise report availability only. Never replace a failed donor.
One successful download per file, max 175,000,000 bytes each. Up to two
transport retries on transient errors. Nonconforming or inaccessible files
are logged. A changed hash after first successful acquisition stops replay.

[Exact power calculations](power.json) use the prespecified margin-adjusted
win probability, not guessed pilot variances. At n=16 require ≥12 wins
(null tail 0.03841). Power of one sign gate is 45.0%, 79.8% or 98.3% for
win probabilities 0.70, 0.80 or 0.90. If all three are 0.90, the union bound
gives ≥94.9% for all three sign gates. At n=12 require ≥10 wins and single
gate power at 0.80 is only 55.8%. Mean and control safeguards can further
reduce power. This pilot can detect only large, consistent advantages.
No interim efficacy or futility looks. No power promise for generalization.

## Acquisition and quality control

* Verify specimen id, Cre line, species and IVSCC metadata. Pair command and
  response by sweep id, equal origin, rate and length, finite samples, units
  Amps and Volts. Use the [AllenSDK conversion rule](https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109)
  for IVSCC 1.0 (already SI), otherwise apply finite positive conversion
  for 1.1 or later. Require integer multiples of 10 kHz. Work in pA, mV, ms.
* From Long Square metadata round pA to nearest integer (ties to even).
  Select one sweep in each inclusive band, nearest its target, lower sweep
  number on ties. Bands and targets in pA are [−130,−10] → −70,
  [10,109] → 70, [110,189] → 150 and [190,280] → 230.
  Select **before** voltage QC. No fallback on failure. Require ≥1 negative
  and ≥1 positive retained command. Retain every qualifying selected band.
* Match the longest run within 0.1 pA of the rounded step, duration
  1 s ±1 ms. Analyze exactly 1 s from its onset. For Noise 1 take the
  lowest-numbered sweep, first second from first |I| >0.1 pA after
  0.5 s (skip the test pulse). Require within-window SD >1 pA for noise.
  Require 100 ms preceding onset, |I| ≤0.1 pA throughout that baseline,
  sufficient following data, |I| ≤2,000 pA in-window. Check pre-window median
  voltage in [−100,−35] mV, pre-window SD ≤5 mV and in-window voltage in
  [−150,100] mV. Do not exclude on spike count, fitting error or threshold.
  Archive chosen sweep, timing, amplitude, exclusions, signal and file hashes.
* All predictors get the same contiguous 0.1 ms boxcar-mean command from
  rest, no synapses, stochastic drive or gain. For scoring only, subtract
  pre-window voltage median from the recorded trace and each model's own
  rest from its trace. Average native samples in successive 1 ms bins,
  average ten post-step values in the corresponding model bins. No alignment
  search, masks, clipping, synthetic spike waveforms or lag adjustment.
  Native samples are left-aligned and model states right-edge, a residual
  discretization offset below or equal to 0.1 ms.

## Models and budgets

Use RC1 production Engine LTS at dt=0.1 ms and the exact per-bin RC1
lifStep with reset and an added absolute reset hold. For LTS fix vr=−56,
vt=−42, c=−53 and vpeak=40 mV. Reparameterize rest conductance
G = k(vt−vr)+b, b=fG and k=(1−f)G/14. Linearizing with u at equilibrium
gives DC input resistance R=1000/G MΩ. C/G is a timescale proxy, not
the general two-state decay time. The original C=100 pF, G=22 nS, f=8/22,
a=0.03/ms, d=20 pA forms the unfitted arm.

|LTS search|C pF|G nS|f|a per ms|d pA|
|---|---:|---:|---:|---:|---:|
|Constrained|40–240|2–25|0.04–0.55|0.01–0.10|5–100|
|Unconstrained within solver limits|20–400|0.5–65|−0.20–0.80|0.003–0.30|−10–190|

Use log coordinates for C, G, a and linear for f, d in both. The restricted
range entails R=40–500 MΩ, positive recovery feedback and adaptation,
and a 10–100 ms recovery scale. This interval spans the nominal dynamics
and the scale of resistance variation in mouse somatostatin interneurons
([McGarry et al. 2010](https://doi.org/10.3389/fncir.2010.00012),
[Scala et al. 2019](https://doi.org/10.1038/s41467-019-12058-z)).
The experiments, ages and areas differ. The endpoints and remaining boxes
are explicit regularization assumptions around a phenomenological model,
not measured priors or proof of biological plausibility. The wide arm
enforces finite search and a stable resting linearization. It relaxes the
biological box, including recovery sign. Budget and search volume jointly
affect the contrast.

LIF log C=20–400 pF and leak=0.5–65 nS, linear threshold 4–32 mV above rest,
reset −16 to +3 mV relative to rest, and hold 0–50 grid steps (round to
nearest even). Fixed rest −56 mV. Initialize the anchor at 100 pF, 10 nS,
threshold +14 mV, reset at rest, 2 ms hold. Exact exponential leak on each
free step. Reset at first threshold-reaching right edge and clamp for the
specified following steps, ignoring input during the hold.

Each fitted model has five coordinates and exactly **128** proposals.
First the anchor (nominal for both LTS arms), then a common 95-point
Latin hypercube on the unit box, NumPy PCG64 seed 2417. For each column
independently draw a permutation of 0…94 then uniform jitter divided
together by 95. Add 32 proposals around each arm's best training point
(one center per arm), using identical standard normal offsets from the
same stream times 0.09, reflected into [0,1] by a triangular wave.
Training rank by mean donor L. Evaluate only the eight lowest training
losses per arm on validation. Select lowest validation L. Break all ties
by lower proposal index. No refitting. Nominal is fixed. Record every
training score, shortlist, validation score, selected parameters, realized
R and time scales, prior violations, failures, elapsed time and workload.
Nonfinite output, |v|>200 mV, |u|>2000 pA or >500 spikes in 1 s is a failed
simulation. Assign 1000 mV-equivalent per failed command, never drop it.
Report failed component scores as missing and denominators separately.
Stop if no complete finite shortlist member survives both development splits.
Commit the fitted choices, hashes, acquisition record and evaluation code
before downloading held-out NWBs.

## Secondary analyses and falsification checks

* Report unmasked RMSE, absolute rate error, signed rate bias, and spike
  timing. Detect recording spikes at native upward −20 mV crossings with
  ≥2 ms dead time in [0,1000) ms. Model events use the engine grid right
  edge in (0,1000] ms. Greedy chronological one-to-one matching within
  ±5 ms. F1 = 2 matches / (n model + n recorded), 1 if both silent.
  Report both-silent frequency and F1 conditional on a spiking **recording**
  separately to expose silent inflation. Archive event times. LTS, LIF and
  measured events differ in physical definition.
* Score frozen predictors on Noise 1 with no additional learning. Within
  primary donors cyclically shift the constrained model predictions by one
  command in order of ascending stimulus, pairing with the original records,
  and compare a zero-response change, no-spike control. For noise, compare
  the same zero control and the constrained predictor run on reversed drive.
  Controls probe alignment and command dependence. They do not establish
  physiological correctness.
* Weight commands equally within donor then donors equally per endpoint.
  Report comparator minus constrained paired mean loss, median, donor wins,
  exact tail, and standardized paired difference (mean / sample SD, undefined
  for zero SD). Report 95% paired donor percentile intervals for mean
  effects and component means using 10,000 resamples with replacement,
  NumPy PCG64 seed 7331 reset for each vector, linear percentiles.
  Resampling never splits a donor. Conditional on one training set and
  optimizer, no multiplicity-corrected inferences for descriptive summaries.
  Report all donors, losses, controls and failures, including unfavorable
  comparisons. No claim of equivalence, clinical utility or external review.
