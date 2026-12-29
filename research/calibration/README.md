# Why the fitted neuron went quiet

**The old LIF emitted 54 spikes. Only 15 matched a recording within 5 ms.** In a separate exploratory study, calibrating each cell reduced count and voltage errors for the adaptive model. The predicted times still scored about the same as shifting the whole spike train. **Do not promote this model to the network.**

[Plan before extraction](https://github.com/rvsin8/neurograph/commit/79487102bdcdb18414c6deb4ec631b5fbc34e5e1) · [Input correction](INPUTS.md) · [Every forecast and interval](results.json) · [Independent calculation](verify.py) · [Data notice](../fidelity/NOTICE.md)

## 1. What happened on the original 16 mice?

Run [audit.mjs](audit.mjs) to reconstruct the [fitted LIF](../pilot/results/lock.json) on each of the 63 one-second Long Square commands. The [source traces](../../public/pilot/) include the command, recorded voltage change, detected events and model outputs. See also the [original event audit](../audits/ng-allen/events/README.md). The 94-neuron browser simulation is a separate synthetic circuit.

The voltage change under steady current approaches I/G. The fitted threshold is 31.553 mV above rest. With leak 6.733 nS, crossing requires **more than 212.44 pA** from rest. The membrane time constant C/G is 53.50 ms. The published parameters therefore rule out firing on 54 of 63 steps. The original exact integrator and this relative-voltage replay give identical events.

| Current, pA | Commands | Recorded | Emitted | Matched ±5 ms |
|---|---:|---:|---:|---:|
| −90 or −70 | 16 | 0 | 0 | 0 |
| 70 | 16 | 46 | 0 | 0 |
| 150 | 16 | 324 | 0 | 0 |
| 190 | 4 | 133 | 0 | 0 |
| 210 | 2 | 151 | 0 | 0 |
| 230 | 9 | 265 | 54 | 15 |

At 230 pA the LIF emitted the same six events every time at 137.7, 284.7, 431.7, 578.7, 725.7 and 872.7 ms. Recorded counts ranged from 0 to 114. First recorded spikes on the eight active 230 pA sweeps occurred 5.085–24.04 ms after onset. Changing the matching window cannot recover spikes never emitted.

Of 33 active sweeps, 25 got no prediction. Across all 63 sweeps there were 904 misses, 39 false positives, 27.8% precision and 1.63% recall. Pooled F1 was 0.031. The study's 0.015 is an equal-donor mean of active-sweep F1. It answers a different aggregation question.

The [old score](../pilot/metrics.py) charged 0.1 mV-equivalent per spike of absolute count error on these one-second steps and nothing for timing directly. Reducing voltage RMSE by 1 mV could offset ten extra missing spikes. That explains how a silent fit could win. It does not uniquely explain the fitted parameters. The population model also saw the same inputs for very different cells.

## 2. Can calibration fix it?

One bounded [development experiment](PLAN.md) on 12 previously used mice. Each supplied its negative and strongest steps for calibration. The 21 intermediate steps provided 264 recorded spikes. Fourteen steps from ten mice were active. Pooled fits used only the other 11 calibration pairs. Cell fits used only their own pair. No original test donor entered the search. The published comparator already used these development mice. Treat it as descriptive. These results cannot estimate fresh-donor accuracy or performance on another waveform.

The new objective scores count, first-spike latency and timing along with voltage. The [adaptive neuron](model.mjs) raises its threshold after a spike and lets it decay. It cannot change the first spike for otherwise identical parameters. The two families used the same 512-point budget. This is a small custom experiment motivated by [Teeter et al. (2018)](https://pubmed.ncbi.nlm.nih.gov/29459723/). It does not reproduce their model suite.

| Model and fit | Emitted | Pairs | Active F1 | Shift F1 | Count MAE | RMSE mV | Missed active /14 | False active /7 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Published LIF | 0 | 0 | .000 | .000 | 13.08 | 10.40 | 14 | 0 |
| Pooled LIF, old loss | 0 | 0 | .000 | .000 | 13.08 | 10.72 | 14 | 0 |
| Pooled LIF, joint | 158 | 18 | .048 | .071 | 14.50 | 9.68 | 7 | 2 |
| Cell LIF, old loss | 75 | 35 | .058 | .067 | 9.83 | 7.45 | 11 | 0 |
| Cell LIF, joint | 112 | 48 | .097 | .102 | 7.33 | 8.08 | 9 | 0 |
| Pooled adaptive, joint | 168 | 21 | .086 | .064 | 15.04 | 12.47 | 3 | 4 |
| **Cell adaptive, joint** | **137** | **57** | **.105** | **.101** | **7.96** | **6.76** | **9** | **0** |

The unit of uncertainty is a mouse. Timing uses active sweeps within each mouse. Count and unmasked voltage include silent sweeps. Totals are unweighted. Shift F1 averages 99 circular offsets preserving counts and cyclic spacing. A high firing rate alone can create matches. The control tests alignment to these commands, with no assumption that each spike is independent.

**The joint screen failed.** Paired 95% percentile intervals below use 10,000 resamples, nearest ranks 250 and 9,750. Folds share training data. These small-sample intervals are descriptive.

| Cell adaptive minus comparator | Difference | 95% interval | Gate |
|---|---:|---:|---|
| Active F1 vs pooled adaptive | +.019 | [−.057, +.101] | Fail |
| Active F1 vs cell joint LIF | +.008 | [−.061, +.070] | Fail |
| Active F1 vs own shifts | +.004 | [−.024, +.030] | Fail |
| Count MAE vs pooled adaptive | −7.08 | [−10.50, −3.54] | Absolute MAE 7.96 exceeds 5 |
| Voltage RMSE vs cell old-loss LIF | −0.69 mV | [−1.94, +0.40] | Pass |

Coverage passed. Average voltage RMSE also fell by 5.71 mV versus pooled adaptive [−8.59, −3.04]. The calibrated model made fewer false alarms while missing more active sweeps. The simpler cell joint LIF had lower count error. Using the new loss alone increased pooled LIF firing from zero to 158 events but worsened count MAE. No arm establishes accurate spike timing.

![Observed and predicted events on every active intermediate current](raster.svg)

[Figure generator](raster.mjs) · [Recorded events and signals](development.json.gz) · [Forecasts, sweep keys and selected indices](results.json) · [Original file IDs and hashes](../pilot/results/development.json)

**Where it still fails.** The cell adaptive model matched the first event within 5 ms on 3 of 14 active sweeps (donor mean 0.25). Nine active sweeps containing 82 events fell below their fitted thresholds, including all seven active 70 pA sweeps with 74 events. Mouse 325632924 fired 33 times at 70 pA. Its estimated threshold was 70.206 pA. Two high-rate sweeps account for 46 of the 57 matches. These are post hoc diagnostics. A stronger pulse and a negative pulse leave room for large near-threshold errors. Spike-triggered adaptation cannot rescue a cell that never reaches its first spike.

A future test should bracket firing onset using separate calibration steps and compare against the same models with equal response access. Evaluate on independently reserved, repeated fluctuating commands and compare with repeat reliability and shifted timing. Acquire a new cohort or an independently specified source before testing. The three prior test sets stay closed.

## 3. Reproduce or use the experimental predictor

From the repository root with Node 24.22.3 and Python 3.12, no downloads or package installs are needed for replay.

~~~sh
node --test research/calibration/test.mjs
node research/calibration/audit.mjs
node research/calibration/run.mjs --check
python3 research/calibration/verify.py
node research/calibration/raster.mjs | diff - research/calibration/raster.svg
~~~

[calibrateCell](cell.mjs) accepts two responses from the same cell. Each object contains 10,000 current samples in pA at 0.1 ms, 1,000 baseline-relative mean voltage samples in mV at 1 ms and sorted upward −20 mV crossing times in ms with 2 ms separation. Its returned function accepts only the next current array. The output gives the three cell models, their steady threshold currents, voltage changes and event times. A reproducible example follows.

~~~js
import { development } from './research/calibration/data.mjs';
import { partition } from './research/calibration/experiment.mjs';
import { calibrateCell } from './research/calibration/cell.mjs';

const { pairs, targets } = partition(development());
const predict = calibrateCell(...pairs[0]);
const forecast = predict(targets[0][0].current);
console.log(forecast.cellAdaptive.events);
~~~

The offline search uses 24,576 calibration simulations and 147 forecasts. A [hosted CPU replay](https://github.com/rvsin8/neurograph/actions/runs/52445479509) took 1.22 s for input validation, search and scoring in one run. This is a cost observation. No GPU claim. The Python check independently integrates selected parameters with explicit spike history, matches with dynamic programming, verifies all 147 predictions against the frozen scores and recomputes primary timing intervals. It does not independently search the grid or constitute external human review.

### Provenance and corrections

The [input note](INPUTS.md) corrects the mistaken cache path before extraction. The [acquisition job](https://github.com/rvsin8/neurograph/actions/runs/52444797928) checked all original files and derived signals. To re-extract with the versions in [the fidelity guide](../fidelity/README.md), run `python research/fidelity/development_cache.py /absolute/external/nwb/cache /tmp/development.json.gz` with a new output path. The checked-in cache contains derived signals from the Allen Cell Types Database, Allen Institute for Brain Science, for noncommercial research. [Terms and attribution](../fidelity/NOTICE.md). The code license does not extend to these recordings.

An [initial run](https://github.com/rvsin8/neurograph/actions/runs/52445166502) indexed the upper percentile at 974 rather than 9749 (zero-based). The [correction](https://github.com/rvsin8/neurograph/commit/9d033d1e7e88de8ee353075efaa410be12dacddf) added a regression test. All selected indices, forecast events, point estimates and gate decisions were unchanged. No model or target changes followed scoring.
