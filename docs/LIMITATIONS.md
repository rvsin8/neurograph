# Limitations

What NeuroGraph cannot tell you, and what has not been checked. Read this before quoting a number from it.

## The short version

This is a **teaching and exploration model, not a reconstruction of a brain**. Its neurons obey published equations. Its wiring follows textbook principles with values chosen by hand, and its connection strengths were tuned until the circuit behaved. That a volley travels from layer 4 to layer 2/3 to layer 5 is therefore something the model was built to do. It is not evidence that cortex does so.

Compared with recordings, 18 of 56 measurements agree. **Its predictions about interneurons are the weakest part**: silencing them mostly has an effect of the right sign, and far too small a one. [VALIDATION.md](VALIDATION.md) has the details.

What the model is good for: seeing how delay, convergence and inhibition shape a response, testing by intervention which part causes what, and checking that intuition against a control run that differs in exactly one thing.

## Science

**Scale**
- 94 cells stand in for thousands. Single connections are made much stronger than real ones to compensate, so one cell matters far more here than in cortex.
- Cells near the edge of the block have fewer partners. A layer 4 cell receives input from about three others and a layer 5 pyramidal cell from about eight, where a cortical neuron has thousands of synapses.
- 26% of the cells are inhibitory. In neocortex it is roughly 10 to 20% (Almási et al. 2019). Fewer would have left populations of two or three cells.

**Responses are too dense.** After the default input, 83% of layer 2/3 pyramidal cells fire within 60 ms. In the living barrel cortex, layer 2/3 cells respond to a whisker with low and variable probability (Kerr et al. 2007). Read the sequence and its timing, not the firing rates.

**Neurons**
- Each cell is one electrical compartment. A contact on a distant tuft acts on the cell body as strongly and as promptly as one next to it. Dendritic attenuation, delay, calcium spikes and local integration do not exist here.
- Dendrites glow with the potential of their cell body. Their light dims with distance to keep the body legible, not because the voltage does.

**Synapses**
- Only fast AMPA and GABA-A conductances. No NMDA, GABA-B, gap junctions or neuromodulators.
- No plasticity on any time scale. Synapses do not tire, facilitate, learn or rescale.

**Inhibition**
- Only about a tenth of the inhibition that excitatory cells receive at rest comes from cells of the slice. The rest is background that nobody can silence.
- Driving all inhibitory cells makes them fire more. In cortex they fire less, because the excitation they depend on collapses. This circuit is not in that regime.

**What is missing**
- Layer 6, VIP and layer 1 interneurons, glia and blood vessels.
- The thalamus. Injected current stands in for its input, reaches all layer 4 excitatory cells at the same instant, and skips the direct input that layer 5 and inhibitory cells get in cortex. The response is more strictly sequential than a recorded one: layers 2/3 and 5 follow layer 4 after 14 and 24 ms, where recorded cells take less than 2, and layer 5 falls silent without layer 4, where recorded cells do not.
- Feedback onto layer 4. Nothing in this circuit projects back to it, which is why cutting its output leaves it exactly unchanged.
- The rest of the brain, replaced by random events that carry no rhythm and no information.

**The experiments**
- *Connectivity* shows the immediate effect of a lesion. Real tissue adapts.
- *Inhibition* shows loss of control over spontaneous firing. It is not a seizure model. The slider rescales background inhibition too, as a bath-applied blocker would.
- *Silencing* holds cells down with a constant current. Light on an opsin does the same, but reaches some cells more than others.
- The error bars describe background noise in one circuit. With more repeats they shrink as far as you like, and still say nothing about other brains.

The findings do not depend on the circuit on show. In 12 circuits with 10 noise seeds each, the layers fired in the same order in all 120 runs, and cutting the pathway or weakening inhibition had the same effect in every circuit (see [MODEL.md](MODEL.md#other-circuits)). Nor do they depend on the exact strengths: they survived nearly all of 224 variations of twelve parameters by up to a fifth (see [VALIDATION.md](VALIDATION.md#do-the-findings-depend-on-the-exact-parameters)). Larger changes and other wiring rules were not explored.

## Pictures

The light is data. The surfaces are illustration, with these liberties:

- **Contacts are drawn at about twice life size**, or they would vanish.
- **Spines are anatomy, not synapses.** They are sparser than real ones, sit where chance puts them, and take no part in the simulation.
- **Branches are never drawn narrower than about 1.2 pixels.** From afar they are wider than true scale, and dimmed to make up for it.
- **A spike is over in about a millisecond.** Its flash on the cell body is held for roughly two so that you can see it. On the axon only the front of the light marks where the spike is. The tail behind it is there to show direction.
- **The haze is a smoothed firing rate**, with a width and a time constant chosen to look calm. It is not a field potential.
- **Shapes are grown, not traced.** Neurites bend around cell bodies but may pass through each other.
- **Selecting a cell cuts away tissue** between it and you. What is hidden still runs.

## Engineering

**Not checked**
- **Real graphics hardware.** The project was built and tested on a machine without a GPU. The picture was compared on two software drivers, SwiftShader and Mesa, and matches. Frame rates on a laptop or phone are unknown. [PERFORMANCE.md](PERFORMANCE.md) says how to measure them.
- **Firefox and Safari.** Only Chromium was available. The simulation gives identical runs on Safari's JavaScript engine, but the page itself was never opened there.
- **Phones in the hand.** Layout and touch were tested with Chromium's emulation of a phone.
- **Screen readers.** Controls have names and work from the keyboard, but nobody has used the app by ear. The 3D scene has no spoken equivalent beyond the panels, the tables and the search.

**Known limits**
- The recording holds about 4.1 seconds of simulated time. Older states are dropped and cannot be scrubbed to.
- A fingerprint has 32 bits. Two different runs could share one by chance, about once in four billion.
- WebGL 2 with half-float render targets is required for the scene. Without it the plots and experiments still work.
- The console shows one deprecation warning, about `THREE.Clock`. It comes from React Three Fiber, not from this code.

## What would help most

1. Frame times from a MacBook Pro and a mid-range phone, and a look at Safari and Firefox.
2. Thalamic input as a population of its own, reaching layers 4 and 5 and the basket cells. It should mend most of what is wrong with the timing.
3. More of the inhibition from cells of the slice, and stronger excitation among pyramidal cells. That takes more cells, and a recalibration on one part of the published data that is then tested on the rest.
4. Connection probabilities taken from measured data.
5. Short-term plasticity. Depressing basket cell synapses and facilitating input to Martinotti cells would change the timing of inhibition.
6. A second compartment for layer 5 pyramidal cells, so that input to the tuft means something different.

## Sources

- Almási Z, Dávid C, Witte M, Staiger JF (2019) Distribution patterns of three molecularly defined classes of GABAergic neurons across columnar compartments in mouse barrel cortex. *Front Neuroanat* 13:45. [Link](https://doi.org/10.3389/fnana.2019.00045)
- Kerr JND, de Kock CPJ, Greenberg DS, Bruno RM, Sakmann B, Helmchen F (2007) Spatial organization of neuronal population responses in layer 2/3 of rat barrel cortex. *J Neurosci* 27:13316–13328. [Link](https://doi.org/10.1523/JNEUROSCI.2210-07.2007)

Both were read as abstracts and indexed summaries, not in full.
