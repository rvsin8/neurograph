"""Render the NG-Allen-1 technical manuscript from locked evidence."""
import json
import math
import re
from pathlib import Path

import matplotlib
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

from cohort import PILOT, ROOT, require
from export import read, summary

info = summary()
require(info == read('inspector'), 'inspector and report mismatch')
primary, secondary = [read('report')[k] for k in ('primary', 'secondary')]
fit = read('fit')['arms']
development, testing = read('development'), read('test')
old = json.loads((ROOT/'research/results/transfer.json').read_text())
methods = ['constrained', 'nominal', 'lif', 'wide']
names = dict(nominal='Original LTS', constrained='Constrained LTS', lif='Fitted LIF', wide='Wide LTS')
means = primary['summaries']
effects = primary['effects']
spikes = info['primary']['spikes']
n = primary['n']
figpath = PILOT/'figures'
fonts = Path(matplotlib.get_data_path())/'fonts/ttf'
for font, stem in [('Body','DejaVuSerif'), ('UI','DejaVuSans'), ('Bold','DejaVuSans-Bold')]:
    pdfmetrics.registerFont(TTFont(font, str(fonts/(stem+'.ttf'))))
output = PILOT/'NeuroGraph-Donor-Study.pdf'
c = Canvas(str(output), pagesize=(612,792), invariant=1, pageCompression=1, initialFontName='UI')
c.setTitle('Do physiological constraints improve predictions across mouse donors?')
c.setAuthor('NeuroGraph · NG-Allen-1 research branch')
c.setCreator('NeuroGraph / research/pilot/paper.py')
c.setSubject('A prospective test of population parameters in 28 Allen Cell Types donors')
INK, TEAL, GRAY, HAIR, PAPER = '#132e3b', '#006d61', '#456372', '#bdcdd0', '#eff6f5'
LEFT, RIGHT, WIDTH = 51, 561, 510
y = 0


def draw(x, yy, text, size=9., face='UI', color=INK, align='left'):
    c.setFont(face, size)
    c.setFillColor(HexColor(color))
    fn = c.drawRightString if align == 'right' else c.drawString
    fn(x, yy, str(text))


def line(yy, color=HAIR):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(.65)
    c.line(LEFT, yy, RIGHT, yy)


def finish():
    print(f'Page {c.getPageNumber()} body bottom {y:.1f} pt')
    if y < 48:
        raise ValueError(f'overflow page {c.getPageNumber()} by {48-y:.1f} pt')
    c.showPage()


def page(section, title, size=20):
    global y
    if y:
        finish()
    number = c.getPageNumber()
    c.bookmarkPage(f'p{number}')
    c.addOutlineEntry(section.title(), f'p{number}')
    draw(LEFT, 754, 'NEUROGRAPH', 10, 'Bold', TEAL)
    draw(RIGHT, 754, 'NG-ALLEN-1     /     DONOR VALIDATION     /     28 DEC 2026', 8, 'UI', GRAY, 'right')
    line(743)
    line(45)
    draw(LEFT, 27, 'NeuroGraph 0.2     /     Research manuscript     /     AI-assisted, no external peer review', 8, 'UI', GRAY)
    draw(RIGHT, 27, f'{number:02d}     /     09', 8, 'Bold', TEAL, 'right')
    draw(LEFT, 718, f'{number:02d}     {section.upper()}', 9, 'Bold', TEAL)
    y = 706
    para(title, size, size*1.18, 'Bold', INK, 14)


def para(s, size=10.15, leading=14.45, font='Body', color=INK, gap=10):
    global y
    p = Paragraph(s, ParagraphStyle('main', fontName=font, fontSize=size,
                  textColor=HexColor(color), leading=leading, splitLongWords=1))
    _, h = p.wrap(WIDTH, 710)
    y -= h
    p.drawOn(c, LEFT, y)
    y -= gap


def heading(s):
    para(s, 11.3, 14, 'Bold', TEAL, 5)


def equation(s):
    para(s, 10.25, 14, 'UI', INK, 8)


