# Why the lowest error missed the spikes

**NeuroGraph · NG-Allen-1 · Mouse electrophysiology · 28 December 2026**

![A one-second 150 pA step evokes 20 spikes in the mouse recording. The simulated voltage stays below the fitted threshold and produces zero spikes.](sweep-36.png)

**Figure 1.** The mouse cell fired 20 times during a 150 pA current step. The fitted leaky integrate-and-fire (LIF) model stayed silent. Its voltage rose toward 22.28 mV above rest, short of the 31.55 mV needed to fire. The scoring rule charged just 2 mV-equivalent for the 20 Hz rate error and gave spike timing no weight. With the smallest voltage error, this model still earned the best combined score.

## One recording, four predictions

The green line shows measured voltage change from the cell’s pre-step baseline. The orange line shows simulated change from the model’s own rest. Each point averages 1 ms. The dashed threshold applies only to the model. The ticks show event times, detected separately from the binned voltage.

| Prediction for sweep 36 | Voltage RMSE (mV) | Spikes vs. 20 recorded | Absolute rate error (Hz) | Matches within ±5 ms | Loss (mV-equivalent) |
|---|---:|---:|---:|---:|---:|
| Fitted LIF | 8.11 | 0 | 20 | 0 | 10.11 |
| Wide LTS | 9.23 | 1 | 19 | 1 | 11.13 |
| Constrained LTS | 17.20 | 11 | 9 | 2 | 18.10 |
| Original LTS | 19.43 | 16 | 4 | 2 | 19.83 |

LTS means low-threshold spiking. The original LTS model came closest to the spike count, yet only two of its spikes aligned with recorded events. We scored each prediction with voltage RMSE plus 0.10 mV per Hz of absolute rate error. Smaller is better.

## What held across donors

On 63 one-second steps from 16 held-out mice, the fitted LIF model produced **54 spikes against 919 recorded**. Just **15** paired one-to-one within ±5 ms. That leaves 904 unmatched recorded spikes and 39 unmatched predictions. The model had the lowest donor-averaged loss (11.07 mV-equivalent). Its mean F1 on steps with recorded firing was 0.015, averaged within each of the 15 active donors and then across donors.

For this fit, a sustained current must exceed 6.733 nS × 31.553 mV ≈ **212.44 pA** to drive a cell from rest to threshold. On 25 of the 33 steps where a mouse cell fired, the current stayed below that boundary. Those 25 steps contained 654 recorded spikes. On the nine 230 pA steps the model always fired six times, while measured counts ranged from 0 to 114. A single set of parameters driven by the same current cannot predict that spread.

The constrained model beat the original by the required margin in 16 of 16 donors and beat each fitted alternative in 0 of 16. **The prespecified joint claim failed.** The threshold explains the fitted LIF model’s silence. This comparison cannot establish that changing the loss would fix it.

## Scope and provenance

The [original event audit](../../research/audits/ng-allen/events/README.md) retains its prespecified silent example, donor 322489543, sweep 21. For the figure here, we used the lowest-numbered active Long Square sweep from the first test donor in the frozen ranking. This descriptive choice was made after the study and did not change scoring. Donor 325632911, specimen 328015342, file 491199825, sweep 36. Recorded spikes are upward −20 mV crossings at native resolution with 2 ms dead time. Simulated events use the right edges of 0.1 ms steps.

This is a replay of archived mouse recordings and locked model predictions. The interactive sensory circuit simulates network activity separately. The exploratory mouse M1 experiment tests a different question. Neither circuit supplies these recordings. No clinical or diagnostic use.

[Original protocol](../../research/pilot/PROTOCOL.md) · [Frozen predictions and measurements](../../public/pilot/325632911.json.gz) · [Sweep scores](../../research/pilot/results/sweeps.csv) · [Model lock](../../research/pilot/results/lock.json) · [Original review release](https://github.com/rvsin8/neurograph/tree/fee2d9ae7c73377067492e9f8c89c7091905176b/research/pilot)

Source data from the Allen Institute for Brain Science, [Allen Cell Types Database](https://celltypes.brain-map.org/). [Attribution and use notice](../../public/pilot/NOTICE.txt). The Allen Institute did not review or endorse this analysis.
