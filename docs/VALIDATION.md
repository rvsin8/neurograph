# Validation

Does the model behave like cortex, or only like its author's idea of cortex? It was put through published experiments, under rules that were written down and committed before the model was run against them ([`570e099`](https://github.com/rvsin8/neurograph/commit/570e099)).

<!-- headline -->
**18 of 56 measurements agree**, and 6 more go in the right direction. Of the 9 tests whose answer was not known beforehand, in which interneurons are silenced or driven, 1 agrees, 6 go in the right direction but fall short, and 2 go the wrong way.
<!-- /headline -->

In short:

- **Trust it for cause and effect inside the model.** The control circuit makes those comparisons exact, and an independent simulator gives the same results.
- **Do not trust it to predict cortex**, least of all what happens when inhibition is disturbed. Most effects have the right sign, and nearly all are several times too small.
- **Nothing here is a new finding about the brain.** The tests ask whether the model can repeat what others have measured.

## Results

<!-- summary -->
| Test | Agree | Right direction | Differ |
| --- | --- | --- | --- |
| Rate at rest | 4 of 8 | – | 4 |
| Spread between cells | 3 of 8 | – | 5 |
| Irregular firing | 0 of 1 | – | 1 |
| Balance onto layer 5 | 0 of 1 | – | 1 |
| Delay behind layer 4 | 0 of 2 | – | 2 |
| Order of cell types | 1 of 3 | – | 2 |
| Size of the response | 4 of 8 | – | 4 |
| Silencing, *blind* | 1 of 7 | 5 | 1 |
| Driving, *blind* | 0 of 2 | 1 | 1 |
| Switching off layer 4 | 1 of 2 | – | 1 |
| Connection probability | 4 of 11 | – | 7 |
| Size of one connection | 0 of 3 | – | 3 |
| **All** | **18 of 56** | **6** | **32** |
<!-- /summary -->

*Blind* tests had no known answer when the rules were written. For the others the model's behaviour was already described in [MODEL.md](MODEL.md), so they test the model but not foresight.

### Silencing and driving interneurons

![Recorded and modelled change of pyramidal cell firing](validation/silencing.svg)

In each test a current into the interneurons was adjusted until *their own* firing changed as published. The figure shows what the excitatory cells then did. The app has the same experiment: open **Silencing**, pick a cell type and press *Match the recorded dose*.

The model gets the direction right and the size wrong. It also fails the two tests that show whether inhibition keeps a network stable. In the recordings, inhibitory cells that are driven fire *less*, because the excitation they depend on collapses, and basket cells of layer 2/3 fire *more* when all of them are suppressed. In the model they simply follow the current.

### Is it only this circuit?

The rules name circuit 7, the one on show. Afterwards the whole comparison was repeated in twelve circuits, grown from other seeds by the same wiring rules. These runs used 5 noise seeds each instead of 20, so circuit 7 comes out slightly differently in the two columns. The same tests fail in nearly every circuit. Circuit 7 shows smaller effects than most.

<!-- circuits -->
Between 16 and 26 of the 56 measurements agree, depending on the circuit, and 1 to 2 of the 9 blind tests.

| Blind test | Recorded | Circuit 7 | Circuits 1 to 12: lowest, middle, highest | In range |
| --- | --- | --- | --- | --- |
| Silencing: L2/3 Martinotti −88%: L2/3 pyramidal | +78% (+25% to +130%) | +8% | +5%, +11%, +25% | 1 of 12 |
| Silencing: L2/3 Martinotti −68%: L2/3 pyramidal | +20% (+2% to +39%) | +6% | +3%, +8%, +18% | 12 of 12 |
| Silencing: L5 Martinotti −100%: L5 pyramidal | +67% (+15% to +118%) | +4% | +4%, +5%, +10% | 0 of 12 |
| Silencing: L4 basket −68%: L4 spiny stellate | +52% (+28% to +76%) | +12% | +13%, +22%, +54% | 2 of 12 |
| Silencing: L2/3 basket −28%: L2/3 pyramidal | +73% (+47% to +99%) | +5% | +4%, +7%, +10% | 0 of 12 |
| Silencing: all PV cells: pyramidal cells | +160% (+40% to +280%) | +9% | +8%, +13%, +23% | 0 of 12 |
| Silencing: all PV cells: L2/3 basket | +33% (above 0%) | −43% | −85%, −64%, −41% | 0 of 12 |
| Driving: L2/3 basket +32%: L2/3 pyramidal | −38% (−53% to −24%) | −6% | −12%, −8%, −4% | 0 of 12 |
| Driving: all inhibitory cells: their own rate in L2/3 | < 0 Hz per pA | +0.26 | +0.24, +0.27, +0.32 | 0 of 12 |
<!-- /circuits -->