def box(s):
    global y
    p = Paragraph(s, ParagraphStyle('box', fontName='UI', fontSize=10.25,
                  textColor=HexColor(INK), leading=14.8))
    _, h = p.wrap(WIDTH-26, 650)
    c.setFillColor(HexColor(PAPER))
    c.rect(LEFT, y-h-20, WIDTH, h+20, fill=1, stroke=0)
    c.setFillColor(HexColor(TEAL))
    c.rect(LEFT, y-h-20, 2, h+20, fill=1, stroke=0)
    y -= h+10
    p.drawOn(c, LEFT+13, y)
    y -= 24


def table(rows, widths, size=8.55, height=20, gap=11, first_left=True):
    global y
    require(sum(widths) == WIDTH, 'table width')
    for i, row in enumerate(rows):
        if i == 0:
            c.setFillColor(HexColor(PAPER))
            c.rect(LEFT, y-height, WIDTH, height, fill=1, stroke=0)
        x = LEFT
        face = 'Bold' if i == 0 else 'UI'
        for j, (label, width) in enumerate(zip(row, widths, strict=True)):
            require(pdfmetrics.stringWidth(label, face, size) <= width-7, f'table text too long {label}')
            left = first_left and j == 0
            draw(x+4 if left else x+width-4, y-height/2-.34*size, label, size, face,
                 TEAL if i == 0 else INK, 'left' if left else 'right')
            x += width
        y -= height
        line(y)
    y -= gap


def figure(name, ratio, caption):
    global y
    h = WIDTH*ratio
    # ReportLab otherwise incorporates the absolute checkout path in PDF object names.
    graphic = ImageReader(str(figpath/(name+'.png')))
    c.drawImage(graphic, LEFT, y-h, WIDTH, h, preserveAspectRatio=True, mask='auto')
    y -= h + 5
    para(caption, 8.65, 12.25, 'UI', GRAY, 13)


def fmt(x, k=2, sign=False):
    return (f'{x:+.{k}f}' if sign else f'{x:.{k}f}').replace('-', '−')


def ci(a, k=2):
    return '['+', '.join(fmt(x,k) for x in a['ci'])+']'


def value(which, metric, k=2, result=primary):
    return fmt(result['summaries'][which][metric]['mean'], k)


def link(url, name):
    return f'<link href="{url}" color="{TEAL}"><u>{name}</u></link>'


def report_time(name):
    return (PILOT/'evidence'/name).read_text()


def walltime(name):
    return {k: t for k, t in re.findall(r'^(\w+) (\d+\.\d+) wall seconds', report_time(name), re.M)}


def signed_effect(key):
    return fmt(effects[key]['mean'], sign=True)


page('Question and result', 'Do physiological constraints improve predictions across mouse donors?', 23)
para('A prospective comparison of spiking point neurons on the Allen Cell Types Database',
     11.2, 15, 'UI', GRAY, 16)
heading('Abstract')
para(f'We tested whether one set of population parameters can predict unseen current-clamp responses '
     f'from new mouse donors. A fixed allocation of 28 animals separated training, validation and testing. '
     f'We compared a restricted low-threshold spiking model (LTS) with its original parameters, a '
     f'fitted leaky integrate-and-fire neuron (LIF) and the same LTS model fit over a wider parameter '
     f'range. The three fitted models received equal search budgets. The primary score combined '
     f'baseline-relative voltage error and firing-rate error across {primary["commands"]} one-second '
     f'commands from {n} held-out donors.')
para(f'The constrained model improved on its original parameters by {signed_effect("nominal")} '
     f'mV-equivalent on average (paired donor 95% interval {ci(effects["nominal"])}). Its loss was '
     f'{fmt(-effects["lif"]["mean"])} higher than fitted LIF and {fmt(-effects["wide"]["mean"])} '
     'higher than wide LTS. It failed the prespecified joint superiority criterion.')
box(f'Fitted LIF had the lowest combined error but emitted only {spikes["lif"]} spikes across '
    f'commands containing {spikes["recorded"]} recorded events. Its voltage advantage did not '
    'translate to accurate firing. The result depends on what the score rewards.')
