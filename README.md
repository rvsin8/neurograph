# NeuroGraph

![Ancient Taxila stone relief of carved human figures](docs/project-cover.jpeg)

*Historical cover art: [False Gable Border Relief: Worshippers in Princely Costumes, 2nd–4th century, Taxila (Gandhara), The Metropolitan Museum of Art, 13.96.33](https://www.metmuseum.org/art/collection/search/38792). Public domain (CC0); original museum photograph proportionally resized on a white matte. Not a project result.*

A model of a small piece of cortex that you can watch, disturb and measure in the browser. 94 neurons with full branches, 1,614 synapses, and a spiking simulation that drives every light on screen.

**Review the engineering:** [simulation engine](src/sim/engine.ts) · [architecture](docs/ARCHITECTURE.md) · [model equations](docs/MODEL.md) · [validation and limits](docs/VALIDATION.md). For a local demo, follow [Run it](#run-it). The source checks use the locked Node toolchain; the research evidence has separate offline verifiers.

**Explore a burst.** Run the evoked response, then drag the timeline to 120 ms. The arrow buttons beside the spike counts jump between recorded event times. E and I count all excitatory and inhibitory spikes in the preceding 5 ms, including the current step. Open **Model → Stimulus transfer** for the paired donor recordings. [Interface guide and checks](docs/interface.md)

**[Why 54 predictions for 919 recorded spikes?](research/calibration/README.md)** Only 15 matched within 5 ms. A development-only experiment reduced count and voltage errors through cell calibration. Adaptive timing F1 was 0.105 versus 0.101 after timing shifts. The model failed the screen and stays outside the live network. [See the spike trains](research/calibration/raster.svg)

**NG-Allen-3 · The same noise twice** · [Report and intervals](research/transfer/README.md) · [Paired spike viewer](public/transfer.html) · [Protocol](research/transfer/PROTOCOL.md) · [Independent replication kit for studies 1 and 2](research/replication/README.md)

**A stronger stimulus made timing measurable. The model still failed.** Eight of ten fresh mice had repeat Noise 2 sweeps. All eight fired on both presentations. Timing F1 was 0.741 between repeats and 0.144 for the restricted model, versus 0.138 after shifting its spikes. The model emitted 192 spikes against 480 recorded. One of ten criteria passed. Run `bash research/transfer/check.sh` offline. [Research readiness and unresolved gates](RESEARCH_STATE.md). Independent human replication is outstanding.

[![Donor spike atlas: all eight paired Noise 2 responses and their model predictions. Recordings agree much more closely with repeats, F1 .741 versus model .144.](research/transfer/spike-atlas.svg)](research/transfer/spike-atlas.svg)

The atlas shows every donor, not a selected good trace. Each model raster is drawn once because paired drives produced identical predictions; the totals count both windows. [Figure source](research/transfer/spike-atlas.mjs) · `node research/transfer/spike-atlas.mjs --check` reconstructs it from the frozen result and event payload.

**NG-Allen-2 · One current, many responses** · [Paper](research/fidelity/NeuroGraph-Joint-Fidelity.pdf) · [Offline dashboard](public/fidelity.html) · [Reproduce](research/fidelity/README.md) · [Claims](CLAIMS_LEDGER.md)

**The spike-aware fit failed on 16 fresh mouse donors.** Its active timing F1 was 0.118 versus 0.130 after shifting spike times. Voltage RMSE was 15.45 mV. A post hoc check found a limit of the input itself. Identical 150 pA commands elicited 0 to 60 recorded spikes. Across all 60 steps, no deterministic model starting from a common state with only this current could achieve mean absolute count error below 125/12 spikes under the specified donor weighting (about 10.42). The registered target was five.

[![Each bar shows a different donor under the same current](research/fidelity/counts.svg)](research/fidelity/signals.json.gz)

In **Model → Earlier donor study**, select any of the 76 sweeps and seven frozen models. The one active Noise 2 donor is insufficient for a timing conclusion. The live circuit remains separate. Run `bash research/fidelity/reproduce.sh check` with [the pinned dependencies](research/fidelity/README.md) to verify the negative result.

**NG-Allen-1 · Independent donor study** · [Manuscript](research/pilot/NeuroGraph-Donor-Study.pdf) · [Reproduce](research/pilot/README.md) · [Protocol](research/pilot/PROTOCOL.md) · [All estimates](research/pilot/results/report.json) · [Review record](research/pilot/REVIEW.md)

**The constrained fit failed its prespecified test.** Across 16 held-out
mouse donors it improved over the original model and lost to both fitted
alternatives. Fitted LIF had the lowest combined loss but emitted just 54
spikes on commands with 919 recorded events. In **Model → Inspect held-out
traces**, compare all four predictions with the measured response, zoom
to individual events and export any of the 76 held-out commands. The
archived recordings are separate from the live circuit. Open **Model → Open evidence console** to compare the four frozen models by loss, voltage RMSE, spike-count error or recorded-active F1, inspect donor-specific event counts, and see the exact decomposition of the preregistered score. The console is a read-only view of the archived report and event audit, not a new fit or validation claim.

[![Recorded and modeled responses with a current command and event markers](research/pilot/evidence/inspector-1440.png)](research/pilot/README.md)

**Research candidate 0.2.0-rc.1** · [Reproduce the results](RESEARCH_STATE.md) · [Technical report](research/NeuroGraph.pdf) · [Numerical gates](SIMULATOR_COMPARISON.md) · [What failed](EXPERIMENT_LOG.md)

Choose **View → Optical section** to move a 40 µm plane through the synthetic arbors. Search for a population and open **Population activity and wiring** to inspect recorded bins beside the anatomical connections. The **Model** panel includes a separate archive of held-out donor results and decoder ablations.

[![Paused at 128 ms with the structural section open](docs/screenshots/section.jpg)](docs/screenshots/population-map.jpg)

The 94-cell network passed its specified Brian2 rate checks. The fitted gain failed to establish an advantage across new donors. Direct connections alone performed as well as the full circuit within the resolution of the readout experiment. These are model checks with [documented limitations](LIMITATIONS.md).

[![Circuit replay 28 ms after input began in layer 4](docs/interface/desktop.jpg)](docs/interface/evoked.csv)

**Nothing glows unless the simulation says so.** Tissue at rest is grey and lit like an electron micrograph. Light is data:

| You see | It means |
|---|---|
| A cell body and its dendrites brighten | The membrane potential rises. A flash is a spike |
| Light runs along an axon | A spike on its way, at the modelled 0.3 m/s |
| A contact flashes | The target cell receives synaptic input there |
| Haze between cells | The local firing rate over the last 20 ms |
| An ivory ring | You are injecting current, to drive a cell or to silence it |

Amber is excitatory, blue is inhibitory, ivory is anything done from outside. The delay of each synapse is the length of the axon you see divided by its speed, plus 0.5 ms for release. So a contact flashes just after the light reaches it, in the very step in which the model delivers the input.

This is a teaching and exploration model, not a reconstruction of a brain. [LIMITATIONS.md](docs/LIMITATIONS.md) says what it cannot tell you.

## Run it

Use Node 24.22.3 and a browser with WebGL 2 for the verified review build.

```bash
npm ci
npm run dev      # http://localhost:3000
```

For the optimised version, `npm run build && npm start`. The build is a folder of static files, `out/`, that any web server can host.

## Things to try

1. Press **Run experiment** and watch the volley climb from layer 4 to layer 2/3, then drop to layer 5.
2. Drag the timeline back to about 112 ms and tap `.` to advance 0.1 ms at a time. You can follow one spike from the cell body to its contacts.
3. Click a cell. Stimulate it, show only its partners, or cut one of its connections. If you do this at an earlier moment, the run branches from there.
4. Open **Connectivity**, cut the pathway from layer 4 to layer 2/3 and see which layers fall silent.
5. Open **Inhibition** and weaken it.
6. Open **Silencing**, switch off one type of cell, and compare the outcome with what was recorded when that was done in real cortex.
7. Press **Repeat with 20 noise seeds** to see whether a result is more than luck, and **Sweep** to see it across the whole range of a parameter.

| Key | | Key | |
|---|---|---|---|
| Space | Play or pause | `/` | Find a cell |
| `.` | One step of 0.1 ms (Shift: ten) | F | Move to the selection |
| ← → | Scrub 1 ms (Shift: 10 ms) | 0 | Whole slice |
| R | Return to time zero | + − [ ] | Zoom and orbit |

## Four experiments

Each runs two copies of one circuit on identical background noise and disturbs only one of them, so every difference has a known cause. Means over 20 noise seeds in the default circuit, with 95% confidence intervals:

| Question | What is done | What happens |
|---|---|---|
| How does a brief input to layer 4 travel through the circuit? | 320 pA into layer 4 for 15 ms | Firing rises by 23.3 ± 0.7 Hz in layer 4, 15.2 ± 0.6 in layer 2/3 and 16.4 ± 0.7 in layer 5, in that order |
| Which pathway carries the response between layers? | Same input, layer 4 → 2/3 cut | Layer 2/3 falls from 16.6 to 1.0 Hz and layer 5 from 18.8 to 2.6. Layer 4 does not change at all |
| What does inhibition hold in check? | Inhibition reduced to 25% | Excitatory cells go from 1.9 to 9.2 Hz and inhibitory cells from 5.6 to 21.4. Synchrony rises from 0.13 to 0.17 |
| What happens when one type of cell is switched off? | Layer 2/3 basket cells silenced | Pyramidal cells of layer 2/3 fire 16 ± 4% more. In real cortex the effect is several times larger, see below |

The 11 other circuits that were tested behave the same way. A run is fixed by its seeds and interventions, and came out identical to the last bit in both JavaScript engines tried, V8 (Chrome) and JavaScriptCore (Safari). *Copy link to this set-up* shares it, and *Download this run* saves every spike.

## Does it match real cortex?

Partly. The model was put through published experiments, under rules committed before it was run against them. **18 of 56 measurements agree.** In twelve circuits grown from other seeds it is 16 to 26. Among the misses is the hardest test, switching off or driving interneurons. Most of its effects have the right sign, and nearly all are several times too small:

![Recorded and modelled change of pyramidal cell firing](docs/validation/silencing.svg)

[VALIDATION.md](docs/VALIDATION.md) has every comparison with its source, the reason for the misses and a test of that reason, and how the findings depend on the parameters. It also has a check of the engine against [Brian2](https://brian2.readthedocs.io), an established simulator, which exposed an error that is now corrected.

## Checks

```bash
npm run typecheck      # TypeScript contracts
npm run lint           # source lint
npm test               # model, playback, geometry, state
npm run test:e2e       # the built app in a browser, desktop and phone (run npm run build first)
npm run validate       # accuracy of the integration, and fingerprints to compare
npm run recordings     # the comparison with recordings, about 5 minutes
npm run sensitivity    # 224 variations of the parameters, about 6 minutes
npm run measure        # speed, memory and size of the built app
```

The browser tests need Chromium once: `npx playwright install chromium`. GitHub repeats the tests on every change to a pull request. It also reruns the comparison with recordings, which must give the committed files again, byte for byte.

## More

- [MODEL.md](docs/MODEL.md): every equation and constant, where it came from, and what the circuit does
- [VALIDATION.md](docs/VALIDATION.md): the model against recordings and against another simulator
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): how state gets from the simulation to the screen, and why it is built this way
- [PERFORMANCE.md](docs/PERFORMANCE.md): measurements, and how to repeat them on your machine
- [LIMITATIONS.md](docs/LIMITATIONS.md): what the model cannot tell you and what has not been tested
- [Screenshots](docs/screenshots)

Built with Next.js, TypeScript, React Three Fiber, Three.js, Drei and Zustand. Set in Manrope, Space Grotesk and STIX Two Text under the [SIL Open Font License](src/app/fonts).
