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

## NG-Allen-1 · what the comparison adds

The question is whether a physiological parameter restriction improves a
shared population model on new animals. Predictors see the command alone.
No score in this study is directly comparable to a cell-specific fit or a
different spike-prediction metric. We checked the following source articles
in full text and matched their titles and DOI metadata on 28 December 2026.

|Primary source|Where to check|Implication for this design|
|---|---|---|
|Teeter et al., [Generalized leaky integrate-and-fire models classify multiple neuron types](https://doi.org/10.1038/s41467-017-02717-4), Nature Communications 9, 709 (2018)|[Methods, noise stimuli](https://pmc.ncbi.nlm.nih.gov/articles/PMC5818568/)|Noise 1 and Noise 2 are different realizations. Their fit used Noise 1 and held out Noise 2. Our models fit only steps from development donors and score a single Noise 1 window from new donors. Our LIF comparator omits the GLIF hierarchy.|
|Gouwens et al., [Systematic generation of biophysically detailed models for diverse cortical neuron types](https://doi.org/10.1038/s41467-017-02718-3), Nature Communications 9, 710 (2018)|[Results, prediction of responses to unseen stimuli](https://pmc.ncbi.nlm.nih.gov/articles/PMC5818534/)|Noisy current, ramps and a series of depolarizing steps probe stimulus generalization. Those detailed cell models address another scale. This pilot tests four shared point predictors on two families.|
|McGarry et al., [Quantitative classification of somatostatin-positive neocortical interneurons identifies three interneuron subtypes](https://doi.org/10.3389/fncir.2010.00012), Frontiers in Neural Circuits 4, 12 (2010)|[Electrophysiological group table, input resistance](https://pmc.ncbi.nlm.nih.gov/articles/PMC2896209/)|Reported group means of about 470, 475 and 256 MΩ support variation at the scale of hundreds of MΩ. The preparation and recording temperature differ. These group means cannot define bounds for individual Allen cells.|
|Scala et al., [Layer 4 of mouse neocortex differs in cell types and circuit organization between sensory areas](https://doi.org/10.1038/s41467-019-12058-z), Nature Communications 10, 4174 (2019)|[Results and Fig. 4, V1 and S1 SOM-positive cells](https://pmc.ncbi.nlm.nih.gov/articles/PMC6744474/)|Input resistance and time constant vary with area and cell type. A single shared parameter vector discards such structure.|

The [Allen catalog](https://celltypes.brain-map.org/), [archive identifiers](DATASET_PROVENANCE.md),
[AllenSDK conversion](https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109)
and MIT Press model-family source above support the other three references
in the companion study. The proposed restriction is an engineering assumption.
The frozen search and the contradictory rankings by voltage and firing are
the contribution. No novelty claim about the models or datasets is made.