heading('Held-out Long Square responses')
table([['Population model','Loss','Voltage RMSE','Rate MAE','Spikes']] +
      [[names[k],value(k,'loss'),value(k,'rmse')+' mV',value(k,'rateMAE')+' Hz',str(spikes[k])]
       for k in methods], [139,70,119,102,80])
para('Loss is measured in mV-equivalent. Columns of errors are means over donors. Spike totals sum '
     'all commands without donor weights. Data and code are available for inspection and offline replay.',
     8.9, 12.5, 'UI', GRAY, 13)
heading('Scope of the evidence')
para(f'The {secondary["n"]} eligible Noise 1 windows contained no detected spikes. They test voltage '
     'generalization to a new stimulus family, with no basis for estimating spike timing on active trials. '
     'The study concerns predictions conditional on commands from one data source. It does not validate '
     'a neural cell type, the connectivity of the interactive circuit or a clinical prediction.')

page('Motivation and design', 'From one fit to held-out animals')
heading('Why separate donors?')
para('A model fit to a single neuron may interpolate its responses yet miss the threshold of another '
     'cell. Teeter et al. [1] used distinct noise realizations to train and test generalized LIF models. '
     'Gouwens et al. [2] challenged detailed cell models with stimuli withheld from optimization. '
     'Here each method learns one shared population vector and receives only an injected waveform '
     'for a new donor. The task and metrics differ from those studies. Their results are not benchmarks for ours.')
heading('What failed in the previous release')
para(f'We replayed RC1 from its tagged source. The numerical comparison, one-cell gain fit and '
     f'four-donor transfer artifacts matched byte for byte. Multiplying nominal input current by 1.30 '
     f'increased mean external absolute rate error by {fmt(old["differences"]["nominal"][0])} Hz '
     f'(95% interval {ci({"ci":old["differences"]["nominal"][1:]})}). We retained all four donors.')
audit = read('rc1_audit')
table([['RC1 specimen','Lowest spiking step','Error change','Mean if omitted']] +
      [[str(d['specimen']),str(d['lowestObservedSpiking_pA'])+' pA',
        fmt(d['fittedMinusNominal_Hz'],sign=True)+' Hz',fmt(d['meanIfOmitted_Hz'],sign=True)+' Hz']
       for d in audit], [115,140,115,140])
para('Post hoc diagnostic. Specimen 323452196 fired at 270 pA, above the 230 pA scoring window. '
     'Omitting it would reverse the mean. A minimum observed spiking step is not an exact rheobase. '
     'The old recordings informed no parameter optimization in this study.', 9.1, 12.8, 'UI', GRAY)
heading('One cohort, one pass')
para('The Allen catalog [3] contained 103 eligible cells across 54 new donors after exclusion of every '
     'RC1 donor, including its acquisition exclusion. We required mouse, Sst-IRES-Cre and positive '
     'reporter status. We retained the lowest specimen identifier within donor and ranked animals by '
     'a fixed hash of their identifier. We published the selection and stopping rules before acquiring '
     'these recordings. No donor was replaced.')
table([['Split','Donors','Long Square','Noise 1 evaluated','Use'],
       *[[s.title(),str(len(d)),str(sum(v['family']=='Long Square' for row in d for v in row['sweeps'])),
          str(sum(v['family']=='Noise 1' for row in d for v in row['sweeps'])),label]
         for s, label in [('train','Rank proposals'), ('validation','Choose one'), ('test','Score once')]
         for d in [[r for r in development+testing if r['split']==s]]]],
      [82,65,100,132,131])
para('All 28 donors passed. Minimum retained counts were 6, 3 and 12. The secondary minimum was '
     '8. A donor is the unit of analysis. Distinct animals can still share strain, litter, acquisition '
     'site and preparation effects.', 9.1, 12.8, 'UI', GRAY)

