"""Self-contained manuscript layout. Run after figures.py, from the project root."""
import json
from pathlib import Path
import matplotlib
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph

root = Path("research")
fonts = Path(matplotlib.get_data_path()) / "fonts/ttf"
for font, file in [("Text","DejaVuSerif"),("UI","DejaVuSans"),("Strong","DejaVuSans-Bold")]:
    pdfmetrics.registerFont(TTFont(font, str(fonts / (file+".ttf"))))
c = Canvas(str(root/"NeuroGraph.pdf"), pagesize=(612,792), invariant=1)
c.setTitle("NeuroGraph | Numerical agreement, current transfer and circuit readout")
c.setAuthor("NeuroGraph research branch")
ink, accent, muted = "#142f40", "#08657e", "#425b67"
y = 0


def text(x, top, s, size=9, font="UI", color=ink):
    c.setFillColor(HexColor(color))
    c.setFont(font,size)
    c.drawString(x,top,s)


def page(category, title):
    global y
    if y:
        c.showPage()
    text(53,752,"NEUROGRAPH",10,"Strong",accent)
    text(409,752,"RESEARCH REPORT    /    0.2 RC1",8,"Strong",muted)
    c.setStrokeColor(HexColor("#a0b9c3"))
    c.line(53,740,559,740)
    c.line(53,48,559,48)
    text(53,30,"Computational neuroscience    /    Reproducible technical report    /    Unreviewed",8,"UI",muted)
    text(543,30,"%02d" % c.getPageNumber(),9,"Strong",accent)
    text(53,712,category.upper(),9,"Strong",accent)
    y = 699
    para(title,23,28,"Strong",ink,13)


def para(s,size=10.3,lead=15,font="Text",color=ink,gap=10):
    global y
    p = Paragraph(s,ParagraphStyle("p",fontName=font,fontSize=size,leading=lead,
                                   textColor=HexColor(color),splitLongWords=1))
    _,h = p.wrap(506,700)
    y -= h
    p.drawOn(c,53,y)
    y -= gap
    if y < 42:
        raise ValueError(f"Page {c.getPageNumber()} overflow at {y}: {s[:30]}")


def heading(s):
    para(s,12,17,"Strong",accent,4)


def figure(name,caption):
    global y
    h = 506*2.8/7.2
    c.drawImage(str(root/"figures"/(name+".png")),53,y-h,width=506,height=h)
    y -= h+6
    para(caption,8.6,12,"UI",muted,13)


def link(label,url):
    global y
    text(53,y-10,label,9.4,"UI",accent)
    c.linkURL(url,(53,y-14,555,y+2),relative=0)
    y -= 20


page("01    /    Abstract and motivation", "What survives a change of circuit?<br/>Numerical agreement and readout<br/>in NeuroGraph")
para("28 December 2026    ·    Software study    ·    94 cells, 613 directed pairs, 1,614 contacts",9,13,"UI",muted,18)
heading("Abstract")
para("A simulator can agree with another solver and still make poor predictions. We tested this distinction in a browser laboratory that couples an event log to three-dimensional synthetic cortical morphology. In a matched regular-spiking cell, maximum voltage disagreement with Brian2 was 5.68 × 10⁻¹⁴ mV under identical smooth integration. Across ten paired network inputs the largest population rate difference was 0.105 Hz. Four fast-spiking drives produced one excess spike in a second.")
para("A gain fitted to one mouse cell improved prediction on withheld current levels but lost its advantage on four other donors. A threshold-linear baseline outperformed the fitted neuron within the first cell. In a separate computational task, a linear decoder distinguished two input groups from downstream spikes. Across twelve new wirings, cutting half the connections reduced accuracy by 17.19 percentage points with a fixed decoder but by only 0.42 points after refitting. Direct projections alone reached 98.33% accuracy. The task supplies little evidence for a benefit of recurrence.")
heading("Why pair the experiments?")
para("The visual laboratory allows a user to remove a connection and replay the same background events. Such a contrast isolates the effect of a change within the equations. It does not establish that the change would have the same effect in tissue. We therefore separate implementation tests, prediction from current clamp, and a synthetic readout study.")
heading("Relation to other systems")
para("Brian2 provides flexible equations and compiled simulation [1]. NEST and NEURON provide complementary point and compartment controls [2, 3]. Open Source Brain already supports visual analysis and simulation of neuronal models [4]. The practical contribution here is a narrow workflow linking paired interventions, sign-coded propagation, recorded playback, and exportable tests in one inspectable circuit. No claim of priority is made.")

