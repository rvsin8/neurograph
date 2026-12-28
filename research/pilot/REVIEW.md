# Review record · NG-Allen-1

## Before training · 28 December 2026

A separate AI reviewer with an isolated conversation reviewed the frozen
protocol, RC1 diagnostic, split, development manifest, production solvers
and pilot code. It did not run the experiment, read NWBs or inspect held-out
results. This addresses internal adversarial review only. **No external
human peer review, institutional endorsement or acceptance is claimed.**

The reviewer found no blocker to the primary analysis and independently
counted 30 train and 15 validation commands over eight and four donors.
It checked the strict margin, exact tails, joint rule, proposal counts,
donor weighting and command-only simulator boundary. Its criticisms and
the pre-fit responses follow. These are implementation corrections.
No protocol criterion or input allocation changed.

|AI finding|Response before model lock|
|---|---|
|Noise scores could be released below eight donors despite the reporting gate.|Apply availability before running any noise predictions. Check the manifest and rescore only the eligible families. Test the 7/8 boundary.|
|Component contrasts could mix different commands after simulation failures.|Keep the fixed primary failure penalty. Pair successful commands within donor for component contrasts, report denominators and failures.|
|The binned display command alone would prevent exact offline replay.|Archive all 10,000 simulator inputs, verify their digest and reconstruct each of the 1,000 display means.|
|Binary arithmetic can exclude matches exactly 5 ms apart. The output validator allowed off-grid events.|Allow 1e−10 ms for rounding at that inclusive boundary, less than one millionth of a sample interval. Reject event time zero, repeats and off-grid values.|
|Transitive TypeScript imports and Node pin were missing from the lock. A surviving shortlist member need not be the selected one.|Include transitive imports and .nvmrc, recheck survivor and selection conditions and record failures for the chosen proposal. Preserve the frozen ranking including penalties.|

The reviewer stressed that the sign test estimates consistency among
exchangeable, QC-eligible donors. Mean differences are descriptive safeguards.
One source catalog, available commands, lowest-id selection, acquisition rate
differences and a four-donor validation set limit transportability. Equal
search budgets do not separate the prior from optimizer coverage. Unmasked
voltage loss can reward attenuated spikes, LIF omits spike shape and high
rates can inflate coincidence scores. None of the controls establishes
physiological fidelity.

One synthetic test initially failed. Its putative baseline contamination
was injected after 0.5 s and correctly became the detected noise onset.
The fixture now places contamination at 0.49 s and onset at 0.52 s, so the
pre-window check is exercised. The onset definition and code did not change.

## After the locked analysis · 28 December 2026

The same separate AI reviewer inspected the result files, analysis, figures
and manuscript. It verified the protocol, lock and report hashes against
the public revisions, counted the retained records and checked the decision.
It found no numerical discrepancy affecting the primary outcome. Its review
was a static audit. It did not run the solvers or access the NWBs.

|Finding|Resolution after the review|
|---|---|
|The two LTS equations could read as a product.|Separate lines on page 3, explicit initial conditions and units.|
|Exchangeability alone does not justify binomial tails.|Page 4 states independence, exchangeability, the win null and tie handling. Related preparation effects remain a limitation.|
|The noise heading overlooked model spikes and the rate term.|Page 7 names the absence of recorded spikes, counts the false positives and describes the F1 convention.|
|Improvement over the original cannot be attributed to the constraint.|Page 9 identifies the original as inside the box. The primary comparison includes a same-family wide fit.|
|The figure caption could imply that all raw sweeps were analyzed.|Page 5 specifies the 63 selected steps. Page 6 adds the active denominator, both-silent fractions and pointer to full bias and control statistics.|
|The second extraction initially trusted the chosen indices and file version.|The revised [checker](independent_check.py) reconstructs choices from all command headers, reads the native IVSCC tags, finds onsets from current alone and independently checks QC and all three signal hashes. [All 121 matched](evidence/reselection.txt). Two additional synthetic tests cover selection and timing. This is a post-analysis software check by the implementing team.|

The calculation called “independent” is a second implementation of the
same estimand in this repository. It shares the source catalog projection,
data, NumPy and Python runtime. It cannot certify undetected bias in the
source metadata, prove blinding for all parties or replace a replication.
No fit, eligibility rule, time window, outcome, criterion or scoring code
was changed after model lock.

## Human reviewer worksheet

Use the [reproduction instructions](README.md) in a clean directory. Record
your affiliation or review role, any conflicts, the exact commit and input
hashes, environment, command logs, modifications and elapsed time. For each
question give a verdict of supported, contradicted or unresolved, with an
artifact and a proposed correction where applicable.

1. Can you reproduce the 8/4/16 partition, exclusions and the stimulus
   choices from the catalog and NWBs? Did any voltage or test information
   enter a prediction or candidate choice? Check the two acquisition gates.
2. Do the biological restrictions and their uncertainties match the cited
   systems? Which of age, area, recording conditions or stimulus adaptation
   most limits this comparison?
3. Check the rest linearization, reset and event conventions. Would the
   0.1 ms endpoint offset materially alter interpretation? Can you reproduce
   one native waveform, voltage baseline and spike train independently?
4. Are the command-only inputs, five-coordinate searches, equal proposal
   budgets and penalized failures a fair test? Identify any remaining
   advantage due to parameterization or search density.
5. Recalculate donor means, paired signs, endpoint weights, resampling
   intervals and active-only F1. Does the evidence support the exact claim?
   Can the data distinguish an absence of benefit from equivalence?
6. Can you locate and export a sweep in the Model panel, identify both
   event clocks, recognize a silent comparison and verify the JSON against
   the raw file? Report display size and accessibility barriers.
7. Which claims should be removed or narrowed? List blocking issues before
   any new protocol or publication. Please separate reproducibility,
   scientific validity and user experience in your recommendation.

No human responses have been received. Record any future review verbatim
with permission, its date and commit, separately from the AI record above.
