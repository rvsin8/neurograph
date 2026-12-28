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
