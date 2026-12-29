# Inspect a burst in NeuroGraph

Run **Evoked response** with the default circuit (seed 7) and noise (seed 1). The input preview shows the planned step of 320 pA to 24 excitatory cells in layer 4 from 100 to 115 ms. Let the recording reach 260 ms. Drag the playhead into the burst and use **Previous spike** or **Next spike** to move to a different spike time. A jump pauses playback. Simultaneous events share a stop. The controls cannot move outside recorded history.

[![Desktop replay at 128.0 ms](interface/desktop.jpg)](interface/evoked.csv)

[Phone replay at 112.5 ms](interface/phone.jpg) · [All 150 synthetic spikes](interface/evoked.csv) · [Recording code](../src/sim/recorder.ts) · [Automated comparison](../tests/e2e/signals.spec.ts)

## What the image means

Amber indicates excitatory activity and blue indicates inhibitory activity. E and I count spikes in the whole circuit in the interval (t − 5 ms, t], even when cells are hidden. The shaded region behind the playhead marks that interval. At 112.5 ms the counts are 22 and 2. At 128.0 ms they are 14 and 1. The label for the elapsed time measures wall time and will vary.

The soma halo uses the time since each cell's most recent recorded spike. Its intensity decays with a 1.65 ms time constant, with a smooth cutoff between 3 and 5 ms. This is a display choice. The voltage, synaptic conductance, propagation velocity and recorded event timestamps retain their original definitions. Cool grey tissue is visible even at rest. See [the shader](../src/render/shaders/field.ts) and [the axon front](../src/render/shaders/neurite.ts). **View → Activity** turns off the activity lighting.

The two screenshots use Chromium with software WebGL at medium detail in desktop and phone viewports. They show a synthetic network. For mouse data, open **Model** and choose the archived evidence console, the trace inspector or [stimulus transfer](../research/transfer/README.md).

## Recheck the interface

Use Node 22.18 or newer. From the project root, run the checks below. The event test compares the browser recording to every CSV row generated separately in Node by building circuit 7, creating a Session with noise 1 and the default evoked plan, and advancing it 2,600 steps. It also counts events by a linear scan and checks that jumping leaves the recording intact.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run report -- --check
npm run build
npx playwright install chromium
npm run test:e2e
```

### Ten acceptance checks

One point per check. The first check includes a visual judgment. The score covers this interface release only.

| Check | Pass condition | Evidence |
| --- | --- | --- |
| Type and hierarchy | The question, controls, units and recorded state are readable against the scene | Both captures above, local variable fonts |
| Layout | Header, experiment and timeline stay separate, with room to inspect the circuit | [Desktop tests](../tests/e2e/desktop.spec.ts) |
| Stimulus preview | Moving a slider changes the planned input and leaves the clock at zero | [Signal tests](../tests/e2e/signals.spec.ts) |
| Playback | Jumps pause at the adjacent recorded time and stop at the ends of history | Signal tests |
| Event fidelity | Recorded steps, cell IDs, signs and window counts match the independent checks | Signal tests and CSV |
| Activity | Switching off activity changes scene brightness while the structure remains visible | Desktop view tests and captures |
| Finder | Modal focus, last match, layer filtering, Escape and restoration work from the keyboard | [Dialog tests](../tests/e2e/dialogs.spec.ts) |
| Evidence | Metric and donor filters preserve missing values and leave the simulation untouched | [Archive tests](../tests/e2e/evidence-console.spec.ts) and [phone tests](../tests/e2e/evidence-console-mobile.spec.ts) |
| Touch | Phone tests cover experiments, cell selection, evidence and landscape layout | [Phone tests](../tests/e2e/mobile.spec.ts) and dialog tests |
| Resilience | Reduced motion starts paused, automatic playback stops, and the recording survives graphics loss | [Recovery tests](../tests/e2e/resilience.spec.ts) and signal tests |

These checks do not assess biological validity, physical GPU performance, physical iPhone compatibility or independent user preference.

## Design sources

Apple's [2026 Design Awards](https://www.apple.com/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards/) highlighted the charts in Tide Guide, the focus on the subject in Moonlitt and the use of multiple cues in Guitar Wiz. The corresponding choices here are a shared time cursor, collapsible controls around the scene, and text and polarity symbols next to color.

Manrope and Space Grotesk are the Latin variable subsets from `@fontsource-variable/manrope@6.0.0` and `@fontsource-variable/space-grotesk@6.0.1`. The [font directory](../src/app/fonts) includes their SIL Open Font Licenses. STIX Two Text remains available for mathematical material.
