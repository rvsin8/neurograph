# Milestones

## NG-Allen-1 · 28 December 2026

|Stage|Evidence|State|
|---|---|---|
|Recover and reproduce 2fbead1|[Nine artifact hashes, logs and all 67 old transfer counts](research/pilot/RC1.md)|Matched, including the negative transfer|
|Freeze donors, endpoints and stopping rules|[ac4b2ed](https://github.com/rvsin8/neurograph/commit/ac4b2edb1cdf7a9dd472144ad7dd0ce15b439a2c)|Before development acquisition|
|Review code and freeze estimates|[AI review](research/pilot/REVIEW.md) and [ce4cab3](https://github.com/rvsin8/neurograph/commit/ce4cab3766bb4fae3c9822c70c26ac247996401b)|Before test acquisition|
|Test 16 donors|[d52bbd6](https://github.com/rvsin8/neurograph/commit/d52bbd6c8e484759bcc252dcd8b784422a77d04d) and [results](research/pilot/results/report.json)|Joint criterion failed. Pilot closed.|
|Check observations and estimates|[Independent selection](research/pilot/evidence/reselection.txt) and [offline checks](research/pilot/evidence/offline.txt)|121 raw sweep selections, 456 scores, 317 predictions verified|
|Inspect, export and reproduce|[Paper](research/pilot/NeuroGraph-Donor-Study.pdf), [plots](research/pilot/figures), [browser tests](research/pilot/evidence/verified-browser.txt)|29 passed. No change to the circuit.|
|External replication|[Review worksheet](research/pilot/REVIEW.md)|Human review pending|

## Original RC1 record

|Stage|Evidence|State|
|---|---|---|
|Baseline|c53cea5, 160 passing tests, seed 7 circuit counts, replay and regeneration|Reproduced|
|Matched integration|62c8c7b gates, 0a0788e failure, 806ef71 matched parameters|Passed|
|Independent simulators|1996a0a passive LIF, 0e4ce37 signed current comparison, network.json|Passed within specified scope|
|Queue and scale|ceadac0, tests/unit/sparse.test.ts, scale files|100k headless demonstration|
|Experimental baselines|4c524da, cbfc4b3, 0e4ce37, 634df98|Completed with negative follow-ups|
|Data engineering|4b4c3f1 failure, 9c2113f corrected ingestion and results|Four transfer donors retained|
|Lab and figures|0ce926f, 557648a, 833d9c3, 69d3780|Structural sections, matrix, heatmap and archived studies|
|Reproduction|8c5c13a plus final review record|Release candidate|
|External review|REVIEW.md|Pending human reviewers|

The deferred RC1 proposal was the lower-drive, delayed-readout comparison in OPEN_PROBLEMS.md. Do not use the original near-ceiling result to select a favorable window after scoring.