page('Measurements and equations', 'Exactly what the model could see')
heading('Current clamp and alignment')
para('We paired the NWB command and voltage by sweep number and checked specimen, line, species, '
     'time origin, length, native rate, finiteness and units. Every selected file was IVSCC 1.0. '
     'The AllenSDK loader [4] treats its arrays as SI values despite potentially misleading conversion '
     'attributes. We converted to pA and mV. Native recordings sampled at 50 or 200 kHz.')
para('For four disjoint Long Square bands we chose the command nearest −70, 70, 150 or 230 pA, '
     'breaking ties by lower sweep number before voltage checks. The bands were [−130, −10], '
     '[10, 109], [110, 189] and [190, 280] pA. One test donor lacked a qualifying highest-band command. '
     'We retained at least one negative and one positive step per donor. Noise 1 used the first '
     'available sweep, first second from the first excursion over 0.1 pA in magnitude after 0.5 s.')
para('We required a clean 100 ms pre-window with absolute holding current ≤0.1 pA, median voltage '
     'between −100 and −35 mV and SD ≤5 mV. The response had to stay between −150 and 100 mV. '
     'Each simulation received 10,000 consecutive 0.1 ms mean currents and began at model rest. '
     'There was no per-test voltage initialization, noise drive, synapse or correction of input gain.')
heading('Low-threshold spiking neuron')
para('We disconnected a single production LTS cell [5] from the circuit. With time in ms and '
     'recovery u in pA, its governing equations are', gap=6)
equation('C dv/dt = k(v − v<sub>r</sub>)(v − v<sub>t</sub>) − u + I(t)<br/>'
         'du/dt = a[b(v − v<sub>r</sub>) − u]')
para('Here C is in pF, k in nS/mV, b in nS and a in ms⁻¹. At v ≥ 40 − 0.1u, reset v to −53 + 0.04u '
     'and u to min(u + d, 670). Numerical coefficients in the cutoff and reset convert pA to mV. '
     'We fixed v<sub>r</sub> = −56 and v<sub>t</sub> = −42 mV, with v(0) = v<sub>r</sub> and u(0) = 0 pA. '
     'RC1 uses Heun integration with two substeps '
     'per bin, twenty when starting above v<sub>t</sub> + 8 mV, and interpolated reset. Reported '
     'event times use the enclosing 0.1 ms right edge.')
heading('Leaky integrate-and-fire comparator')
equation('v(t+h) = v<sub>r</sub> + I/G + [v(t) − v<sub>r</sub> − I/G] exp(−hG/C)')
para('For constant input within a bin, this is the exact solution of C dv/dt = −G(v − v<sub>r</sub>) + I. '
     'On crossing the fitted threshold at the bin edge, the voltage resets and is held for the '
     'chosen number of subsequent bins. Incoming current is ignored during that hold. Model spikes '
     'are discrete events. No action-potential waveform is inserted into LIF voltage.')
heading('What the numerical controls cover')
reference = json.loads((ROOT/'research/results/reference.json').read_text())
timing = json.loads((ROOT/'research/results/timing.json').read_text())
require(timing['engine_bin_cell'] == timing['nest_bin_cell'], 'NEST event mismatch')
para(f'The RC1 regular-spiking check against Brian2 reproduced a maximum subthreshold discrepancy '
     f'of {reference["max_mV"]:.2e} mV with matched Heun steps. The NEST delayed-jump test matched '
     f'all {len(timing["engine_bin_cell"])} LIF events. The NEURON comparison was passive. '
     'Those controls do not validate every '
     'fitted LTS trajectory or establish convergence of the new biological scores.', 9.5, 13.5)

page('Estimation and inference', 'Equal search budgets, different constraints')
heading('The biological restriction is an explicit hypothesis')
para('At DC, u = b(v − v<sub>r</sub>). Linearization at rest gives slope conductance G = 14k + b, '
     'input resistance 1000/G MΩ and a scale C/G ms. The last quantity is not a full two-state time '
     'constant. With f = b/G we set k = (1 − f)G/14. At rest the Jacobian has negative trace '
     '−14k/C − a and positive determinant aG/C throughout both boxes, giving local stability. '
     'The restricted box requires positive recovery coupling and adaptation. '
     'Its 40–500 MΩ range encompasses the nominal cell and a scale of variation seen in mouse '
     'somatostatin cells [6, 7]. The exact bounds are assumptions, not independently measured priors.')
