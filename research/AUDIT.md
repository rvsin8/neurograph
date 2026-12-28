# Source audit at c53cea5

The upstream default branch was main, HEAD c53cea57372d0c026e3c0aa84478c0b53b56eeb0, checked again after implementation. This is a source-level review of critical paths, tracked modules, documentation, configurations and published outputs, not a line-by-line attestation of every generated asset or dependency.

## What the baseline actually does

|Claim|Evidence and boundary|
|---|---|
|94 neurons, 1,614 synapses|Measured with node scripts/circuit-stats.ts on seed 7. There are 613 directed pairs, not 1,614 independent pairs. The builder creates eight populations and 55,562 dendrite and 23,895 axon nodes. Maximum delay is 4.2 ms. Other seeds can differ.|
|3D morphology|src/sim/circuit builds synthetic trees, soma fields and contact locations. Physical path determines contact delay. The sole electrical compartment is the cell body. SWC export does not turn the model into a reconstruction.|
|Spiking and transmission|src/sim/engine.ts implements heterogeneous Izhikevich dynamics, a special cubic FS target, a moving LTS reset, conductances and deterministic streams. No channel-level dynamics, learning, plasticity, transmitter depletion or modulators.|
|Conductance interventions|src/sim/interventions.ts and Engine.apply support current addition, global inhibition scaling, pathway and pair scaling. A cut is zero conductance at delivery. Geometry and the schedule can persist. Negative drive is not a hard clamp.|
|Time and replay|Session runs a test and shared-noise control, settles 200 ms and keeps checkpoints every 25 ms. Recorder retains spike bins at 0.1 ms, state every 0.5 ms in bounded chunks. Playback limits forward computation to 600 steps per tick. Slow frames cost wall time. A 5 s sleep gap cannot safely be treated as continuous interaction.|
|Scientific visualization|src/render separates texture encoding, glyphs, shaders, postprocessing, picking and resolution management. Spike transients and travelling signals depend on recorded events. Smoothing, tissue lighting, peak markers, path pulses and firing-rate haze are graphical encodings, not separate measured biology. The heatmap introduced here has stricter historical semantics than the full timeline, which intentionally shows dim recorded future context when rewound.|
|Controlled experiments|src/sim/experiments.ts and replicate.worker.ts implement evoked, connectivity, global inhibition and suppression protocols with controls, repeated seeds, paired intervals and parameter sweeps. A layer 4 pulse is a sensory proxy. Free run permits manual changes without automatic hypothesis testing.|
|Prior analyses|docs/validation contains published range comparisons, sensitivity and multiple circuit runs. The 56-measurement regeneration on the pristine checkout produced no diff. A legacy Brian2 exporter and RK4 runner already existed, so the added work focuses on gates, state trajectories, current matching and independently specified controls.|
|Dependencies|Static Next/React export with React Three Fiber, drei, Three.js and Zustand. npm ci used the repository lock. The install warns that ESLint 9.39.5 is deprecated. Vitest, TypeScript and Playwright test distinct layers. The archived Brian2 run used a different version from this release. Use research/requirements.txt or research/full.txt for the new checks.|

## Decisions

First measure the production solver without altering it. Then separate the memory-intensive delay queue from contact count. Keep the CSR order, arrival-time weight rule and cell dynamics. Preserve the geometric builder for visualization. Use a separate sparse generator with the same production integrator for scaling. Do not infer visual interactivity for the large fixture. Keep the simple LIF model isolated for passive calibration. Defer additional model families until a new scientific question requires them.

The browser lab remains offline after loading. No dataset is uploaded by a user experiment. The linked original NWB recordings are fetched only when explicitly requested. Historical research tables and live calculations have distinct provenance. The current implementation has not undergone a formal third-party security, accessibility or regulatory audit.