page("02    /    Model and instrumentation", "From membrane state to a visible event")
heading("Electrical model")
para("Each cell is one compartment. Geometry determines wiring and propagation distance. There is no cable equation. With time in ms, voltage in mV, capacitance in pF, conductance in nS and current in pA, the two-state model [5] obeys")
para("C dv/dt = k(v − vᵣ)(v − vₜ) − u + I + gᴇ(0 − v) + gᵢ(−75 − v)<br/>du/dt = a[U(v) − u]     ·     dg/dt = −g/τ between arrivals",11,18,"UI",accent,12)
para("For regular, bursting and low-threshold cells, U(v) = b(v − vᵣ). Fast-spiking cells use 0.025 max(v + 55, 0)³. At cutoff reset v to c and increment u by d. For low-threshold cells the cutoff is reduced by 0.1u, the reset increased by 0.04u and the new u capped at 670 pA. The four parameter sets and jitter distributions are in src/sim/cells.ts and circuit/build.ts. Recovery shapes spike spacing. There is no explicit refractory timer in this model.")
heading("Time and transmission")
para("Every 0.1 ms the engine delivers due contacts, adds seeded Bernoulli background and scheduled drive, integrates the membrane, schedules spikes and decays conductances. A spike in bin s schedules arrival at s + d, where d includes axonal travel at 0.3 m/s and release latency. Scaling applies at arrival. Excitation and inhibition decay with 5 and 9 ms time constants. Averaging a decaying conductance over a step D multiplies its initial value by (τ/D)[1 − exp(−D/τ)]. This preserves conductance area but approximates its product with voltage.")
para("The explicit trapezoid uses two substeps, or twenty when v exceeds vₜ + 8 mV at bin start. A crossing is interpolated and the remaining substep advanced by Euler. Smooth convergence does not imply second-order event accuracy. Cell and contact IDs in the engine queue are now 32-bit. Snapshots preserve order and pending arrivals.")
heading("What the animation measures")
para("A common playhead controls two engines with the same background stream. Spike bins, conductances and interpolated state drive rendering. State frames are 0.5 ms apart, with a nominal peak marker for a spike. These peaks are illustrative, not measured waveforms. Wall delays are capped and can slow playback. Structural cuts clip branch centrelines to a 40 µm slab. A separate matrix counts original directed pairs, while the heatmap counts test spikes in completed 10 ms bins. Neither structural view encodes firing.")

page("03    /    Numerical validation", "Agreement depends on what is matched")
figure("agreement","Figure 1. A · Paired mean rate differences and 95% t intervals over ten background seeds on one wiring. B · Count differences under constant drive. Zero means equal counts, without a claim about precise spike alignment.")
heading("Two single-cell tests")
para("We froze the criteria in commit 62c8c7b. The first run mismatched a heterogeneous cell to a nominal reference and failed by 0.197 mV. We removed the fixture jitter and kept the thresholds. Starting at −60 mV and zero recovery, the nominal cell took 40 pA for 100 ms. At 1,000 endpoints, Heun at 0.05 ms in each solver agreed within 10⁻⁹ mV and 10⁻⁹ pA. For 150 pA, Brian2 RK4 at 0.005 ms gave two spikes. The largest bin-midpoint difference was 0.0175 ms against a 0.1 ms limit.")
para("A separate subthreshold decay from 1 nS excitation and 2 nS inhibition gave peak current errors below 0.000021 pA. The ratios of summed absolute currents were 1.188812 and 1.188813. In a passive control, NEST matched the exponential solution and NEURON matched backward Euler to within 5 × 10⁻¹⁴ mV. Backward Euler differed from the analytic trajectory by up to 0.00734 mV. In a three-cell LIF test [9], NEST matched all 32 spikes and 6,000 voltages within 10⁻⁸ mV with +5 and −4 mV jumps delayed by 1.3 and 2.7 ms.")
heading("Paired network checks")
para("Ten paired noise seeds ran for 4 s after 200 ms settling. A 15 ms, 320 pA L4 pulse began at 1 s. Brian2 used independent event handling. Maximum absolute population difference was 0.105 Hz (limit 0.5). Cell-rate correlation was 0.999662 (minimum 0.98). The gates reflect prior results. Only 18 of 56 legacy physiological comparisons passed, including one of nine originally blind tests.")