table([['LTS model','C (pF)','G (nS)','f','a (ms⁻¹)','d (pA)'],
       ['Original','100','22','8/22','0.03','20'],
       ['Constrained','40–240','2–25','0.04–0.55','0.01–0.10','5–100'],
       ['Wide','20–400','0.5–65','−0.20–0.80','0.003–0.30','−10–190']],
      [107,75,71,85,92,80])
para('The “wide” model relaxes the biological restrictions within a finite numerical search. LIF '
     'searched C and G across the same wide ranges, threshold 4–32 mV above rest, reset −16 to '
     '+3 mV relative to rest, and a hold of 0–50 steps. All fits used log C and G. We also used log a '
     'for LTS, with linear coordinates otherwise.')
heading('Selection without test responses')
para('Each fit used one anchor, the same 95 Latin-hypercube points and 32 reflected Gaussian '
     'perturbations of its best training point in normalized coordinates (PCG64 seed 2417). We ranked '
     '128 candidates by mean donor loss and scored the best eight on four validation donors. We took '
     'the minimum validation loss, ties to lower index, with no refit. The original LTS arm stayed fixed.')
heading('What counted as a win')
equation('L = RMSE(ΔV<sub>model</sub> − ΔV<sub>data</sub>) + 0.10 mV/Hz × |rate<sub>model</sub> − rate<sub>data</sub>|')
para('Subtract each model’s rest and, for scoring only, the measured pre-window median. Compute '
     'RMSE over 1,000 unmasked millisecond means, with no lag optimization. The model averages '
     'post-step voltages and the recording uses native bins, an offset of at most 0.1 ms. Average L '
     'within animal. A win requires comparator minus constrained loss strictly above 0.5 mV-equivalent.')
para('For each comparator the null is a win probability ≤0.5. Ties count against a win. '
     'The joint claim requires each one-sided exact sign tail ≤0.05 and each mean advantage over '
     '0.5, superiority to zero and shifted-command controls on mean loss, and no failed primary '
     'simulations. This intersection–union test assumes independent, exchangeable donors. '
     'The mean thresholds are descriptive safeguards. A failed test does not establish equivalence.', 9.7, 13.6)

page('Primary endpoint', 'The constrained fit failed the joint test')
figure('paired-effects',4.55/7.55,
       'Figure 1. Each row is a mouse in allocation order. Marks right of zero favor the restricted fit. '
       'The dotted line is the 0.5 margin. Open markers and thick lines give the mean and paired 95% '
       f'donor bootstrap interval. All {primary["commands"]} selected steps from all {n} donors are included.')
table([['Comparator','Mean [95% CI]','Median','Paired dz','Wins','Exact p']] +
      [[names[k],signed_effect(k)+' '+ci(effects[k]),fmt(effects[k]['median'],sign=True),
        fmt(effects[k]['dz'],sign=True),f"{effects[k]['wins']}/{n}",
        f"{effects[k]['tail']:.7f}" if effects[k]['tail'] < .001 else fmt(effects[k]['tail'],3)]
       for k in ['nominal','lif','wide']], [92,151,63,69,57,78], size=8.25, height=19)
para('Positive d<sub>z</sub> is an advantage for constrained LTS. It divides the paired mean by the sample SD '
     'of the differences. Large magnitudes can reflect small between-donor dispersion. The sign '
     'probability is the upper tail of a Binomial(n, 0.5) at the observed number of wins. Tests in '
     'the reverse direction were not preregistered.', 9.25, 13.2)
power = json.loads((PILOT/'power.json').read_text())[-1]
para(f'The design required at least {power["required"]} wins per comparator. For a true win '
     f'probability of 0.70 or 0.80, single-gate power was {power["if70"]*100:.1f}% or '
     f'{power["if80"]*100:.1f}%. Intervals use 10,000 paired donor resamples with replacement '
     '(PCG64 seed 7331) and linear 2.5th and 97.5th percentiles. They condition on this fit and '
     'this split. They do not account for dependence between animals or systematic sampling bias.',
     9.25, 13.2)

