# Contributing to NeuroGraph

Branch from a named commit. Keep model changes, measurement code and presentation reviewable separately. Include one command to reproduce each substantive result. Record all units, seeds, parameter values, input hashes, licenses and stopping rules. Define and commit gates before examining outcomes. Preserve failed hypotheses and distinguish exploratory checks.

- Keep src/sim independent of render, React, device state and wall time. New event mechanisms need a trace, a reset case and a convergence or reference test.
- Treat every luminous mark as a data claim. Provide its source field, clock, units and behaviour when recording history is missing. Check mobile, keyboard use and software WebGL.
- Use npm ci, npm run typecheck, npm run lint, npm test, npm run report -- --check, npm run build and npm run test:e2e. For numerical work use research/reproduce.sh quick and verify. Re-run affected expensive analyses before requesting review. Reject unaccounted changes to docs/validation.
- Never replace a failed comparison by editing its acceptance boundary. Register the revised experiment separately. Do not commit subject-level raw recordings, secrets or unlicensed assets. Keep unverified work on a branch for review.

For NG-Allen-1, run `bash research/pilot/reproduce.sh check` before changing
anything and use [the reviewer packet](research/pilot/REVIEW.md). The source
lock and original report are historical evidence. Do not update the lock to
mask a drift. Keep scientific revisions on new branches with their own
protocol. For a reviewed distribution checkpoint, stage the intended changes,
run `python research/pilot/manifest.py`, inspect the digest changes and stage
research/pilot/SHA256SUMS. Verify with
`sha256sum -c --quiet research/pilot/SHA256SUMS`.
