# The model

NeuroGraph simulates 94 spiking neurons in a block of model cortex 1320 µm wide, 320 µm thick and 900 µm deep. This page gives every equation and constant, says where each came from, and lists the numbers you can check it against. What the model cannot tell you is in [LIMITATIONS.md](LIMITATIONS.md).

All of it lives in [`src/sim`](../src/sim), which has no dependencies and knows nothing about drawing.

## Published, chosen or tuned

| Quantity | Status | Basis |
|---|---|---|
| Membrane parameters of the four cell types | Published | Izhikevich 2007, chapter 8 |
| Branching balance of pyramidal and stellate dendrites | Published | Cuntz et al. 2010 |
| Conduction velocity, 0.3 m/s | Chosen within a measured range | 0.07 to 0.47 m/s in mouse barrel cortex slices (Scheuer et al. 2023), about 0.4 m/s along layers in rat slices (Telfeian and Connors 2003) |
| Synaptic decay, reversal potentials, release latency | Chosen | Conventional round values for AMPA and GABA-A |
| Which population connects to which | Chosen | The canonical microcircuit (Douglas and Martin 2004) and dense, unspecific inhibition (Packer and Yuste 2011; Fino and Yuste 2011; Fino et al. 2013) |
| Connection probabilities and contact counts | Chosen | Not fitted to measured counts. For those, see Lefort et al. 2009 |
| Connection strengths and background input | Tuned | So that the circuit is quiet at rest and passes a volley from layer to layer |
| Cell numbers and layer depths | Chosen | Few enough to draw every cell in full. Depths approximate mouse somatosensory cortex |

## Neurons

Each neuron is one electrical compartment, described by Izhikevich's 2007 model with conductance-based synapses:

$$C\dot v = k\,(v - v_r)(v - v_t) - u + g_E (E_E - v) + g_I (E_I - v) + I_\mathrm{inj}$$

$$\dot u = a\,[\,b\,(v - v_r) - u\,]$$

When $v$ reaches $v_\mathrm{peak}$, a spike is recorded, $v$ is set to $c$ and $d$ is added to $u$.

| Type | Used for | Fig. | C pF | k nS/mV | v<sub>r</sub> mV | v<sub>t</sub> mV | v<sub>peak</sub> mV | a 1/ms | b nS | c mV | d pA |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Regular spiking | L2/3 E, L4 E | 8.12 | 100 | 0.7 | −60 | −40 | 35 | 0.03 | −2 | −50 | 100 |
| Intrinsically bursting | L5 E | 8.19 | 150 | 1.2 | −75 | −45 | 50 | 0.01 | 5 | −56 | 130 |
| Low-threshold spiking | L2/3 SST, L5 SST | 8.25 | 100 | 1 | −56 | −42 | 40 | 0.03 | 8 | −53 | 20 |
| Fast spiking | L2/3 PV, L4 PV, L5 PV | 8.27 | 20 | 1 | −55 | −40 | 25 | 0.2 | – | −45 | – |

Two types depart from the common form, as they do in the book:

- **Low-threshold spiking.** The spike is cut off at $v_\mathrm{peak} - 0.1u$, the reset is $c + 0.04u$, and $u$ is capped at 670 pA.
- **Fast spiking.** $\dot u = a\,[U(v) - u]$, with $U = 0$ below −55 mV and $U = 0.025\,(v + 55)^3$ above.

Cells of one type are not clones. C and a vary by 5%, d by 6% and v<sub>t</sub> by 0.9 mV (standard deviations, truncated at 2.5).

## Populations

| Population | Label | Cells | Soma depth | Dynamics |
|---|---|---|---|---|
| L2/3 pyramidal | L23E | 28 | 175–400 µm | Regular spiking |
| L2/3 basket | L23PV | 5 | 190–400 µm | Fast spiking |
| L2/3 Martinotti | L23SST | 4 | 240–400 µm | Low-threshold spiking |
| L4 spiny stellate | L4E | 24 | 440–575 µm | Regular spiking |
| L4 basket | L4PV | 6 | 440–575 µm | Fast spiking |
| L5 pyramidal | L5E | 18 | 640–830 µm | Intrinsically bursting |
| L5 basket | L5PV | 5 | 630–840 µm | Fast spiking |
| L5 Martinotti | L5SST | 4 | 630–800 µm | Low-threshold spiking |

