# External mouse transfer • result
**Inconclusive under the frozen sample rule. The 0.53 development result did not reproduce.** This was a different mouse-line transfer test, with two calibration sweeps supplied for each new neuron. We excluded 60 prior mice before selection. Weights trained only on the original development cohort were locked before accessing new data.

| Set | Eligible mice | Active mice | Sweeps | Real spikes | Previous F1 | Revised F1 |
|---|---:|---:|---:|---:|---:|---:|
| New, combined | 22 | 11 | 36 | 182 | 0.356 | 0.328 |
| VIP | 10 | 10 | 14 | 181 | 0.391 | 0.361 |
| Pvalb | 12 | 1 | 22 | 1 | 0 | 0 |

Twenty-four mice were selected. Two VIP files failed SI-unit checks and were left out without replacement. The screen required at least 12 active mice, with four per line. Pvalb timing is uninformative with only a single spike. The first group of weights produced 81 false positives for that line, including 49 on silent test sweeps. For both lines combined, 73 of 182 spikes matched within 5 ms, 109 were missed, and 146 forecasts were false in this group. F1 averages each active mouse equally across the four groups. Counts include silent sweeps.

The revised mean F1 was 0.328 (descriptive donor bootstrap 95% interval 0.205–0.447). Paired gain versus circular shifts was +0.223 [0.104, 0.351]. Change versus the previous model was −0.028 [−0.084, 0.012]. No demonstrated gain over that model. Later-event F1 was 0.213. The line change prevents attributing the decrease solely to overfitting. These test donors are now spent.

## Evidence
- [Frozen code](https://github.com/rvsin8/neurograph/tree/0f9e2774a39a0bedf76c5d3f8ac121ad5ab935bf/research/external) and [protocol](PROTOCOL.md).
- [Acquisition and forecast run](https://github.com/rvsin8/neurograph/actions/runs/52713444615) saved forecasts and counts before a zero-denominator error in later-event reporting. [Report recovery](https://github.com/rvsin8/neurograph/actions/runs/52713775915) verified 22 source hashes, all stored forecast and count hashes and exact per-sweep counts, without predicting again. Later recall is undefined when no later spike exists. Original scores and models were preserved.
- [Verified score summaries](verified.json), [selected IDs](plan.json), [sweep-level counts](counts.json), [verification excerpts](verification.log). Recompute arithmetic with Python and NumPy using python recount.py in this folder. Counts fields are donor, sweep, current pA, actual count, then four revised tuples and four previous tuples. Each tuple contains emitted, matched, matched after dropping first events, and first matched. The first 12 selected mice are VIP. No raw signals included.
- Data from Allen Cell Types Database, Allen Institute for Brain Science, for noncommercial research. See [notice](../fidelity/NOTICE.md). No endorsement.