### Why the effects are too small

<!-- own -->
Only 10 to 13% of the inhibition that excitatory cells receive at rest comes from cells of the slice. The rest is background. It stands for the tissue around the slice, and nobody can silence it.
<!-- /own -->

That suggests an explanation, which was then tested. The inhibitory background was removed, and the inhibitory connections were strengthened until the average inhibition was back to what it had been. Nothing else changed. **This test was thought up after seeing the results**, and the variant is not the model in the app.

<!-- explanation -->
| Test | Recorded | Model | Model, inhibition from its own cells |
| --- | --- | --- | --- |
| Silencing: L2/3 Martinotti −88%: L2/3 pyramidal | +78% (+25% to +130%) | +8% ± 1% | +11% ± 1%, right direction |
| Silencing: L2/3 Martinotti −68%: L2/3 pyramidal | +20% (+2% to +39%) | +6% ± 1% | +9% ± 1%, **agrees** |
| Silencing: L5 Martinotti −100%: L5 pyramidal | +67% (+15% to +118%) | +4% ± 2% | +10% ± 1%, right direction |
| Silencing: L4 basket −68%: L4 spiny stellate | +52% (+28% to +76%) | +12% ± 1% | +53% ± 1%, **agrees** |
| Silencing: L2/3 basket −28%: L2/3 pyramidal | +73% (+47% to +99%) | +5% ± 1% | +18% ± 2%, right direction |
| Silencing: all PV cells: pyramidal cells | +160% (+40% to +280%) | +9% ± 1% | +38% ± 3%, right direction |
| Silencing: all PV cells: L2/3 basket | +33% (above 0%) | −43% ± 3% | −53% ± 4%, differs |
| Driving: L2/3 basket +32%: L2/3 pyramidal | −38% (−53% to −24%) | −6% ± 1% | −14% ± 1%, right direction |
| Driving: all inhibitory cells: their own rate in L2/3 | < 0 | +0.26 ± 0.01 Hz per pA | +0.16 ± 0.01 Hz per pA, differs |
<!-- /explanation -->

The explanation holds for layer 4, where silencing the basket cells now has the recorded effect. In layers 2/3 and 5 the effects grow too, by a factor of 1.4 to 4, but most still fall short. Driven inhibitory cells still fire more, so the circuit is still not one that inhibition keeps stable. Excitation among the pyramidal cells is probably too weak for that, which has not been tested.

The variant has a price. Its inhibitory connections had to become about ten times stronger, and layer 2/3 pyramidal cells fire at 4.9 Hz at rest instead of 1.9, which is outside the recorded range.

The parameters were **not** retuned to pass these tests. Doing so would use up the only independent evidence there is.

### What else differs

- **Timing.** After a touch, recorded cells of layers 2/3 and 5 respond within 2 ms of layer 4, because the thalamus drives them as well. In the model they have to wait for layer 4, for 14 and 24 ms.
- **Layer 5 without layer 4.** Recorded cells respond as before. Model cells fall silent, for the same reason.
- **Which cells fire first.** Recorded basket cells lead in every layer. Here they lead only in layer 2/3, because the current goes into excitatory cells alone.
- **Connections.** Single connections are 8 to 14 times stronger than recorded, to make up for the small number of cells. Those from layer 4 to 2/3 and from 2/3 to 5 are also three to six times too frequent.
- **Variety.** Recorded cells of one type differ more in how much they fire, and fire less regularly.

