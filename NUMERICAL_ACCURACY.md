# What is numerically matched?

See [the full model and parameter tables](docs/MODEL.md) and [prospective gates](SIMULATOR_COMPARISON.md). In pF, mV, nS, pA and ms, capacitance times voltage derivative has units pA, as does conductance times driving potential. For point neurons

    C v' = k(v−vr)(v−vt) − u + I + Σ g_j(E_j−v)
    u' = a(U(v)−u)                  g_j' = −g_j/τ_j

The linear recovery target is b(v−vr). FS uses 0.025 max(v+55,0)^3 with coefficient in pA/mV³. LTS uses a moving cutoff vpeak−0.1u, reset c+0.04u and caps u+d at 670 pA. Otherwise reset to c and add d. No standalone absolute refractory timer. The production builder varies C, vt, a and d. Seed 7's first RS cell has C ≈99.898 pF and vt ≈−39.537 mV. The nominal reference uses 100 pF and −40 mV.

Integrating exponential decay over a bin of length D gives mean conductance g(0) τ (1−exp(−D/τ))/D. The engine holds this mean during its substeps. This does not integrate the covariance with v exactly. It applies explicit trapezoidal updates x* = x+h f(x), x_next = x+h[f(x)+f(x*)]/2. D=0.1 ms, h=D/2 or D/20 above vt+8 mV. This is second order on smooth segments. Threshold interpolation followed by Euler over the remaining fraction and fixed event bins limit convergence around resets. LTS uses the predicted endpoint recovery for the cutoff. One emitted event per cell per bin is representable. Refining substeps alone cannot remove binning bias.

Arrival at step s+d uses the contact weight at arrival. Noise is a seeded Bernoulli approximation with a 16-bit probability grid per sign and timestep. Negative settling steps are allowed. For a decaying linear mode with z=hλ the explicit amplification is 1+z+z²/2, stable on [−2,0] for negative real λ. This is a local scalar check, not a stability bound for the coupled nonlinear system.

The calibration LIF in src/sim/lif.ts uses C v′=g(rest−v)+I and constant drive. For x=hg/C the distance to rest+I/g scales by exp(−x) or 1/(1+x) for backward Euler. Reset is on the right grid edge. [NEST iaf_psc_exp](https://nest-simulator.readthedocs.io/en/stable/models/iaf_psc_exp.html) and [NEURON pas](https://nrn.readthedocs.io/en/latest/progref/modelspec/programmatic/mechanisms/mech.html) supply independent passive controls.

See research/results for full values. Smooth RS state errors were 5.68e−14 mV and 2.71e−14 pA. Both spikes matched within 0.0175 ms. The decay test gave maxima of 1.76e−5 mV, 7.89e−6 pA excitatory and 2.09e−5 pA inhibitory (rounded up). Summed magnitude ratios were 1.188812 and 1.188813. These are endpoint currents, distinct from mean currents inside the integrator. The passive backward Euler peak error against the analytic curve was 0.0073423 mV. Matching discrete solvers gave errors below 5e−14 mV.

npm run validate reproduced the 500 ms refined counts (12 RS, 7 IB, 23 LTS, 41 FS), with a 0.1 ms last-spike shift for FS. Six-seed mean total rates round to 260.3 spikes/s at 1×, 2× and 5× refinement. This does not establish trajectory equivalence.

## NG-Allen-1 · isolated cells and the measurement clock

The [solver adapter](research/pilot/cell.ts) sets v(0) to −56 mV and
u(0) to 0 pA in LTS. There are no incoming events or background noise.
With x = v − vr, vt − vr = 14 mV and G = 14k + b, the continuous
linearization at rest has matrix

    [ −14k/C   −1/C ]
    [   ab      −a  ]

The trace is negative and the determinant aG/C positive across both
search boxes. Steady-state slope resistance is 1000/G MΩ. C/G is a
scale in ms, generally different from either eigenmode. Local stability
does not bound the numerical trajectory under a large current. LIF takes
the exact bin endpoint vr + I/G + (v − vr − I/G) exp(−hG/C) for
h = 0.1 ms, detects threshold there and holds the reset for the fitted
number of subsequent bins. LIF has no action-potential waveform.

The analysis compares native left-aligned 1 ms means and simulated means
of ten post-step values. The residual offset is at most 0.1 ms. Recorded
spikes are upward −20 mV crossings in [0,1000) ms with ≥2 ms separation.
Model events occur on (0,1000] ms. The inclusive ±5 ms match has a
10⁻¹⁰ ms rounding allowance. The [second implementation](research/pilot/independent_check.py)
instead converts times to integer nanoseconds and maximizes one-to-one
matches by dynamic programming. Its scores, paired moments, percentile
endpoints and enumerated sign tails agree with the original within
absolute or relative tolerance 2×10⁻¹². The [replay](research/pilot/evidence/offline.txt)
matched every archived model event and voltage bin exactly.

These checks verify the frozen numerical procedure. The validation does
not estimate a continuum-limit result for the fitted parameters. The four
LIF guard failures were caused by low leaks under hyperpolarizing input,
as shown by the analytic endpoints in the [study](research/pilot/NeuroGraph-Donor-Study.pdf).