page("04    /    Electrophysiology", "Testing a fitted response on new currents")
figure("recording","Figure 2. A · Raw threshold-crossing counts from Allen Cell Types specimen 464212183 and predicted counts. Lines connect sampled commands. B · Mean absolute error and conditional bootstrap intervals over nine held-out commands. The asterisk marks the post hoc hinge baseline.")
heading("Selection and normalization")
para("We selected one Sst-IRES-Cre mouse recording from the Allen Cell Types Database [6]. Long Square sweeps 19–36 form a regular ladder from −110 to 230 pA in 20 pA steps. We checked file digest, specimen, units, timing, shape, finiteness and a one-second command within 0.1 pA and 1 ms. Upward crossings at −20 mV counted as events when separated by at least 2 ms. This threshold is an analysis convention. The reporter label does not identify the cell as an exact low-threshold model.")
heading("Training, baselines and held-out error")
para("We chose a single multiplicative input gain for a noise-free nominal LTS cell. The grid ran from 0.25 to 2.00 in steps of 0.05. Odd sweeps minimized mean absolute count error with ties broken toward smaller gain. Even sweeps were held out, including the largest current. The fitted gain was 1.30. Conditional intervals resample the nine test commands 5,000 times with seed 7 and use percentile endpoints. They do not include parameter uncertainty or biological variation.")
para("Mean absolute error was 2.44 spikes versus 9.00 without scaling and 8.73 for an unconstrained affine fit. The latter permits negative predictions. After seeing the response shape we challenged these comparisons with a rectified linear fit using training sweeps only. Minimizing squared loss over integer thresholds yielded a smaller held-out error of 0.87 spikes. The paired excess error of scaled LTS was 1.57 [0.09, 3.24]. This exploratory result cautions against attributing the improvement to mechanistic fidelity.")

page("05    /    Circuit computation", "Readout loss depends on retraining")
figure("readout","Figure 3. A · Balanced test accuracy and paired-trial bootstrap intervals. B · Difference between full and direct-only classifiers on twelve additional wirings. Overlap at zero is genuine. Seven wirings had equal scores.")
heading("Controlled perturbation")
para("Motivated by perturbation-based neural readouts [7], we drove alternating groups of 12 L4 excitatory cells with 320 pA for 15 ms, one group per trial. Outside that population, each of 70 cells contributed one count in the first 60 ms after onset. Two responses shared the same background seed and settled state within each wiring condition. A centered linear least-squares decoder used ±1 labels, unit ridge penalty and a zero decision boundary. A second decoder used only the summed count. Train and test used disjoint seed pairs 1–40 and 41–80.")
para("On seed 7, pattern accuracy was 98.75% against 71.25% from the sum. Deleting 307 of 613 directed connections before settling reduced accuracy to 63.75% using fixed weights and centering, or 88.75% upon refitting. Removing every connection produced 50% accuracy. The intact minus refit effect was 10.0 points [2.5, 17.5] using 5,000 paired resamples.")
heading("A direct route is sufficient for this task")
para("On wiring seeds 8–19 we varied lesion masks with wiring, retaining the same noise split. Mean accuracy was 97.60% intact, 80.42% fixed after damage, and 97.19% refitted. The intact minus refit difference was 0.42 points [−1.98, 3.13] over wirings. Keeping only L4 excitatory projections to readout cells gave 98.33%. Full minus direct was −0.73 points [−1.98, 0.31]. The initial lesion effect did not generalize after refitting. Ceiling effects and a changed operating point preclude a general conclusion about recurrence.")

