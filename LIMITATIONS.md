# Scope of the evidence

Read the [original model limitations](docs/LIMITATIONS.md) alongside the release-specific qualifications here.

- **Neurophysiology.** A point model cannot resolve dendritic voltage, active backpropagation, calcium, extracellular fields or channel gating. Geometry is procedural. Branch position changes propagation delay but does not create compartmental integration. LTS and FS are coarse dynamical regimes. There is no online synaptic learning, neuromodulation, explicit absolute refractory timer or conductance saturation. Current suppression may leave residual spikes. Adding HH, AdEx or STDP without a matched question and data would not address the observed errors.
- **Timing.** A bin holds one emitted event per neuron. Visual conduction is an event-based illustration along synthetic paths. Voltages between 0.5 ms frames are display estimates. A peak marker can replace an actual frame voltage. The 0.1 ms event clock remains fixed during substep convergence. Brian2 spike counts differ at some FS drives.
- **Control.** Replays identify differences caused by the model intervention under shared noise. The legacy fingerprint is a compact regression aid subject to collisions. Snapshots assume the same initialization, background settings and refinement. Empirical validity requires separate data.
- **Recordings.** One convenience sample for fitting, four external donors and a capped download. Each donor has a different set of commands. No repeated-sweep uncertainty, biological population inference or clinical use. The training animal's held-out commands do not constitute an independent animal.
- **Readout.** 60 ms includes the pulse itself. Direct wiring may be enough. The analysis tests two groups, one mask per wiring and disjoint noise seed IDs. It cannot identify memory capacity or learning in the neural model. Bootstrap intervals condition on the selected trials and models. Multiple exploratory comparisons are unadjusted.
- **Engineering.** Six-digit scale is headless, short and synthetic. The detailed renderer and the experiment UI are for the original small circuit. Rendering was slow on software WebGL. No hardware GPU throughput, multi-browser equivalence, screen-reader audit, hosted CI status or independent expert evaluation has been established.
- **Distribution.** A local candidate and self-contained source package are provided for review. No upstream merge, public release upload, patent or license grant, peer review or endorsement is claimed.

## NG-Allen-1 · a closed negative pilot

- One catalog, one line, one specimen per donor and available stimulus bands
  define the population. A chosen command can reflect the originating lab's
  assessment of excitability. No per-donor calibration or baseline voltage
  enters the solver. Predictions concern voltage change conditional on drive.
- Animals could share litter, environment or preparation effects. Inference
  assumes independent exchangeable donors. The 95% intervals condition on
  one training set, one four-donor validation split and one search. No
  inference treats commands, spikes or time samples as independent subjects.
- The LTS ranges are regularization assumptions around a point model.
  Wide LTS still has a finite search box. Equal budgets explore different
  densities. The comparison cannot isolate the value of physiology itself.
  Only the pilot LIF adapter has a fitted post-spike hold.
- The chosen loss can reward a smooth trace that misses spikes. LIF produces
  no spike shape. Timing F1 depends on rate, detection definitions and silent
  commands. The 13 Noise 1 windows had no recorded spikes. The data cannot
  support claims of active-trial spike timing generalization to noise.
- [Internal AI review](research/pilot/REVIEW.md), frozen artifacts and code
  replay do not replace human review or multi-laboratory replication. No
  model changes to the interactive circuit follow from these findings.