page('Mechanism of the result', 'The ranking changes with the endpoint')
figure('components',2.95/7.55,
       'Figure 2. Dots show individual donor averages. Lower voltage and rate errors are better. '
       'Higher timing F1 is better. Hollow markers and bars give means and 95% donor intervals. '
       'Panel C excludes commands without recorded spikes and the donor without any active command.')
table([['Model','RMSE [95% CI]','Rate MAE [95% CI]','All F1','Active F1','Silent']] +
      [[names[k],value(k,'rmse')+' '+ci(means[k]['rmse']),value(k,'rateMAE')+' '+ci(means[k]['rateMAE']),
        value(k,'f1',3),value(k,'f1Active',3),fmt(100*means[k]['silentBoth']['mean'],1)+'%']
       for k in ['nominal','constrained','lif','wide']],
      [100,109,115,55,68,63], size=8.25, height=18)
para('Voltage RMSE is in mV, rate MAE in Hz. We detected upward −20 mV crossings with ≥2 ms '
     'separation in [0, 1000) ms. Model events used grid edges in (0, 1000] ms. Chronological '
     'one-to-one matching within ±5 ms gives F1 = 2 matches / total events. The all-command score '
     'assigns 1 to two silent trains. Activity-conditioned F1 uses the recording to define eligibility.',
     9.2, 13, 'UI', GRAY, 10)
active_count = sum(d['arms']['constrained']['activeCommands'] for d in primary['donors'])
para('Silent is the donor-weighted fraction of commands where neither train had a spike. '
     f'{active_count} commands from {means["constrained"]["f1Active"]["n"]} donors had recorded spikes. '
     'See results/report.json for signed biases and all control statistics.', 9.2,13,'UI',GRAY,10)
heading('A voltage objective can reward a smooth response')
lif_rate = effects['lif']['components']['rateMAE']
para(f'LIF had {fmt(-effects["lif"]["components"]["rmse"]["mean"])} mV lower voltage RMSE than '
     f'constrained LTS. The difference in rate MAE was uncertain at {fmt(lif_rate["mean"],sign=True)} Hz '
     f'(95% CI {ci(lif_rate)}). LIF rate bias was {value("lif","bias")} Hz. The score gave a 10 Hz '
     'miss the weight of a sustained 1 mV voltage error. A misplaced narrow spike can incur error '
     'at two times. LIF resets without a spike waveform. This helps explain why low loss and '
     'few emitted spikes can coexist, but the design cannot isolate a causal mechanism.',9.75,13.8)
para(f'The constrained mean loss was {fmt(effects["zero"]["mean"])} below the no-change prediction '
     f'and {fmt(effects["shifted"]["mean"])} below predictions rotated by one command within each '
     'donor. These controls show sensitivity to the command. The fitted model still missed many '
     'spikes. No objective weights were changed after seeing these results.',9.75,13.8)

page('Secondary endpoint', 'No recorded spikes in the noise windows')
figure('traces',4.85/7.55,
       'Figure 3. First test donor in the frozen order, highest eligible step and first Noise 1 window. '
       'Recorded ΔV appears in both rows. Ticks mark recorded, constrained LTS and LIF events. '
       'Current is a 1 ms display mean. The solver received 0.1 ms bins. Voltage scales differ by column.')
table([['Model','Noise loss [95% CI]','RMSE (mV)','Rate MAE (Hz)','Spikes']] +
      [[names[k],value(k,'loss',result=secondary)+' '+ci(secondary['summaries'][k]['loss']),
        value(k,'rmse',result=secondary),value(k,'rateMAE',result=secondary),
        str(info['secondary']['spikes'][k])] for k in methods],
      [112,148,90,99,61],size=8.2,height=18)
