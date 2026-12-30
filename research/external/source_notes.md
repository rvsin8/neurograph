# Prior Allen donor envelope and extraction reference

The default branch of rvsin8/neurograph was checked at 95f920e30623de1f6c983a3e8b726778f5be4364. The exclusion screen uses identifiers only. Neither a new recording nor a new outcome was consulted.

- exclude.json contains all 54 donor IDs in research/pilot/cohort.json pool plus the six IDs under excluded. Exclude all 60 mice regardless of how many of their records passed QC or were originally selected.
- exclude_specimens.json combines all 103 pool specimen IDs, the five in research/donors.json and the initial specimen 464212183 identified in DATASET_PROVENANCE.md. Exclude all 109. This is an extra check because the six earlier donors could have more specimens. Always compare donors as well.
- Both files use sorted decimal strings. Require unambiguous subject identities. Identifiers are Allen donor and specimen IDs, not sweep IDs. A different archive with nonmatching namespaces needs a crosswalk before inferring independence.
- Ranks 1–12 were used for development. Ranks 13–28, 29–44 and 45–54 belong to the three prior studies. The archived Sst-IRES-Cre reporter-positive mouse catalog has no unallocated ranks. A different line, protocol or population changes the generalization question.

## How the earlier model was calibrated

The original pilot chose Long Square commands using the closest rounded pA to −70, 70, 150 and 230 in inclusive bands [−130, −10], [10, 109], [110, 189] and [190, 280]. Ties used the lowest sweep number. The calibration study used the negative and largest selected positive command as the two anchors, with all intermediate selected commands for prediction. Command availability can depend on recording protocol. The count and the choice of stimulus levels should never be based on observed target firing in a new study.

The IVSCC 1.0 extractor reads SI units directly, and later versions use the stored conversion. The reference procedure validates paired time bases and native sample rates divisible by 10,000 Hz. It locates the longest flat match within 0.1 pA, duration one second within 1 ms. It checks the preceding 100 ms for near-zero holding current, median voltage in [−100, −35] mV and voltage SD at most 5 mV. Native upward crossings of −20 mV with a 2 ms refractory interval define spike times. Current is averaged in 0.1 ms bins. Relative voltage uses the preceding median and 1 ms bins. The original Sst-specific identity check must be applied consistently with the new study population. Consult the exact code below for all QC details.

## Frozen references

- [DATASET_PROVENANCE.md](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/DATASET_PROVENANCE.md)
- [research/donors.json](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/donors.json)
- [research/pilot/cohort.json](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/pilot/cohort.json)
- [research/pilot/cohort.py](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/pilot/cohort.py)
- [research/pilot/inputs.py](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/pilot/inputs.py)
- [research/calibration/PLAN.md](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/calibration/PLAN.md)
- [research/fidelity/development_cache.py](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/research/fidelity/development_cache.py)
- [NEXT_ACTION.md](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/NEXT_ACTION.md)
- [RESEARCH_STATE.md](https://github.com/rvsin8/neurograph/blob/95f920e30623de1f6c983a3e8b726778f5be4364/RESEARCH_STATE.md)
