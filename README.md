# NeuroGraph

A model of a small piece of cortex that you can watch, disturb and measure in the browser. 94 neurons with full branches, 1,614 synapses, and a spiking simulation that drives every light on screen.

![The whole circuit, 28 ms after a brief input to layer 4](docs/screenshots/overview.jpg)

**Nothing glows unless the simulation says so.** Tissue at rest is grey and lit like an electron micrograph. Light is data:

| You see | It means |
|---|---|
| A cell body and its dendrites brighten | The membrane potential rises. A flash is a spike |
| Light runs along an axon | A spike on its way, at the modelled 0.3 m/s |
| A contact flashes | The target cell receives synaptic input there |
| Haze between cells | The local firing rate over the last 20 ms |
| An ivory ring | You are injecting current |

Amber is excitatory, blue is inhibitory, ivory is anything done from outside. The delay of each synapse is the length of the axon you see divided by its speed, plus 0.5 ms for release. So a contact flashes just after the light reaches it, in the very step in which the model delivers the input.

This is a teaching and exploration model, not a reconstruction of a brain. [LIMITATIONS.md](docs/LIMITATIONS.md) says what it cannot tell you.

## Run it

Needs Node 22.18 or newer and a browser with WebGL 2.

```bash
npm install
npm run dev      # http://localhost:3000
```

For the optimised version, `npm run build && npm start`. The build is a folder of static files, `out/`, that any web server can host.

## Things to try

1. Press **Run experiment** and watch the volley climb from layer 4 to layer 2/3, then drop to layer 5.
2. Drag the timeline back to about 112 ms and tap `.` to advance 0.1 ms at a time. You can follow one spike from the cell body to its contacts.
3. Click a cell. Stimulate it, show only its partners, or cut one of its connections. If you do this at an earlier moment, the run branches from there.
4. Open **Connectivity**, cut the pathway from layer 4 to layer 2/3 and see which layers fall silent.
5. Open **Inhibition** and weaken it.
6. Press **Repeat with 20 noise seeds** to see whether a result is more than luck.

| Key | | Key | |
|---|---|---|---|
| Space | Play or pause | `/` | Find a cell |
| `.` | One step of 0.1 ms (Shift: ten) | F | Move to the selection |
| ← → | Scrub 1 ms (Shift: 10 ms) | 0 | Whole slice |
| R | Return to time zero | + − [ ] | Zoom and orbit |

## Three experiments

Each runs two copies of one circuit on identical background noise and disturbs only one of them, so every difference has a known cause. Means over 20 noise seeds in the default circuit, with 95% confidence intervals:

| Question | What is done | What happens |
|---|---|---|
| How does a brief input to layer 4 travel through the circuit? | 320 pA into layer 4 for 15 ms | Firing rises by 23.3 ± 0.7 Hz in layer 4, 15.3 ± 0.5 in layer 2/3 and 16.3 ± 0.9 in layer 5, in that order |
| Which pathway carries the response between layers? | Same input, layer 4 → 2/3 cut | Layer 2/3 falls from 16.6 to 1.0 Hz and layer 5 from 19.1 to 3.1. Layer 4 does not change at all |
| What does inhibition hold in check? | Inhibition reduced to 25% | Excitatory cells go from 2.0 to 9.6 Hz and inhibitory cells from 5.9 to 22.0. Synchrony rises from 0.14 to 0.18 |

The 11 other circuits that were tested behave the same way. A run is fixed by its seeds and interventions, and came out identical to the last bit in both JavaScript engines tried, V8 (Chrome) and JavaScriptCore (Safari). *Copy link to this set-up* shares it, and *Download this run* saves every spike.

## Checks

```bash
npm test             # model, playback, geometry, state
npm run test:e2e     # the built app in a browser, desktop and phone (run npm run build first)
npm run validate     # accuracy of the integration, and fingerprints to compare
npm run measure      # speed, memory and size of the built app
```

The browser tests need Chromium once: `npx playwright install chromium`.

## More

- [MODEL.md](docs/MODEL.md): every equation and constant, where it came from, and what the circuit does
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): how state gets from the simulation to the screen, and why it is built this way
- [PERFORMANCE.md](docs/PERFORMANCE.md): measurements, and how to repeat them on your machine
- [LIMITATIONS.md](docs/LIMITATIONS.md): what the model cannot tell you and what has not been tested
- [Screenshots](docs/screenshots)

Built with Next.js, TypeScript, React Three Fiber, Three.js, Drei and Zustand. Set in Libre Franklin and STIX Two Text, both under the [SIL Open Font License](src/app/fonts).
