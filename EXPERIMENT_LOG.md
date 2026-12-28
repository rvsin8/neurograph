# Experiment log · 0.2.0-rc.1

See research/protocol.md for the frozen questions, stopping rules, estimators and splits. Internal commits establish order, without external preregistration. CI uses the archived simulations for analysis checks. Regenerating the simulations is a separate task.

## E1 · Does a single current gain improve prediction?

4c524da specified one Allen cell. The nominal low-threshold model was initialized at rest without synapses or noise. Nine odd sweeps trained a gain from 36 choices. Nine even sweeps tested it. Fitted gain 1.30, test mean absolute count error 2.44 versus 9.00 at unity and 8.73 with affine least squares. Bootstrap differences were −6.56 [−12.00, −1.44] and −6.28 [−10.19, −2.29] spikes. Both prospective bounds passed on this cell.

The post hoc threshold-linear challenge (cbfc4b3) beat scaled LTS with 0.87 MAE. Scaled minus hinge was +1.57 [0.09, 3.24]. The original affine baseline was weak because it allowed negative counts.

## E2 · Can a decoder identify which L4E cells received input?

4c524da specified wiring 7, disjoint inputs, fixed and refit readouts. Trial pairs share settled state, noise and arm-specific graph. Each pair contributes its mean correctness. The linear ridge readout centers counts on training data and predicts the positive label above zero. No cellular synapses are trained.

|Condition|Test accuracy|95% interval over noise pairs|
|---|---:|---:|
|Intact pattern|98.75%|96.25–100%|
|Intact sum|71.25%|63.75–78.75%|
|307 pairs cut, refit|88.75%|82.50–95.00%|
|Same mask, fixed decoder|63.75%|57.50–71.25%|
|All pairs cut|50%|50–50%|

Intact minus sum was 27.5 points [18.75, 35.0]. Intact minus partial refit was 10 points [2.5, 17.5]. Removing all connections makes both inputs identical outside the stimulated pool. Chance accuracy follows by construction.

## E3 · Are full circuits necessary?

0e4ce37 added a direct-only ablation and wiring seeds 8–19, each with its own mask. Mean full accuracy 97.60%, sum 64.06%, lesion refit 97.19%, lesion frozen 80.42%, direct only 98.33%. Paired bootstrap over wiring seeds, holding the noise set fixed, gave full minus direct −0.73 [−1.98, 0.31] percentage points. No support for an advantage of the full network. The lesion cost shrank to 0.42 [−1.98, 3.13] points after refitting, versus 17.19 [12.81, 22.19] points frozen. The single-graph refitted deficit failed to generalize. Near-ceiling accuracy and a changed baseline under deletion limit interpretation.

## E4 · Does the gain transfer?

634df98 froze a separate donor test. Three cells initially passed. A fourth had contradictory unit attributes. 4b4c3f1 archives that failed ingestion. Applying the official AllenSDK IVSCC 1.0 rule recovered 17 commands without changing QC criteria. 67 commands across four independent donors, one excluded download. Equal-donor MAEs were 11.18 fitted, 8.95 nominal and 12.21 hinge. Fitted minus nominal +2.23 [−2.98, 8.53], fitted minus hinge −1.03 [−1.73, −0.13]. The joint criterion failed. These are conditional percentile intervals with few resampling units. No generalization to the wider population is established.

## Archived outputs

research/results/study.json, pairs.json, transfer.json, replication.json and wiring-8.json through wiring-19.json contain the primary numbers and per-trial features. File names ending in failed.json are historical failure records. The current display pins the archived evidence to 9c2113f. All shell stages run from the repository root.
