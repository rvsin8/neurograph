# Screenshots

From the production build at high quality, with the default circuit and noise. Nothing is retouched. Desktop is 1440 × 900 at 2×, the phone 390 × 844 at 3×. All were drawn by a software renderer, with the clock advanced as at 60 frames per second.

## Desktop

![The whole slice with amber haze over layers 4 and 2/3](overview.jpg)

**Evoked response at 128 ms.** The current came on at 100 ms. Layer 4 has fired and layer 2/3 is answering. Bright cells spiked within the last few milliseconds, and the haze is the local firing rate.

![A basket cell filling the view, with blue and amber contacts around it](cell.jpg)

**One cell up close at 134 ms.** L23PV-02 is an inhibitory basket cell. Contacts that have just delivered input are bright. The plots are this cell's recorded potential, conductances and injected current.

![The slice with little activity in layer 2/3, beside a table of rates](connectivity.jpg)

**Connectivity at 140 ms.** The pathway from layer 4 to layer 2/3 is cut. The grey curves are the intact copy of the circuit, which receives the same input and the same noise.

![The slice between the experiment and the key](inhibition.jpg)

**Inhibition at 372 ms.** Every inhibitory synapse was reduced to 25% at 100 ms. The key on the right says what each kind of light means.

![The slice with four ringed cells, beside a table and a small plot that compare the model with a recording](silencing.jpg)

**Silencing at 344 ms.** A current holds down the four Martinotti cells of layer 2/3, marked by ivory rings. On the left, what Xu et al. (2013) recorded when they silenced these cells, and what the model does over 20 noise seeds: the effect has the right sign and is much too small.

![A labelled pyramidal cell among the cells it is connected to](subnetwork.jpg)

**Only connected cells.** L23E-12 with its 22 partners at 131 ms, some of them outside this view. The other cells are hidden but still simulated.

## Phone

| Scene | Inspector | Experiment |
|---|---|---|
| ![The slice above the timeline](mobile-scene.jpg) | ![A cell's plots in a sheet](mobile-inspector.jpg) | ![An experiment's result in a sheet](mobile-experiment.jpg) |

## Research candidate

Run `node research/gallery.ts` after the production build. The population-map and section images use seed 7, noise 1, the evoked protocol paused at 128.0 ms and spike digest 8d28f69e. The former highlights L5 pyramidal cells and displays structural pairs and recorded test spikes. The section spans z = −20 to +20 µm. These are actual Chromium captures, unretouched. Rendering quality can vary by device.
