# Literature and scope

The question is whether a simple readout can recover **which** group was driven from downstream counts after damage. The perturbation/readout framing is motivated by Maass, Natschläger and Markram, [Real-Time Computing Without Stable States](https://doi.org/10.1162/089976602760407955), Neural Computation 14, 2002. NeuroGraph classifies a single pulse in a fixed window. This is narrower than the time-varying computations studied in that paper. A direct-only control tests the simpler explanation that different projection patterns suffice. The protocol was logged before scoring. Bibliographic checks followed the initial choice of question, so this is exploratory.

|Source|Relationship to this release|
|---|---|
|Izhikevich, [Dynamical Systems in Neuroscience](https://mitpress.mit.edu/9780262514200/dynamical-systems-in-neuroscience/), MIT Press|Two-state model family. Actual parameters, jitter and resets are specified by the source, independent of the textbook figure numbers.|
|Stimberg, Brette and Goodman, [Brian 2](https://doi.org/10.7554/eLife.47314), eLife 8, 2019|Extensible equation-based simulation and generated code. We use its unit checking and independent integration.|
|Gleeson et al., [Open Source Brain](https://doi.org/10.1016/j.neuron.2019.05.019), Neuron 103, 2019|The closest overlap is browser-based visualization, simulation and analysis of neuronal models. NeuroGraph instead focuses on paired intervention replay and matched observations in one small circuit. No priority claim.|
|[NEST iaf_psc_exp](https://nest-simulator.readthedocs.io/en/stable/models/iaf_psc_exp.html) and [NEURON mechanisms](https://nrn.readthedocs.io/en/latest/progref/modelspec/programmatic/mechanisms/mech.html)|Reference exact point dynamics and passive compartment integration, respectively.|
|[Allen Cell Types](https://celltypes.brain-map.org/) and [AllenSDK](https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109)|Primary data and authoritative SI conversion rule for legacy recordings.|

Verification scope was publisher-deposited DOI records for the three articles (including abstracts where supplied), MIT Press catalog for the book, official simulator documentation and the source files for the data loader. This is a focused comparison. No exhaustive novelty review, full-text verification of each textbook parameter, or re-audit of every citation in the older 56-test suite is claimed.
