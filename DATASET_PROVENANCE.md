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