Layers are drawn at 0–130 (L1), 130–420 (L2/3), 420–590 (L4) and 590–900 µm (L5).

## Shape

Dendrites and axons are grown, not traced. Target points are scattered in the territory a cell type occupies, and a tree is built that reaches all of them while balancing total cable against path length to the soma (Cuntz et al. 2010). The balancing factor is 0.7 for layer 2/3 pyramidal cells, 0.6 for layer 4 stellate cells and 0.5 for layer 5 pyramidal cells, as fitted in that paper. Interneurons use 0.8 (basket) and 0.75 (Martinotti), chosen by eye.

Axons grow after the wiring is decided. Each one starts as a trunk typical of its type and extends to exactly the contacts its cell makes, with a balancing factor of 0.32 (excitatory) or 0.26 (inhibitory). Of the 688 axon tips in circuit 7, 640 end in a synapse of the model. The other 48, at most one per cell, are where a trunk runs on past its last contact.

Every cell can be saved as an SWC file from the inspector.

## Wiring

Two cells connect with probability $p\,e^{-r^2 / 2\sigma^2}$, where $r$ is the distance between them along the layers. A connection has several contacts, which share its conductance equally. Contact sites are drawn at random on the part of the target cell that the rule names, preferring places the axon reaches cheaply. The conductance of each connection varies log-normally (σ 0.22).

*Lands on* names the part of the target cell, never closer than 24 µm along a dendrite:

- **dendrite:** anywhere on the dendrites
- **basal:** basal dendrites and the first 190 µm of the apical one
- **apical:** the first 330 µm of the apical dendrite
- **tuft:** apical dendrite within 250 µm of the surface and at least 50 µm above the cell body
- **soma:** the cell body itself (72% of contacts) or the first 46 µm of a dendrite

*Built* is what these rules produce in circuit 7: the number of connections, and the share of all possible pairs. It is far below p because most pairs are further apart than σ.

| From | To | p | σ µm | Contacts | g nS | Lands on | Built |
|---|---|---|---|---|---|---|---|
| L4 E | L4 E | 0.34 | 200 | 2–3 | 1.5 | dendrite | 51 (9%) |
| L4 E | L4 PV | 0.72 | 230 | 2–3 | 1.5 | dendrite | 24 (17%) |
| L4 E | L2/3 E | 0.62 | 200 | 2–3 | 3.0 | basal | 111 (17%) |
| L4 E | L2/3 PV | 0.5 | 210 | 2 | 0.9 | dendrite | 21 (18%) |
| L4 E | L5 E | 0.12 | 180 | 2 | 3.0 | apical | 15 (3%) |
| L2/3 E | L2/3 E | 0.26 | 230 | 2–3 | 1.5 | basal | 60 (8%) |
| L2/3 E | L2/3 PV | 0.62 | 230 | 2–3 | 1.2 | dendrite | 40 (29%) |
| L2/3 E | L2/3 SST | 0.62 | 230 | 2–3 | 2.4 | dendrite | 21 (19%) |
| L2/3 E | L5 E | 0.56 | 220 | 2–3 | 7.0 | basal | 83 (16%) |
| L2/3 E | L5 PV | 0.3 | 200 | 2 | 0.9 | dendrite | 10 (7%) |
| L5 E | L5 E | 0.24 | 240 | 2–3 | 4.2 | basal | 25 (8%) |
| L5 E | L5 PV | 0.62 | 230 | 2–3 | 1.5 | dendrite | 17 (19%) |
| L5 E | L5 SST | 0.66 | 230 | 2–3 | 2.6 | dendrite | 22 (31%) |
| L5 E | L2/3 E | 0.06 | 180 | 2 | 1.4 | basal | 5 (1%) |
| L4 PV | L4 E | 0.7 | 200 | 3–5 | 3.0 | soma | 25 (17%) |
| L4 PV | L4 PV | 0.5 | 200 | 2 | 1.4 | soma | 3 (10%) |
| L4 PV | L2/3 E | 0.14 | 150 | 2–3 | 1.8 | soma | 2 (1%) |
| L2/3 PV | L2/3 E | 0.7 | 200 | 3–5 | 3.0 | soma | 19 (14%) |
| L2/3 PV | L2/3 PV | 0.5 | 200 | 2 | 1.4 | soma | 2 (10%) |
| L2/3 SST | L2/3 E | 0.65 | 200 | 2–4 | 2.0 | tuft | 18 (16%) |
| L2/3 SST | L2/3 PV | 0.4 | 180 | 2 | 0.9 | dendrite | 4 (20%) |
| L5 PV | L5 E | 0.7 | 200 | 4–6 | 5.0 | soma | 12 (13%) |
| L5 PV | L5 PV | 0.5 | 200 | 2 | 1.4 | soma | 0 (0%) |
| L5 SST | L5 E | 0.65 | 210 | 3–5 | 3.6 | tuft | 13 (18%) |
| L5 SST | L2/3 E | 0.25 | 180 | 2–3 | 1.6 | tuft | 10 (9%) |