para(f'Three test files had no Noise 1 sweep. All {secondary["n"]} available first-second windows '
     f'were retained. None had a recorded crossing. Constrained LTS generated '
     f'{info["secondary"]["spikes"]["constrained"]} false-positive events. A silent LIF and wide LTS '
     'therefore receive F1 of 1 by convention. Active-trial timing is undefined. We did not move '
     'the window or select a more active repeat.', 9.6, 13.6)
rev = secondary['effects']['reverse']
para(f'Reversing the constrained input in time increased loss by {fmt(rev["mean"],3)} '
     f'mV-equivalent on average ({ci(rev,3)}). This is a descriptive alignment control. These '
     'windows cannot support a general claim about predicting spikes under fluctuating currents.',
     9.6, 13.6)

page('Parameter checks and cost', 'What the optimizer selected')
chosen = info['models']
table([['Model','C (pF)','G (nS)','R (MΩ)','C/G (ms)','f','a (ms⁻¹)','d (pA)']]+
      [[names[k],fmt(m['C'],1),fmt(m['G']),fmt(1000/m['G'],1),fmt(m['C']/m['G'],1),
        *([fmt(m['f'],3),fmt(m['a'],4),fmt(m['d'],1)] if k != 'lif' else ['–']*3)]
       for k,m in [(a,chosen[a]) for a in methods]], [99,50,54,56,68,51,70,62], size=8.05)
m = chosen['lif']
para(f'Fitted LIF threshold and reset were {fmt(m["theta"],sign=True)} and '
     f'{fmt(m["reset"],sign=True)} mV relative to rest, with a {fmt(m["hold"]/10,1)} ms hold. '
     'The threshold was near its upper search bound. The wide LTS fit fell outside the restricted '
     'box in C, f, a and d. These effective parameters absorb unmodeled variation. They do not '
     'identify ion channels, morphology, or the physiological properties of a particular animal.')
heading('A finite-budget comparison')
fit_time, predict_time = walltime('fit.txt'), walltime('evaluation.txt')
rows = []
for key in methods:
    if key in fit:
        r = fit[key]
        choice = r['proposals'][r['selected']]
        rows.append([names[key],str(r['selected']),fmt(choice['train']['loss']),
                     fmt(choice['validation']['loss']),fit_time[key],predict_time[key]])
    else:
        rows.append([names[key],'fixed','–','–','–',predict_time[key]])
table([['Model','Index','Train loss','Validation','Fit (s)','Test (s)']]+rows,
      [119,60,84,93,77,77], size=8.5)
para('Each fitted model attempted 3,960 one-second traces including 120 validation predictions. '
     'Fit times include the Node bridge and scoring. Test times cover 76 predictions per arm '
     'including transport, before statistics or controls. Measured once on Linux x86-64, AMD EPYC '
     '9V74 host, four CPU equivalents and 16 GiB limit. Download latency is excluded. These timings '
     'describe this run, without estimating a speed advantage.', 9.4, 13.3, 'UI', GRAY)
heading('Failure accounting')
failures = [p for p in fit['lif']['proposals'] if p['train']['failures']]
endpoints = [-56-90/r['params']['G']*(1-math.exp(-1000*r['params']['G']/r['params']['C'])) for r in failures]
para('The protocol assigned 1,000 loss units to any nonfinite prediction, |v| above 200 mV, '
     '|u| above 2,000 pA or over 500 model events. LIF candidates '+', '.join(str(x['id']) for x in failures)+
     ' exceeded the voltage guard on specimen 328535908, sweep 21. Using the nominal −90 pA command, '
     f'their analytic one-second endpoints range from {fmt(min(endpoints),1)} to {fmt(max(endpoints),1)} '
     'mV. Very low leak explains these failures. No failed proposal was selected. The four final '
     'models completed every held-out command.')
heading('What is still unidentified')
para('The two LTS arms have different search volumes. A finite optimizer therefore tests a constraint '
     'and a sampling strategy together. The experiment cannot tell whether an exhaustive search would '
     'preserve the ranking. A future protocol could independently test a rate-focused endpoint '
     'and a matched-density search. This pilot ends at the frozen comparison.')

