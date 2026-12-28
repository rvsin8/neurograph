# Acceptance review · 0.2.0-rc.1

This is an internal evidence assessment, not an external evaluation. Only the five category weights were specified. The component allocations below are an explicit judgment call so reviewers can disagree with an individual score. A pass on a numerical regression does not earn physiological validity.

|Category|Credit|Evidence and withheld credit|
|---|---:|---|
|Scientific accuracy|20/25|5/6 for equations and units, 5/7 for numerical checks, 6/8 for reference agreement, 4/4 for stated scope. Matched Heun and RK4 controls, signed currents, exact passive and delayed LIF checks, ten-seed Brian2 comparison. FS count discrepancies remain. Full nonlinear agreement was not tested with all three simulators.|
|Research validation|17/25|5/8 for Allen evaluation, 5/6 for paired designs, 4/5 for baselines, 3/6 for contribution and generalization. One development cell, four new donors, a post hoc hinge challenge and 12 new wirings. The fit did not generalize against nominal. Near-ceiling accuracy leaves recurrence unresolved.|
|Engineering|16/20|4/5 for engine and sparse memory, 5/6 for tests, 4/5 for measured performance, 3/4 for release and CI infrastructure. Synthetic 100k feasibility, unit and browser testing, pinned environments and hash checks. No hosted CI result or GPU benchmark.|
|Visual and interactive|11/15|4/5 for scientific semantics, 4/5 for navigation and experiments, 3/5 for readability and accessibility. Recorded heatmap, structural matrix, clipped section export and controls work in Chromium. Slow software rendering, no human usability study, no complete screen-reader assessment.|
|Publication and reproduction|10/15|4/5 for report and generated panels, 2/3 for related work, 4/4 for local source package and reproduction workflow, 0/3 for independent review. Publication and third-party review remain pending.|
|**Total**|**74/100**|Provisional internal score. No institutional endorsement, public release or peer-reviewed status.|

## Evidence trail

- [Audit](research/AUDIT.md), [commands](research/COMMANDS.md), [numerical limits](NUMERICAL_ACCURACY.md), [reference procedure](SIMULATOR_COMPARISON.md).
- [Data provenance](DATASET_PROVENANCE.md), [protocols](research/protocol.md), [findings](EXPERIMENT_LOG.md), [measurements](PERFORMANCE_LEDGER.md).
- [Manuscript](research/NeuroGraph.pdf), [review form](REVIEW.md), [next study](OPEN_PROBLEMS.md).

The legacy 18/56 score is a count of model comparisons, separate from this software assessment. It was reproduced from the unmodified checkout and again after the queue update, including the single success among nine initially blind tests. No 100/100 claim is justified.
