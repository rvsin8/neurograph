# Data provenance and exclusions

Allen Institute for Brain Science. Allen Cell Types Database [dataset](https://celltypes.brain-map.org/). Mouse intracellular electrophysiology. Accessed 2026-12-28 for noncommercial research. [Terms](https://alleninstitute.org/terms-of-use/) · [Citation guidelines](https://alleninstitute.org/citation-policy/). No raw NWB files in this distribution. Check the terms before reuse. A public repository alone supplies no new license.

|Specimen|Donor|NWB file|Role|
|---|---|---|---|
|464212183|312883165|[491202878](https://api.brain-map.org/api/v2/well_known_file_download/491202878)|Development, sweeps 19–36|
|313862134|313401544|[491199260](https://api.brain-map.org/api/v2/well_known_file_download/491199260)|19 test commands|
|313862274|313401532|[496894895](https://api.brain-map.org/api/v2/well_known_file_download/496894895)|20 test commands|
|322197160|320827603|[491199398](https://api.brain-map.org/api/v2/well_known_file_download/491199398)|Excluded at 100 MB download cap|
|322500634|320827627|[491199387](https://api.brain-map.org/api/v2/well_known_file_download/491199387)|17 test commands|
|323452196|320827615|[491199333](https://api.brain-map.org/api/v2/well_known_file_download/491199333)|11 test commands|

We chose current clamp because the model predicts electrical response to current. Calcium imaging would require an observation model. The Allen files provide both command and voltage in NWB. The development cell was a convenience sample. The transfer list came from [the specimen query](https://api.brain-map.org/api/v2/data/query.json?q=model::ApiCellTypesSpecimenDetail,rma::options%5Bnum_rows$eq%27all%27%5D) using the rule in [protocol](research/protocol.md). Resolve a specimen via https://api.brain-map.org/api/v2/data/Specimen/464212183.json?include=ephys_result(well_known_files) and choose the ephys.nwb entry. SHA-256 digests are frozen in research/analyze.py and research/donors.json. Different bytes require review.

## Ingestion

Check specimen and Cre line, paired time origins, sample rates, shape and finiteness. Confirm command amplitude against the stimulus array. Follow [AllenSDK 2.16.2, lines 90–109](https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109). IVSCC pipeline 1.0 stored SI units directly. The earlier analysis mistakenly multiplied by conversion attributes on specimen 322500634, causing a QC failure. It remains in transfer-conversion-failed.json for audit only. The corrected pipeline uses mV and pA, with an upward −20 mV crossing and 2 ms separation. This detector dead time is analysis software, not a neuronal refractory period. No manual spike annotations, junction potential correction, or fitted voltage trajectories. Sst reporter status does not uniquely identify LTS dynamics.

Use research/reproduce.sh study then transfer. ALLEN_NWB can name a local development file and ALLEN_DIR a directory of transfer files named FILEID.nwb. The cached results contain sweep IDs or deterministic sweep order, extracted counts and model outputs.

## NG-Allen-1 · separate prospective donor study

Source and use terms are as above. The [public preregistration](https://github.com/rvsin8/neurograph/blob/ac4b2edb1cdf7a9dd472144ad7dd0ce15b439a2c/research/pilot/PROTOCOL.md)
excluded all six RC1 donor identifiers above, including the capped file.
From 2,333 catalog rows, 103 eligible mouse Sst-IRES-Cre reporter-positive
cells represented 54 other animals. Only identifiers, line, reporter status
and species were used for the frame. Within donor choose the lowest specimen
number. Order by the hexadecimal SHA-256 of ASCII ng-allen-v1/{donor}.
The first 8/4/16 donors went to train/validation/test. The [projected
frame and assignments](research/pilot/cohort.json) are authoritative.
Do not replace this list with a fresh API result.

|Split|NWB files and distinct donors|Selected Long Square|Selected Noise 1|Identifiers, QC, hashes|
|---|---:|---:|---:|---|
|Train|8|30|0|[Development](research/pilot/results/development.json)|
|Validation|4|15|0|[Development](research/pilot/results/development.json)|
|Test|16|63|13|[Test](research/pilot/results/test.json)|

All 28 acquired files passed, totaling 1,558,328,346 bytes. No file or
chosen command failed QC. Four highest-amplitude bands were unavailable
across the study. Three test files (491315999, 491202451 and 491202388)
lacked Noise 1. All selected sequences were 1 s. Files were IVSCC 1.0.
There were 23 files at 200 kHz and five at 50 kHz. The unit rule, onset,
tie breaks, bounds and measurement conventions are fixed in the
[protocol](research/pilot/PROTOCOL.md). Current commands alone enter the
model. Native voltage is used for QC and scoring. Each donor carries one
vote, irrespective of the number or sample rate of eligible commands.

Use the integer file field in
`https://api.brain-map.org/api/v2/well_known_file_download/{file}`.
Each row includes specimen, donor, role, file size, raw SHA-256, version
and sweep details. The three per-sweep digests cover little-endian float64
vectors of the drive in pA at 0.1 ms, baseline-relative voltage in mV at
1 ms, and native detected event times in ms. File hashes and signal hashes
are distinct. A [second extraction](research/pilot/evidence/reselection.txt)
independently reselected and checked all 121 sweeps in the frozen files.
The [trace index](research/pilot/results/trace-index.json) hashes each
decompressed JSON payload separately.

Only selected derived signals, predictions and summary outputs are in the
review package. Preserve the [attribution and usage notice](public/pilot/NOTICE.txt).
Public accessibility confers no right to relicense the underlying recordings.
The Allen Institute has not reviewed or endorsed the models or these findings.
