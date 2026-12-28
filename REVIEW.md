# Independent review packet

The current study has a [pilot-specific reviewer worksheet and AI review
record](research/pilot/REVIEW.md). Please use the [NG-Allen-1 instructions](research/pilot/README.md)
for the donor study before the earlier packet below. No external human
review or endorsement has been received.

## Original RC1 packet

No independent review has taken place. Please use a fresh extraction, report any source modifications and keep the original outcome files for comparison. The code and linked data can be obtained without private research credentials. Read DATASET_PROVENANCE.md before downloading Allen data.

1. Follow RESEARCH_STATE.md. Begin with the quick and passive stages. Check the archived failure in 0a0788e against the matched fixture. Verify that changing one reference parameter causes a failing status.
2. Regenerate the network in a fresh temporary directory. Check the hash manifest, signed currents and FS discrepancies. Inspect the timing of spike generation, scheduling, conductance measurement and reset.
3. Recreate the two current-response evaluations. Check the IVSCC version logic against the original recordings. Verify the transfer exclusions, post hoc baseline and training isolation.
4. Regenerate decoder features and scores. Try to explain the result without invoking recurrence. Inspect mask sharing and paired uncertainty.
5. Build the app, run the browser tests, then inspect the cell raster, wiring grid, section and archived studies. Pause and rewind through a pulse. Check that no plot claims future activity. Record viewport, renderer, device and any inaccessible controls.

## Questionnaire

Return the revision, platform, tool versions, independent role, conflicts and whether your feedback can be quoted. For each item, mark pass, fail or uncertain. Include observed evidence, severity, a minimal reproduction and corrective action.

- **Computational neuroscience** — Which physiological interpretation, if any, survives the unseen-donor result? Which assumptions should be narrowed?
- **Numerics** — Are units, clocks, integration order and event comparisons equivalent where claimed? Which gate is too permissive or too strict?
- **Scientific software** — Can you reproduce the outputs from the archive? Which dependencies or steps require undocumented knowledge?
- **Visualization** — Where can a reader mistake anatomy, a nominal peak, a recording gap or an old run for live activity? Is the scale legible without colour?
- **Education** — Can a learner design a paired experiment and explain why the result does not imply biological causality?
- **Decision** — List blocking issues, recommended changes and two findings you verified independently. Attach logs without credentials or raw data.

Send feedback privately to the maintainer through your chosen channel. No endorsement or review status is implied by downloading the package.
