# Internal evidence score · NG-Allen-1

**77/100, up from 74/100 at RC1.** This assessment uses the original
weights and RC1 subcategories. The three additional points reflect a more
stringent evaluation, independent of whether the primary hypothesis passed.
It failed. The score is a judgment by the implementing team.

|Category|RC1|Now|Evidence for the change or decision to hold|
|---|---:|---:|---|
|Scientific accuracy|20/25|20/25|The [replay](research/pilot/RC1.md) recovered the reference results. The nonlinear comparisons still have scope limits, and the fitted LTS trajectories lack a separate convergence study.|
|Research validation|17/25|20/25|Allen evaluation rises from 5 to 7 of 8 for a [prespecified donor split](research/pilot/PROTOCOL.md), disjoint validation, 16 test animals and [native signal checks](research/pilot/evidence/reselection.txt). Baselines rise from 4 to 5 of 5 for the fixed original, fitted LIF, equal-budget wide LTS and command controls. Paired design stays at 5/6 and contribution at 3/6. One training draw, silent noise windows, one laboratory and no replication limit generalization.|
|Engineering|16/20|16/20|[Hosted numerical CI](https://github.com/rvsin8/neurograph/actions/runs/52210327781) and [local tests](research/pilot/COMMANDS.md) now cover the pilot. A hosted run of the full app workflow, hardware GPU data and portable validation remain outstanding.|
|Visual and interactive|11/15|11/15|The [trace inspector](research/pilot/evidence/inspector-1440.png) adds checked data, paired estimates and keyboard export. Chromium tests do not substitute for human usability and accessibility evidence.|
|Publication and reproduction|10/15|10/15|[Companion study](research/pilot/NeuroGraph-Donor-Study.pdf), public review branch and [reproduction instructions](research/pilot/README.md) strengthen the record. The original external review allocation remains 0/3. The [AI review](research/pilot/REVIEW.md) does not qualify as independent scientific validation.|
|**Total**|**74**|**77**|No publication, endorsement or external grade is implied.|

The historical 18/56 biological comparison count, the pilot's binary
decision and this software assessment describe three different questions.

## Original RC1 scorecard · preserved for comparison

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
