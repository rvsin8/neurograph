# Architecture

NeuroGraph is a static web page. There is no server: the circuit is built, simulated and drawn in the browser.

One rule shapes the code. **State flows one way, from the simulation to the screen, and nothing on screen comes from anywhere else.** The renderer keeps no history of its own and runs no animation that stands for activity.

```mermaid
flowchart LR
  input["Pointer, keys, panels"] --> store["Store (Zustand)"]
  store -- interventions --> session
  raf["Animation frame"] -- elapsed time --> playback["Playback, the one playhead"]
  playback -- "compute n steps" --> session["Session"]
  session --> engines["Two engines, same noise: your circuit and its control"]
  engines -- "every step" --> recorders["Recorders"]
  recorders -- "state at the playhead" --> textures["Four small textures"]
  textures --> shaders["Shaders"]
  recorders --> plots["Plots, tables, findings"]
  worker["Web worker: circuit, meshes, baked light"] --> session
  worker --> shaders
```

| Folder | What it does | Depends on |
|---|---|---|
| `src/sim` | Circuit, engine, recorder, experiments, measurements | Nothing. ESLint rejects imports of React, Three.js or any other folder, and any use of the clock or the page |
| `src/render` | Meshes, shaders, the frame, picking, quality | `sim`, and the store in `World.tsx` and `present.ts` |
| `src/state` | The store, the animation-frame clock, links and run records | `sim`, types from `render` |
| `src/ui` | Panels, timeline, plots, keyboard | All of the above |
| `scripts` | Validation, measurements, the static server | `sim` |
| `docs/validation` | Results of the validation, written by `scripts`. The app and the documents read them | Nothing |

About 16,000 lines, tests and scripts included.

## Time

There are three kinds of time, and mixing them up is the classic way to make a simulation depend on the frame rate.

- **Steps.** The engine counts whole steps of 0.1 ms and has no other notion of time.
- **Wall-clock time.** One `requestAnimationFrame` loop ([`state/clock.ts`](../src/state/clock.ts)) hands the elapsed milliseconds to the playhead.
- **The playhead.** [`sim/playback.ts`](../src/sim/playback.ts) converts one into the other. How time is cut into frames decides *when* a step is computed, never *what* it computes.

Behind the newest state the playhead replays the recording. At the newest state it asks for more steps. Scrubbing only ever moves it within the recording, so no historical state can be made up.

If you act on the circuit while looking at an earlier moment, that moment becomes the present. The session restores the last checkpoint before it (one is kept every 25 ms), steps forward to it, which reproduces the original trajectory bit for bit, and drops what came after. The interface says how much was dropped.

A tick moves the playhead by at most 100 ms of wall time and computes at most 600 steps. Below ten frames per second a run therefore plays in slow motion instead of skipping or freezing. The status line then says *Running as fast as this device allows*, and the clock beside the play button keeps counting the time that really passed. A hidden tab waits.

## Two circuits

[`Session`](../src/sim/session.ts) runs two engines on one circuit. The test engine gets every intervention and the control only those meant for both. Because background noise is a function of seed, cell and step, with no internal state, the two stay bit-identical until something is done to one of them. That turns every measured difference into an effect with a known cause.

The [`Recorder`](../src/sim/recorder.ts) keeps potential, both conductances and injected current for every cell every 0.5 ms, and spikes at 0.1 ms. It holds about 4.1 seconds and then drops the oldest.

## Geometry

A worker builds the circuit and its meshes in one to three seconds and transfers them without copying.

- **Branches** are swept tubes, one mesh for all dendrites and one for all axons. The vertex buffer stores the centre line, and the shader applies the radius, so a branch narrower than 1.2 pixels can be widened to that and dimmed by the same factor. Distant arbors fade instead of breaking into dashes.
- **Axons** are drawn on a smooth curve through the nodes of the model. Extra rings go only where an axon turns, and every contact keeps its place and its path length. Coarser levels of detail skip nodes, but never a contact or a corner.
- **Cell bodies** are the surface of a signed-distance field in which soma, dendrite stems and axon hillock are blended, extracted with surface nets. A few micrometres out it slips inside the tube of each branch.
- **Contacts** are instanced spheres. **Spines** are instanced in spatial blocks and grow in between 520 and 260 µm from the camera, so they never pop.
- **Shade** is baked. All tissue is splatted into a coarse density grid that gives each vertex its ambient light and the shadow cast on it from above.

## A frame

Per frame the CPU hands over four state values per cell, the ages of its last eight spikes and its smoothed firing rate, 6 kB in all. The shaders derive everything that glows from those numbers:

| On screen | Computed from |
|---|---|
| Brightness of a cell body and its dendrites | Membrane potential between rest, threshold and peak |
| Light on an axon | Its front is at spike age × conduction velocity. Path length is stored per vertex |
| Flash of a contact | Conductance left by recent arrivals: Σ e<sup>−age/τ</sup>, scaled by the strength of the connection. The first flash falls in the step in which the engine delivers the input |
| Glow between cells | Firing rate (τ 20 ms) spread as a Gaussian (σ 46 µm), integrated along the line of sight in closed form |
| Ring around a cell | Current being injected now |

The scene is lit in linear light on a half-float target with 2 or 4 samples per pixel. Bloom is a six-level pyramid whose threshold lies above the brightest lit tissue, so **a halo is always evidence of a signal**. A filmic curve and a dither of one 8-bit level follow. The backdrop and the distance haze use the same function, so far branches dissolve into exactly the colour behind them.

Colour carries sign and nothing else: amber is excitatory, blue is inhibitory, ivory is anything done from outside. The pair was checked for colour-vision deficiency on the background it is used on.