### All comparisons

<details>
<summary>The full table, with ranges and sources</summary>

<!-- every -->
| Test |  | Recorded | Accepted range | Model | Verdict | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Rate at rest, Hz | L2/3 pyramidal | 0.60 | 0.50 to 4.50 | 1.94 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 basket | 11.7 | 7.50 to 23.3 | 7.39 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 Martinotti | 0.40 | 0.03 to 4.10 | 4.78 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 spiny stellate | 0.10 | 0.00 to 0.70 | 1.37 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 basket | 7.80 | 4.30 to 14.7 | 3.60 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 pyramidal | 2.60 | 0.40 to 11.5 | 2.48 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 basket | 17.2 | 4.60 to 22.0 | 8.11 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 Martinotti | 1.70 | 0.50 to 6.90 | 4.47 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
| Spread between cells, SD/mean | L2/3 pyramidal | 1.37 |  | 0.71 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 basket | 0.64 |  | 0.73 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 Martinotti | 1.39 |  | 0.41 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 spiny stellate | 1.60 |  | 0.79 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 basket | 0.71 |  | 1.22 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 pyramidal | 1.13 |  | 0.34 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 basket | 0.85 |  | 0.32 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 Martinotti | 1.26 |  | 0.20 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
| Irregular firing, CV of intervals | all cells | > 0.8 | above 0.80 | 0.67 | differs | [Potjans and Diesmann 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3920768/) |
| Balance onto layer 5, ratio | inhibitory / excitatory | 1.79 | 0.89 to 2.68 | 0.63 | differs | [Pluta et al. 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4624464/) |
| Delay behind layer 4, ms | L2/3 pyramidal | 1.90 | −3.10 to 6.90 | 14.1 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 pyramidal | 0.90 | −4.10 to 5.90 | 23.9 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
| Order of cell types | layer 2/3 | PV, E, SST |  | PV, E, SST | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | layer 4 | PV, E |  | E, PV | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | layer 5 | PV, E, SST |  | E, PV, SST | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
| Size of the response, spikes in 50 ms | L2/3 pyramidal | 0.50 | 0.30 to 0.80 | 0.85 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 basket | 2.90 | 0.60 to 4.10 | 1.51 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L2/3 Martinotti | 0.50 | 0.20 to 0.70 | 0.55 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 spiny stellate | 0.10 | 0.00 to 0.30 | 1.37 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L4 basket | 2.00 | 1.50 to 3.10 | 0.84 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 pyramidal | 0.80 | 0.00 to 1.30 | 0.88 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 basket | 2.50 | 1.70 to 3.60 | 0.73 | differs | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
|  | L5 Martinotti | 0.30 | 0.00 to 0.60 | 0.34 | **agrees** | [Yu et al. 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/) |
| Silencing | L2/3 Martinotti −88%: L2/3 pyramidal | +78% | +25% to +130% | +8% ± 1% | right direction | [Xu et al. 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556168/) |
|  | L2/3 Martinotti −68%: L2/3 pyramidal | +20% | +2% to +39% | +6% ± 1% | **agrees** | [Neske and Connors 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4960236/) |
|  | L5 Martinotti −100%: L5 pyramidal | +67% | +15% to +118% | +4% ± 2% | right direction | [Neske and Connors 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4960236/) |
|  | L4 basket −68%: L4 spiny stellate | +52% | +28% to +76% | +12% ± 1% | right direction | [Xu et al. 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556168/) |
|  | L2/3 basket −28%: L2/3 pyramidal | +73% | +47% to +99% | +5% ± 1% | right direction | [Atallah et al. 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3743079/) |
|  | all PV cells: pyramidal cells | +160% | +40% to +280% | +9% ± 1% | right direction | [Moore et al. 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5875716/) |
|  | all PV cells: L2/3 basket | +33% | above 0% | −43% ± 3% | differs | [Moore et al. 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5875716/) |
| Driving | L2/3 basket +32%: L2/3 pyramidal | −38% | −53% to −24% | −6% ± 1% | right direction | [Atallah et al. 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3743079/) |
|  | all inhibitory cells: their own rate in L2/3 | < 0 | below 0.00 | 0.26 ± 0.008 | differs | [Sanzeni et al. 2020](https://doi.org/10.7554/eLife.54875) |
| Switching off layer 4 | L2/3 pyramidal | −100% |  | −104% ± 4% | **agrees** | [Constantinople and Bruno 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC4203320/) |
|  | L5 pyramidal | 0% | −50% to +50% | −107% ± 4% | differs | [Constantinople and Bruno 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC4203320/) |
| Connection probability | L2/3 pyramidal to L2/3 basket | 51% | 37% to 65% | 60% | **agrees** | Pala and Petersen 2015, in vivo |
|  | L2/3 pyramidal to L2/3 Martinotti | 31% | 20% to 43% | 62% | differs | Pala and Petersen 2015, in vivo |
|  | L2/3 pyramidal to L2/3 pyramidal | 8.3% | 6.5% to 10.5% | 26% | differs | Holmgren et al. 2003 |
|  | L2/3 basket to L2/3 pyramidal | 67% | 51% to 79% | 62% | **agrees** | Kapfer et al. 2007 |
|  | L2/3 Martinotti to L2/3 pyramidal | 49% | 34% to 64% | 60% | **agrees** | Kapfer et al. 2007 |
|  | L4 spiny stellate to L4 spiny stellate | 20% | 17.1% to 23% | 22% | **agrees** | Feldmeyer et al. 2005 |
|  | L4 spiny stellate to L4 basket | 43% | 36% to 51% | 78% | differs | Beierlein et al. 2003 |
|  | L4 basket to L4 spiny stellate | 44% | 37% to 51% | 67% | differs | Beierlein et al. 2003 |
|  | L4 spiny stellate to L2/3 pyramidal | 10.0% | 7.9% to 12.6% | 60% | differs | Feldmeyer et al. 2002, 2005 |
|  | L2/3 pyramidal to L5 pyramidal | 18.7% | 16.7% to 21% | 58% | differs | Kampa et al. 2006 |
|  | L5 pyramidal to L5 pyramidal | 12.0% | 10.3% to 13.9% | 10.0% | differs | Wang et al. 2006 |
| Size of one connection, mV | L2/3 pyramidal to L2/3 basket | 0.39 | 0.20 to 0.78 | 3.10 | differs | [Pala and Petersen 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4305188/) |
|  | L2/3 pyramidal to L2/3 Martinotti | 0.21 | 0.10 to 0.42 | 2.92 | differs | [Pala and Petersen 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4305188/) |
|  | L5 pyramidal to L5 pyramidal | 0.27 | 0.13 to 0.49 | 3.58 | differs | [Campagnola et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9970277/) |
<!-- /every -->

± is the 95% confidence interval over noise seeds. L5 pyramidal to L5 pyramidal differs by the rule, but rests on only 10 pairs in the model, which are too few to tell.

</details>

## Do the findings depend on the exact parameters?

Twelve parameters were changed: the four kinds of connection strength, both backgrounds, both synaptic decay times, the driving force of inhibition, conduction velocity, membrane capacitance and recovery after a spike. First each one alone, by a fifth up or down. Then all at once, at random within the same range.

<!-- robust -->
| Finding | One parameter changed (24 sets) | All changed at random (200) | Of those, with 0.1 to 10 Hz at rest (171) |
| --- | --- | --- | --- |
| The volley reaches layer 4, then layer 2/3, then layer 5 | 24 | 199 | 171 |
| It gets as far as half of layer 5 | 24 | 186 | 163 |
| Without the output of layer 4, less than a fifth of the response is left in layers 2/3 and 5 | 24 | 200 | 171 |
| With inhibition at a quarter, excitatory cells fire more | 24 | 200 | 171 |
| Silencing the interneurons of layer 2/3 raises pyramidal firing there | 22 | 157 | 156 |
| It does so by less than 73%, the effect recorded with 28% of the PV spikes gone | 24 | 195 | 171 |
| Driving all inhibitory cells makes them fire more, not less | 24 | 200 | 171 |
<!-- /robust -->

<!-- exceptions -->
Not with background excitation −17% and excitatory decay time −17%: *silencing the interneurons of layer 2/3 raises pyramidal firing there.*
<!-- /exceptions -->

What the model gets right and what it gets wrong both survive. They come from its wiring and from the parts it lacks, not from fine tuning within this range.

## Is the simulation itself right?

The same circuit, background events and currents were given to [Brian2](https://brian2.readthedocs.io), an established simulator. It has its own statement of the equations, its own integrator (fourth-order Runge-Kutta, step 0.005 ms) and its own event handling. Only the inputs are shared.

<!-- cells -->
| Cells without connections | Spikes here | In Brian2 | Matched within 1 ms | Mean offset |
| --- | --- | --- | --- | --- |
| Regular spiking | 2735 | 2735 | 99.9% | 0.000 ms |
| Intrinsically bursting | 1034 | 1034 | 100.0% | +0.004 ms |
| Low-threshold spiking | 1095 | 1095 | 99.9% | +0.005 ms |
| Fast spiking | 2595 | 2593 | 99.8% | +0.007 ms |
<!-- /cells -->

<!-- network -->
| Whole network | Rate here, Hz | In Brian2 | Difference | Spikes after the volley, here / Brian2 | Change with all PV cells silenced, here / Brian2 |
| --- | --- | --- | --- | --- | --- |
| L2/3 pyramidal | 2.15 | 2.14 | +0.01 ± 0.03 | 1.01 / 1.03 | +30% / +31% |
| L2/3 basket | 7.77 | 7.74 | +0.03 ± 0.18 | 2.10 / 2.14 | −100% / −100% |
| L2/3 Martinotti | 5.02 | 4.99 | +0.03 ± 0.09 | 0.82 / 0.85 | +7% / +8% |
| L4 spiny stellate | 1.68 | 1.68 | 0.00 ± 0.01 | 1.45 / 1.45 | +15% / +16% |
| L4 basket | 3.80 | 3.80 | 0.00 ± 0.02 | 1.03 / 1.03 | −100% / −100% |
| L5 pyramidal | 2.76 | 2.72 | +0.04 ± 0.03 | 1.20 / 1.17 | +19% / +21% |
| L5 basket | 8.31 | 8.21 | +0.11 ± 0.18 | 1.50 / 1.48 | −100% / −100% |
| L5 Martinotti | 4.66 | 4.63 | +0.03 ± 0.16 | 1.07 / 1.07 | +13% / +12% |
<!-- /network -->

**This check found an error, now corrected.** The engine used to hold the conductances of a step at the value they had at its start, and fired 3 to 9% too many spikes under noisy input. The older test, against ever finer steps of the engine's own scheme, could not see this. The engine now uses the mean conductance of each step and a second-order scheme ([MODEL.md](MODEL.md#one-step)). The correction changed one of the 56 verdicts, for the worse: basket cells of layer 2/3 fire at 7.4 Hz at rest instead of 7.9, and the accepted range starts at 7.5.

## The rules

What follows was fixed beforehand. The published numbers and the functions that give the verdicts are in [`src/sim/published.ts`](../src/sim/published.ts). All numbers were read in the full text of the papers.

No equation and no parameter of the model has changed since commit `053c6d2`, only the numerical method, as described above. None of its values was chosen with the studies below in mind.

Some answers were known before the rules were written, because the model's behaviour was already described in [MODEL.md](MODEL.md): its rates at rest, the order and delay of the layers, and the silence of layer 5 once layer 4 is cut off. The silencing and driving of interneurons had never been tried. Those are predictions.

Everything runs in circuit 7, the one on show. 200 ms are simulated and discarded first.

| Test | What is done to the model | Rule |
|---|---|---|
| Rates at rest | Nothing, 20 noise seeds of 4 s | The mean of a population lies between the quartiles of the recorded cells |
| Spread of rates between cells | The same runs | Standard deviation divided by mean is at least half the published ratio |
| Irregular firing | The same runs | Mean coefficient of variation of the intervals between spikes above 0.8, as in the full-scale model of Potjans and Diesmann |
| Balance onto layer 5 | The same runs | Ratio of inhibitory to excitatory conductance within 50% of the published charge ratio |
| Latencies | 320 pA into all layer 4 excitatory cells for 15 ms, 200 noise seeds | Delay of layers 2/3 and 5 behind layer 4 within 5 ms of the published one, which is the spread between recorded cells |
| Order of cell types | The same runs | Basket cells first, then excitatory cells, then Martinotti cells, in each layer |
| Size of the response | The same runs | Extra spikes in the first 50 ms between the quartiles of the recorded cells |
| Silencing or driving one interneuron type, *blind* | A constant current into every cell of that type, adjusted until **their own** firing changes as published. 20 noise seeds of 4 s, against the identical run without the current | The change in the pyramidal cells lies in the published 95% interval |
| Silencing all PV cells, *blind* | The same current into every PV cell from 50 ms before the volley until 100 ms after it, adjusted until layer 4 PV cells fall to 55% | Pyramidal cells change by the published amount, and PV cells of layer 2/3 fire **more**, as they did in the recordings |
| Driving all inhibitory cells, *blind* | 0, 10 and 20 pA into every inhibitory cell | Their mean rate in layer 2/3 **falls**, the sign of a network that inhibition keeps stable |
| Switching off layer 4 | The volley, with every output of layer 4 excitatory cells cut | Layer 2/3 falls silent. The response of layer 5 changes by less than half |
| Connection probability | Pairs less than 100 µm apart in 12 circuits | Inside the 95% interval of the published pairs |
| Size of one connection | One spike into a resting cell without background | Within the published quartiles, or within a factor of two of the median |

In the two tests taken from Atallah et al., cells were responding to a visual stimulus. For those, a steady current into layer 4 first brings the interneurons to their published rate.

Verdicts for a published change are *agrees* (inside the interval), *right direction* (outside, but with the same sign and clearly different from zero) or *differs*.

### Settled while writing the script

The rules left these details open. None was chosen by its effect on a verdict.

- Spikes are counted for 4 s, starting 100 ms after the current. The current is adjusted, on the same noise seeds, until the interneurons are within 0.5% of the published change.
- The distance between two cells is measured along the layers, because many of the pairs lie in different layers.
- The latency of a cell is the time to half of its peak rate, as in Yu et al., and that of a population is the median over the cells that respond.
- Layer 2/3 counts as silent if a loss of 100% lies inside the 95% interval.
- The effect of driving all inhibitory cells is the slope between 0 and 20 pA, over basket and Martinotti cells of layer 2/3.
- Moore et al. give interquartile ranges over cells instead of intervals of the mean. Those ranges are used as they are.

## What this cannot show

- **One set of rules.** Twelve circuits grown by the same wiring rules are not twelve hypotheses about cortex.
- **Mixed evidence.** The recordings come from several cortical areas of mice and rats, awake, anaesthetised and in slices. No single brain has all these values.
- **Small samples.** The rates of layer 2/3 pyramidal cells rest on five recorded cells. Wide published ranges are easy to agree with.
- **A count, not a score.** The 56 measurements are not independent and not equally important.

## Repeat it

```bash
npm run recordings     # the comparison, about 5 minutes on 4 cores
npm run sensitivity    # the parameter study, about 6 minutes
npm run report         # the tables and the figure on this page

node scripts/recordings.ts docs/validation 1-12 5                              # twelve circuits
node scripts/recordings.ts docs/validation/background-handed-over 7 20 1       # the test of the explanation
```

The check against Brian2 needs Python and a C++ compiler:

```bash
pip install -r scripts/brian2/requirements.txt
node scripts/brian2/export.ts /tmp/runs 7 10
python scripts/brian2/compare.py /tmp/runs docs/validation/engine.json
```

| File in [`docs/validation`](validation) | What it holds |
|---|---|
| `recordings.csv`, `recordings.json` | The 56 comparisons. The app reads the second one |
| `measurements.json` | Everything measured for them, down to the rate of each cell |
| `circuits.json` | The 56 comparisons in twelve circuits |
| `sensitivity.csv`, `sensitivity.json` | Every set of parameters and its outcome, and the counts |
| `engine.json` | The check against Brian2 |
| `background-handed-over/` | The test of the explanation |

The same commit gives the same files, byte for byte. GitHub checks this for the comparison on every change to a pull request.

## Sources

<!-- sources -->
- Atallah et al. 2012. Parvalbumin-expressing interneurons linearly transform cortical responses to visual stimuli. *Neuron 73:159–170*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC3743079/). Visual cortex of anaesthetised mice, layer 2/3, during drifting gratings.
- Campagnola et al. 2022. Local connectivity and synaptic dynamics in mouse and human neocortex. *Science 375:eabj5861*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC9970277/). Slices of mouse visual cortex.
- Constantinople and Bruno 2013. Deep cortical layers are activated directly by thalamus. *Science 340:1591–1594*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC4203320/). Barrel cortex of sedated rats, whisker deflection.
- Moore et al. 2018. Rapid rebalancing of excitation and inhibition by cortical circuitry. *Neuron 97:1341–1355*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC5875716/). Auditory cortex of mice, during sounds.
- Neske and Connors 2016. Distinct roles of SOM and VIP interneurons during cortical Up states. *Front Neural Circuits 10:52*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC4960236/). Slices of mouse barrel cortex, during Up states.
- Pala and Petersen 2015. In vivo measurement of cell-type-specific synaptic connectivity and synaptic transmission in layer 2/3 mouse barrel cortex. *Neuron 85:68–75*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC4305188/). Barrel cortex of anaesthetised mice, layer 2/3.
- Pluta et al. 2015. A direct translaminar inhibitory circuit tunes cortical output. *Nat Neurosci 18:1631–1640*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC4624464/). Barrel cortex of awake mice, whiskers touching a bar.
- Potjans and Diesmann 2014. The cell-type specific cortical microcircuit: relating structure and activity in a full-scale spiking network model. *Cereb Cortex 24:785–806*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC3920768/). A model of 80,000 neurons, and a table of paired recordings.
- Sanzeni et al. 2020. Inhibition stabilization is a widespread property of cortical networks. *eLife 9:e54875*. [Link](https://doi.org/10.7554/eLife.54875). Upper layers of visual, somatosensory and motor cortex of awake mice.
- Xu et al. 2013. Neocortical somatostatin-expressing GABAergic interneurons disinhibit the thalamorecipient layer 4. *Neuron 77:155–167*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC3556168/). Slices of mouse somatosensory cortex, during UP states.
- Yu et al. 2019. Recruitment of GABAergic interneurons in the barrel cortex during active tactile behavior. *Neuron 104:412–427*. [Link](https://pmc.ncbi.nlm.nih.gov/articles/PMC6813892/). Barrel cortex of awake mice.

The numbers of connected and tested pairs of Holmgren et al. 2003, Kapfer et al. 2007, Feldmeyer et al. 2005, Beierlein et al. 2003, Feldmeyer et al. 2002, 2005, Kampa et al. 2006 and Wang et al. 2006 are quoted from the table in Potjans and Diesmann 2014.
<!-- /sources -->