Circuit 7 has 613 connections and 1,614 contacts, on 240 mm of dendrite and 150 mm of axon. Other circuit seeds give other circuits by the same rules.

## Synapses and delays

A spike that arrives adds the contact's conductance to $g_E$ or $g_I$ of the target cell, which decays with τ<sub>E</sub> = 5 ms or τ<sub>I</sub> = 9 ms. Excitation reverses at 0 mV and inhibition at −75 mV.

The delay of a contact is measured on the drawing:

$$\text{delay} = \frac{\text{length of axon from soma to contact}}{300\ \text{µm/ms}} + 0.5\ \text{ms}$$

In circuit 7 delays run from 0.6 to 4.2 ms, with a median of 1.7. This is what keeps the picture honest. A light travels along the drawn axon at conduction velocity, and the contact flashes 0.5 ms after the light reaches it, in the step in which the model delivers the conductance. Unit tests hold every arrival to within half a step, and the drawn length of each axon to within 1% of the modelled one, at every level of detail.

## Background input

Each cell receives independent Poisson events at 700 per second (excitatory) and 300 per second (inhibitory), standing in for the tissue that is not simulated. The conductance per event depends on the cell type:

| Type | Excitatory nS | Inhibitory nS |
|---|---|---|
| Regular spiking | 0.42 | 0.50 |
| Intrinsically bursting | 1.52 | 1.20 |
| Low-threshold spiking | 0.74 | 0.50 |
| Fast spiking | 0.39 | 0.35 |

## One step

Events fall on a 0.1 ms grid. In each step the engine:

1. delivers the synaptic events whose delay ends now;
2. adds background events;
3. sets the injected current;
4. integrates every cell, holding conductances constant, then decays them exactly;
5. hands new spikes to the delay queue.

Within a step the membrane equation is solved semi-implicitly, explicit in the quadratic current and implicit in the synaptic conductances. Two sub-steps are taken below $v_t - 4$ mV and twenty above, where the quadratic term blows up, and the moment of reset is interpolated inside its sub-step. A plain 0.1 ms Euler step would lose about a fifth of the spikes of the fast-spiking cells.

`npm run validate` compares this with a solution that takes 50 times as many sub-steps. Single cells, constant current for 500 ms:

| Cell | Current | Spikes, engine / reference | Shift of the last spike |
|---|---|---|---|
| Regular spiking | 150 pA | 12 / 12 | 0.2 ms |
| Intrinsically bursting | 500 pA | 7 / 7 | 0.2 ms |
| Low-threshold spiking | 250 pA | 23 / 23 | 0.5 ms |
| Fast spiking | 200 pA | 41 / 41 | 1.1 ms |

In the full network a small error soon changes which cell fires when, as it would in any recurrent network, so there the comparison is statistical. The network mean over six noise seeds is 282.5 spikes per second, against 282.7 with twice and 280.2 with five times the sub-steps.

## Reproducibility

A run is fixed by the circuit seed, the noise seed and the list of interventions with their times. Frame rate, playback speed, pausing and scrubbing have no effect, because the engine only ever counts steps.

