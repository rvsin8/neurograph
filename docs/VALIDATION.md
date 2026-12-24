# Validation

Does the model behave like cortex, or only like its author's idea of cortex? This page compares it with published recordings, using rules written down beforehand.

> **Status:** the measurements, the protocol and the rules below were committed before the model was run against them. The results follow in a later commit.

## What was fixed beforehand

The model itself has not changed since commit `053c6d2`. None of its values was chosen with the studies below in mind.

The published numbers and the rules for a verdict are in [`src/sim/published.ts`](../src/sim/published.ts). All were read in the full text of the papers.

Some answers were known before the rules were written, because the model's behaviour was already described in [MODEL.md](MODEL.md): its rates at rest, the order and delay of the layers, and the silence of layer 5 once layer 4 is cut off. The silencing and driving of interneurons had never been tried. Those are predictions.

## Protocol

Everything runs in circuit 7, the one on show. 200 ms are simulated and discarded first. Rows marked *blind* had no known answer.

| Test | What is done to the model | Rule |
|---|---|---|
| Rates at rest | Nothing, 20 noise seeds of 4 s | The mean of a population lies between the quartiles of the recorded cells |
| Spread of rates between cells | The same runs | Standard deviation divided by mean is at least half the published ratio |
| Irregular firing | The same runs | Mean coefficient of variation of the intervals between spikes above 0.8, as in the full-scale model of Potjans and Diesmann |
| Balance onto layer 5 | The same runs | Ratio of inhibitory to excitatory conductance within 50% of the published charge ratio |
| Latencies | 320 pA into all layer 4 excitatory cells for 15 ms, 200 noise seeds | Delay of layers 2/3 and 5 behind layer 4 within 5 ms of the published one, which is the spread between recorded cells |
| Order of cell types | The same runs | Basket cells first, then excitatory cells, then Martinotti cells, in each layer |
| Size of the response | The same runs | Extra spikes in the first 50 ms between the quartiles of the recorded cells |
| Silencing or driving one interneuron type, *blind* | A constant current into every cell of that type, adjusted until **their own** firing changes as published. 20 noise seeds of 4 s, against the identical run without the current | The change in the pyramidal cells lies in the published 95% interval |
| Silencing all PV cells, *blind* | The same current into every PV cell from 50 ms before the volley until 100 ms after it, adjusted until layer 4 PV cells fall to 55% | Pyramidal cells change by the published amount, and PV cells of layer 2/3 fire **more**, as they did in the recordings |
| Driving all inhibitory cells, *blind* | 0, 10 and 20 pA into every inhibitory cell | Their mean rate in layer 2/3 **falls**, the sign of a network that inhibition keeps stable |
| Switching off layer 4 | The volley, with every output of layer 4 excitatory cells cut | Layer 2/3 falls silent. The response of layer 5 changes by less than half |
| Connection probability | Pairs less than 100 µm apart in 12 circuits | Inside the 95% interval of the published pairs |
| Size of one connection | One spike into a resting cell without background | Within the published quartiles, or within a factor of two of the median |

Two of the studies recorded responses to a visual stimulus. For those, a steady current into layer 4 first brings the interneurons to their published rate.

Verdicts for a published change are *agrees* (inside the interval), *right direction* (outside, but with the same sign and clearly different from zero) or *differs*.
