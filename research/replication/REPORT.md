# Independent reviewer report

Copy this blank form outside the source tree. Report only work you performed.
Keep the original run receipt and logs. Record incomplete and conflicting
results alongside matches. A software-generated receipt does not fill this form.

## Scope and independence

- Reviewer, affiliation if applicable and date
- Prior involvement, financial interests or other potential conflicts
- Assistance received, including any automation and author involvement
- Frozen target commit 5287ee0fa3f7949df34c42ebfff9d1b2e30dd51a
- Source obtained from, independently checked revision or archive digest
- Exact commands, environment profile, hardware, OS and dependency versions
- Receipt and log checksums, process exit codes and preserved rerun history

## What I verified

For each row state **matched**, **discrepant**, **incomplete** or **not run**.
Give observed figures and the file, calculation or log entry you inspected.

| Evidence | Finding | Observed value and supporting evidence |
|---|---|---|
| Frozen inputs and source identity | | |
| Donor disjointness and command-only inputs | | |
| NG-Allen-1 model, control and reversed-drive predictions | | |
| NG-Allen-1 paired effects and joint decision | | |
| NG-Allen-2 fit ledger, equal budgets and adaptive search | | |
| NG-Allen-2 voltage, count and timing results | | |
| Sign tests, donor intervals and joint decision | | |
| Engineering thresholds, timing denominator and feasibility | | |
| Allen attribution, noncommercial terms and provenance | | |
| Retrospective identical-command count bound | | |
| Noise 1 and Noise 2 coverage and interpretation | | |
| Optional native NWB hashes and independent extraction | | |
| Any separate calculations or full refits I performed | | |

## Discrepancies and limits

For every mismatch record the first failing stage, expected and observed values,
donor or sweep where relevant, error message, retained files, attempted fixes and
whether the scientific decision changed. Distinguish unavailable sources and
environment failures from numerical disagreements. If unresolved, say so.

Describe how you checked units and alignment, one-to-one event matching,
the treatment of silence, shared development donors, weighting, uncertainty
and sensitivity to the choice of comparator. Identify which checks depended
on the supplied code. Explain why the sample-specific bound, limited active
noise windows and numerical checks constrain interpretation.

## My assessment

Which claims did I reproduce, which remain unresolved, and why? State the
scope of any independent implementation or new acquisition. State what further
evidence is needed before inferring generalization. Specify whether and how
your report may be quoted. Only the independent reviewer may supply this assessment.