- **Noise has no state.** The background a cell receives in a step is a hash of seed, cell and step. Nothing you do to the circuit can shift it, which is also what makes the control circuit an exact twin.
- **Arithmetic is portable.** The core uses only +, −, ×, ÷ and square root, whose results IEEE 754 fixes to the last bit, and its own exponential, logarithm, sine and cosine. The versions built into JavaScript may differ between browsers.
- **Every spike enters a fingerprint.** Equal fingerprints at equal times mean equal spike trains. The Simulation panel shows it, and so does the downloaded run.

These values belong to noise seed 2024 with 320 pA injected into layer 4 for 15 ms from 100 ms, after one simulated second. They came out identical under V8 (Node, Chrome) and JavaScriptCore (Bun, Safari's engine). Unit tests pin the spike fingerprints.

| Circuit | Spikes | Spike fingerprint | Digest of axon lengths | Digest of final voltages |
|---|---|---|---|---|
| 7 | 346 | `000b14ab` | `fbf34b90` | `d3868ee8` |
| 1 | 343 | `ba60557f` | `ce71dc30` | `fe573440` |
| 42 | 272 | `722c155d` | `ea384e52` | `c8a844d8` |

## What the circuit does

Circuit 7, means over 10 noise seeds. The volley is the default one: 320 pA into all layer 4 excitatory cells for 15 ms.

| Population | Rate at rest, Hz | First spike after onset, ms | Cells that fire within 60 ms |
|---|---|---|---|
| L4 E | 1.7 | 11.0 | 100% |
| L4 PV | 3.1 | 14.4 | 73% |
| L2/3 PV | 7.7 | 16.8 | 100% |
| L2/3 E | 2.0 | 24.9 | 83% |
| L5 E | 3.3 | 34.5 | 83% |
| L5 PV | 10.1 | 35.3 | 88% |
| L2/3 SST | 5.0 | 35.8 | 80% |
| L5 SST | 5.6 | 47.9 | 97% |

The first spike is the median over the cells that fire. Activity climbs from layer 4 to layer 2/3 and then descends to layer 5, where the Martinotti cells come last. `node scripts/tune.ts 7 10` prints these numbers.

## The three experiments

Each experiment runs two copies of one circuit on the same noise. The test copy gets the manipulation and the control copy does not, so the two are bit-identical until it begins and every later difference was caused by it. Both start with every cell at rest, followed by 200 ms that are discarded.

`node scripts/experiments.ts 7 20` repeats each at its default settings over 20 noise seeds and prints the mean difference with a 95% confidence interval (paired t). The button *Repeat with 20 noise seeds* does the same in the browser.

**Evoked response.** 320 pA into all 24 layer 4 excitatory cells for 15 ms. Rates over the 60 ms from the start of the current.

| Rate, Hz | Control | Stimulated | Difference |
|---|---|---|---|
| L4 E | 0.9 | 24.2 | +23.3 ± 0.7 |
| L2/3 E | 1.3 | 16.6 | +15.3 ± 0.5 |
| L5 E | 2.9 | 19.1 | +16.3 ± 0.9 |

**Connectivity perturbation.** The same volley in both copies, with the layer 4 to layer 2/3 pathway cut in one. Layer 4 answers as before. Layers 2/3 and 5 fall almost silent, although layer 5 still has its direct input from layer 4.

| Rate, Hz | Intact | Cut | Difference |
|---|---|---|---|
| L4 E | 24.2 | 24.2 | 0.0 ± 0.0 |
| L2/3 E | 16.6 | 1.0 | −15.7 ± 0.6 |
| L5 E | 19.1 | 3.1 | −16.0 ± 1.0 |

The difference in layer 4 is exactly zero, not merely small. The only way back from layer 2/3 would be a connection onto layer 4, and the wiring has none.

**Excitation and inhibition.** All GABA-A conductances reduced to 25% at 100 ms, with nothing injected. Measured over the following 400 ms.

| Measure | Unchanged | Rescaled | Difference |
|---|---|---|---|
| Excitatory rate, Hz | 2.0 | 9.6 | +7.6 ± 0.1 |
| Inhibitory rate, Hz | 5.9 | 22.0 | +16.1 ± 0.4 |
| Synchrony χ | 0.14 | 0.18 | +0.04 ± 0.01 |
| g<sub>I</sub> / g<sub>E</sub> onto excitatory cells | 0.79 | 0.21 | −0.58 ± 0.01 |

## Other circuits

Circuit 7 is the one on show, and the strengths were tuned on it. To see whether the findings depend on it, `node scripts/robustness.ts 1 12 10` runs all three experiments in 12 circuits with 10 noise seeds each. The layers fired in the order 4, 2/3, 5 in all 120 runs. The table gives the smallest and largest circuit.

| | Control | Test |
|---|---|---|
| Latency of L4 E, L2/3 E and L5 E, ms | | 10.7–11.1, 25.6–32.4, 35.7–41.8 |
| L2/3 E rate with L4 E → L2/3 E cut, Hz | 13.2–17.7 | 0.4–1.2 |
| L5 E rate with L4 E → L2/3 E cut, Hz | 15.7–22.9 | 2.9–4.5 |
| Excitatory rate with inhibition at 25%, Hz | 1.4–2.1 | 9.0–10.6 |
| Inhibitory rate with inhibition at 25%, Hz | 5.0–7.4 | 20.1–24.4 |
| Synchrony χ with inhibition at 25% | 0.13–0.14 | 0.16–0.19 |

## How things are measured

- **Rate** is spikes per cell per second in a window. Plotted rates are smoothed with a causal alpha kernel (τ 4 ms), so the value at a moment never depends on later spikes.
- **Latency**, in the app, is the median time to first spike over the whole population. Cells that stay silent count as later than the window, so it is the time by which half of the cells have fired.
- **Synchrony** χ compares the variance of the mean membrane potential with the mean variance of single cells, and takes the square root (Golomb and Rinzel 1994). It is 0 for independent cells and 1 for identical ones.
- **Confidence intervals** describe variation over background noise in one circuit. They say nothing about other circuits, let alone other brains.

## Sources

Papers marked with an asterisk were behind hosts this project's build environment could not reach. What is said about them comes from their abstracts and indexed summaries, not from the full text.

- Cuntz H, Forstner F, Borst A, Häusser M (2010) One rule to grow them all: a general theory of neuronal branching and its practical application. *PLoS Comput Biol* 6(8):e1000877. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC2916857/)
- Douglas RJ, Martin KAC (2004) Neuronal circuits of the neocortex. *Annu Rev Neurosci* 27:419–451. *
- Fino E, Packer AM, Yuste R (2013) The logic of inhibitory connectivity in the neocortex. *Neuroscientist* 19:228–237. [Link](https://doi.org/10.1177/1073858412456743) *
- Fino E, Yuste R (2011) Dense inhibitory connectivity in neocortex. *Neuron* 69:1188–1203. *
- Golomb D, Rinzel J (1994) Clustering in globally coupled inhibitory neurons. *Physica D* 72:259–282. *
- Izhikevich EM (2007) *Dynamical Systems in Neuroscience: The Geometry of Excitability and Bursting.* MIT Press. Parameters cross-checked against `izhi2007b.mod` in [NetPyNE](https://github.com/suny-downstate-medical-center/netpyne).
- Lefort S, Tomm C, Floyd Sarria JC, Petersen CCH (2009) The excitatory neuronal network of the C2 barrel column in mouse primary somatosensory cortex. *Neuron* 61:301–316. [Link](https://infoscience.epfl.ch/record/140441) *
- Packer AM, Yuste R (2011) Dense, unspecific connectivity of neocortical parvalbumin-positive interneurons: a canonical microcircuit for inhibition? *J Neurosci* 31:13260–13271. *
- Scheuer KS, Judge JM, Zhao X, Jackson MB (2023) Velocity of conduction between columns and layers in barrel cortex reported by parvalbumin interneurons. *Cereb Cortex* 33:9917–9926. [Link](https://doi.org/10.1093/cercor/bhad254) *
- Telfeian AE, Connors BW (2003) Widely integrative properties of layer 5 pyramidal cells support a role for processing of extralaminar synaptic inputs in rat neocortex. *Neurosci Lett* 343:121–124. [Link](https://pubmed.ncbi.nlm.nih.gov/12759179/) *