A frame is drawn only if the playhead, the camera, the selection or a setting changed. A paused scene costs nothing.

## Quality

[`render/quality.ts`](../src/render/quality.ts) picks a tier from the GPU name, core count, memory and pointer type.

| Tier | Triangles in the tissue | Samples per pixel | Device pixels per CSS pixel | Most pixels drawn | Spines per µm |
|---|---|---|---|---|---|
| Low | 0.35 M | 2 | up to 1.5 | 4.0 M | none |
| Medium | 0.58 M | 4 | up to 2 | 4.0 M | 0.16 |
| High | 1.14 M | 4 | up to 2 | 8.3 M | 0.3 |

From there the internal resolution follows measured frame times in five steps. A drop that does not make frames shorter is undone, because pixels were not the bottleneck. `?quality=high` (or `medium`, `low`) in the address picks a tier by hand and holds its resolution.

Without WebGL 2, or after a lost graphics context, the simulation, plots and experiments go on working and the recording is kept.

## Interface

The scene is full screen. Its optical centre shifts to the middle of the uncovered area as panels open, so a selected cell is never hidden behind one. Text sits directly on the scene with soft edge shading, without cards. Plots are drawn on canvas from the recorder, in the same frame as the scene.

A set-up is a link: circuit, noise, experiment and parameters travel in the address. *Download this run* saves the interventions, every spike of both circuits and their fingerprints as JSON.

Repeats over 20 noise seeds and sweeps of a parameter each run in a worker of their own, so the view stays responsive. Their results belong to one set-up. Changing it stops the worker and clears them, so a table never describes an experiment other than the one on screen.

## Tests

`npm test` runs the unit tests in Node. `npm run test:e2e` drives the production build in Chromium, on a desktop and a phone layout. [GitHub](../.github/workflows/checks.yml) runs both on every change to a pull request, repeats the comparison with recordings on its own machine and fails if a single digit of the committed results changes.

| Claim | Where it is tested |
|---|---|
| Equal seeds give equal runs, on published fingerprints | `engine`, `numerics` |
| The integration agrees with an independent fourth-order solution | `engine`, and Brian2 in `scripts/brian2` |
| Matching a recorded dose does what it says | `experiments` |
| The rules of the comparison with recordings, and the numbers quoted from it | `published` |
| Results are dropped when the set-up they belong to changes | `state` |
| 144, 60, 24 or an erratic number of frames per second give the same spikes | `playback` |
| Simulated and real time are told apart, on a slow machine as well | `playback`, `clock` |
| Stimulation drives the chosen cells, for the chosen time | `session`, `state` |
| Reset reproduces the run | `session`, `state` |
| Cutting or scaling a connection changes only its synapses | `engine`, `session` |
| Pause, resume, single step, stop at the end | `playback`, `state` |
| Scrubbing shows recorded states only | `playback`, `recorder` |
| Light and synaptic input reach a contact together, but for the 0.5 ms of release | `sync` |
| Each axon is drawn as long as it is modelled, at every level of detail | `geometry` |
| Layout, camera, inspector, experiments, downloads, touch | `tests/e2e` |
| No WebGL, lost context, slow frames | `tests/e2e/resilience` |

## Decisions

| Choice | Alternative | Why |
|---|---|---|
| Simulate on the main thread | A simulation worker | A step of both circuits takes 15 to 25 µs, so playback at the usual 10 ms per second needs about 2 ms of processor time per second. One thread means no synchronisation and no stale frame |
| Own exponential, logarithm, sine and cosine | `Math.exp` and friends | Their last bits differ between browsers, which would break bit-identical runs |
| Record states and replay them | Recompute when scrubbing | A rewound picture is what was computed, by construction |
| Own post-processing chain | A library | Twelve small passes, one resolve, and a bloom threshold tied to the brightness of tissue |
| Static export | A Next.js server | There is nothing to serve. It can be hosted anywhere |
| Few cells, drawn in full | Thousands of points | Every cell on screen is simulated, and you can follow each one |

## Extending it

- **A population or a pathway:** add a row to `POPULATIONS` or `RULES` in [`sim/cells.ts`](../src/sim/cells.ts). Drawing, picking, plots and search follow. Fingerprints change, so update the ones in `tests/unit/engine.test.ts` and in [MODEL.md](MODEL.md).
- **A published measurement:** add it to [`sim/published.ts`](../src/sim/published.ts) with its source and, *before running the model against it*, the rule for agreement. Then `npm run recordings` and `npm run report`.
- **An experiment:** add its name to `ExperimentId` and an entry to `EXPERIMENTS` in [`sim/experiments.ts`](../src/sim/experiments.ts) (question, protocol, limits, parameters, a plan of interventions and what to measure), and a tab to `EXPERIMENT_TABS` in [`ui/Experiment.tsx`](../src/ui/Experiment.tsx). The panel, the shared link, the repeats and the sweep work from that entry.

## Research candidate extensions

The same Engine accepts an EngineCircuit subset. Geometry remains in the full Circuit, while sparse.ts supplies only cell types, parameter columns and directed contact rows. A delay slot doubles its capacity when full. Snapshot restore grows a slot before copying events and retains the original accumulation order. See [the performance ledger](../PERFORMANCE_LEDGER.md).

PopulationMaps reads the structural matrix from Circuit and complete time bins from Recorder, ending at the playhead. Section clips synthetic branch segments to a z slab without changing Engine. Research reads archived results at a specified revision and does not recompute them when the user changes the live circuit. These files are built into the static export. The complete research workflow lives outside the app under research and needs no browser for simulation.