page('Interpretation and verification', 'How to inspect and reproduce the result')
heading('Scientific contribution and limits')
para('The constrained fit had lower loss than the default and higher loss than both fitted alternatives '
     'in this sample. The default lies inside the restricted box. Nominal parameters yield the '
     'smallest descriptive rate MAE. Sparse firing can make a smooth predictor competitive with an '
     'active cell under waveform loss. The held-out advantage of the simpler model is specific to this '
     'objective. It does not prove that LIF is a better biological model.')
para('The sampling frame contains one reporter line and one catalog. The chosen stimuli can encode '
     'information about a cell’s excitability. Repeats, cell diversity, shared environments and training '
     'variability remain unresolved. Timing coincidence also increases with firing rate. A single '
     'fit on eight donors and selection on four cannot establish transport to another laboratory.')
heading('Evidence chain')
base = 'https://github.com/rvsin8/neurograph'
proto = link(base+'/blob/'+info['registration']+'/research/pilot/PROTOCOL.md', 'allocation and decision rule')
seal = link(base+'/blob/'+info['revision']+'/research/pilot/results/lock.json', 'fit and source lock')
archive = link(base+'/tree/d52bbd6c8e484759bcc252dcd8b784422a77d04d/research/pilot/results', 'held-out archive')
para(f'The public review history records the {proto} ({info["registration"][:7]}), the {seal} '
     f'({info["revision"][:7]}) and the {archive} (d52bbd6). No test file was acquired before the lock. '
     'This Git record is not a third-party study registry. Model → Inspect held-out traces displays '
     'the same binned recordings, predictions and event times independently of the live circuit.')
para('From the repository root, install research/full.txt in a CPython 3.12.14 environment and use '
     'Node 24.22.3. The offline check replays the predictions, rescoring every trial with an additional '
     'implementation using dynamic-programming coincidence counts and enumerated sign vectors. '
     'Raw mode checks Allen files, repeats the frozen fit and independently verifies sweep selection '
     'and signal hashes. Set PILOT_CACHE to an external directory for raw mode.', 9.6,13.7)
box('bash research/pilot/reproduce.sh check<br/>bash research/pilot/reproduce.sh raw<br/>'
    'bash research/pilot/reproduce.sh render')
heading('Sources')
refs = [
 ('[1] Teeter et al. Generalized leaky integrate-and-fire models classify multiple neuron types. Nat Commun 9, 709 (2018).', 'https://doi.org/10.1038/s41467-017-02717-4'),
 ('[2] Gouwens et al. Systematic generation of biophysically detailed models for diverse cortical neuron types. Nat Commun 9, 710 (2018).','https://doi.org/10.1038/s41467-017-02718-3'),
 ('[3] Allen Institute for Brain Science. Allen Cell Types Database. Mouse electrophysiology, accessed 28 Dec 2026.','https://celltypes.brain-map.org/'),
 ('[4] AllenSDK 2.16.2. NwbDataSet.get_sweep, IVSCC data conversion and units.','https://github.com/AllenInstitute/AllenSDK/blob/v2.16.2/allensdk/core/nwb_data_set.py#L90-L109'),
 ('[5] Izhikevich. Dynamical Systems in Neuroscience. MIT Press. Model family, with exact implementation defined by the archived RC1 code.','https://mitpress.mit.edu/9780262514200/dynamical-systems-in-neuroscience/'),
 ('[6] McGarry et al. Quantitative classification of somatostatin-positive neocortical interneurons identifies three interneuron subtypes. Front Neural Circuits 4, 12 (2010).','https://doi.org/10.3389/fncir.2010.00012'),
 ('[7] Scala et al. Layer 4 of mouse neocortex differs in cell types and circuit organization between sensory areas. Nat Commun 10, 4174 (2019).','https://doi.org/10.1038/s41467-019-12058-z'),
]
for label, url in refs:
    para(f'{label} {link(url,"Source")}', 8.55, 11.45, 'UI', GRAY, 4)
finish()
c.save()
print(output.name)