page("06    /    External checks and scaling", "Transferring fits and measuring cost")
figure("transfer","Figure 4. A · Within-cell error on unseen donors. The endpoint on the right has larger error. B · Single-thread simulation throughput across three seeds per synthetic size, excluding construction, warm-up, rendering and recording.")
heading("Transfer failed the joint criterion")
para("We fixed the gain and hinge learned on specimen 464212183. An ascending-ID sample of five additional Sst-positive mouse donors excluded one file above the 100 MB cap. We applied the same QC to the first valid Long Square per command in range. An initial failure on specimen 322500634 exposed misleading conversion attributes. Following AllenSDK [8], IVSCC 1.0 samples were interpreted directly as SI. All four retained cells passed, giving 67 commands.")
para("Averaging MAE equally by donor gave 11.18 spikes for scaled LTS, 8.95 nominal and 12.21 for the hinge. Paired differences were +2.23 [−2.98, 8.53] against nominal and −1.03 [−1.73, −0.13] against the hinge. Both upper bounds had to be negative. With four donors, bootstrap intervals are discrete and unstable. This sample cannot establish population performance.")
heading("Scale and visual constraints")
para("The density-independent event queue grows by occupied slot, avoiding a delay-by-contact allocation. Synthetic networks used 80% RS and 20% FS with 16 distinct targets per cell. On an AMD EPYC 9V74 under Node 24.22.3, 100,000 cells took a median 7.44 s per 100 ms, with 216,752 KiB peak process RSS. The simulator ran offline. No large anatomical reconstruction or GPU acceleration was measured.")
para("For the original display size, the paired simulation and recording cost 13.7 µs per bin. Chromium SwiftShader drew 1.28 frames/s at 1440 × 900 and 2.39 at 390 × 844. This limits interaction on software graphics. Hardware GPU behavior remains unmeasured.")

page("07    /    Reproduction and sources", "What an independent review should test")
heading("Reproduction")
para("Start with release 0.2.0-rc.1 and Node 24.22.3. Install the JavaScript lockfile with npm ci. In Python 3.12 install research/full.txt. Run bash research/reproduce.sh quick, then passive, timing and network. The study and transfer stages require access to Allen data under its terms. The replicate stage regenerates held-out readouts. The scale and figures stages rebuild the performance series and vector panels. Commands and inputs are indexed in RESEARCH_STATE.md and research/protocol.md.")
para("Gates were committed before comparison. They are internal regression bounds. The 56-test literature suite predates this work and was reproduced separately. The original scope, failed fixtures, post hoc controls and known limits are preserved in the repository. No external review or institutional endorsement is implied.")
heading("Threats to inference and next tests")
para("Noise seeds are conditional replications. Twelve graph seeds do not create twelve independent biological circuits. One mask per graph confounds damage and wiring variance. Subsequent work should vary masks within graphs, lower pulse strength to avoid ceiling effects, and test time windows after pulse offset. For physiology, independently sampled cells, repeated sweeps and alternative spike detectors would distinguish estimation noise from cell-to-cell mismatch. Stronger biophysics needs its own observations and prospective gates.")
heading("Primary sources and implementation references")
link("1   Stimberg, Brette & Goodman (2019). Brian 2. eLife 8, e47314.","https://doi.org/10.7554/eLife.47314")
link("2   NEST Initiative. iaf_psc_exp model documentation.","https://nest-simulator.readthedocs.io/en/stable/models/iaf_psc_exp.html")
link("3   NEURON. Programmatic mechanisms, passive current and current clamp.","https://nrn.readthedocs.io/en/latest/progref/modelspec/programmatic/mechanisms/mech.html")
link("4   Gleeson et al. (2019). Open Source Brain. Neuron 103, 395–411.e5.","https://doi.org/10.1016/j.neuron.2019.05.019")
link("5   Izhikevich. Dynamical Systems in Neuroscience. MIT Press, chapter 8.","https://mitpress.mit.edu/9780262514200/dynamical-systems-in-neuroscience/")
link("6   Allen Institute for Brain Science. Allen Cell Types Database. Accessed 28 Dec 2026.","https://celltypes.brain-map.org/")
link("7   Maass, Natschläger & Markram (2002). Neural Computation 14, 2531–2560.","https://doi.org/10.1162/089976602760407955")
link("8   Allen Institute. AllenSDK v2.16.2, NwbDataSet.get_sweep, lines 90–109.","https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109")
link("9   NEST Initiative. iaf_psc_delta model and delayed voltage jumps.","https://nest-simulator.readthedocs.io/en/stable/models/iaf_psc_delta.html")
y -= 6
para("Source files and direct NWB links are listed in DATASET_PROVENANCE.md. Data use is restricted to the applicable Allen terms. Figures derive from research/results. Test intervals are descriptive, conditional on the specified training sets and protocols.",8.6,12,"UI",muted)
c.save()
