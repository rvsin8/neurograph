"""Generate print figures exclusively from the frozen archive. Run from repo root."""
import gzip
import json
import os

os.environ['SOURCE_DATE_EPOCH'] = '0'
import matplotlib as mpl
mpl.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np

from cohort import PILOT, ROOT

OUT = PILOT/'figures'
OUT.mkdir(exist_ok=True)
REPORT = json.loads((PILOT/'results/report.json').read_text())
INDEX = json.loads((PILOT/'results/trace-index.json').read_text())
STEP = REPORT['primary']
INK, MUTED, GRID = '#172f3b', '#496471', '#dce5e7'
COLORS = dict(nominal='#546875', constrained='#007766', lif='#b34c18', wide='#5a54a0')
LABELS = dict(nominal='Original LTS', constrained='Constrained LTS', lif='Fitted LIF', wide='Wide LTS')
ARMS = list(COLORS)
SYMBOL = dict(nominal='s', lif='^', wide='D', constrained='o')
mpl.rcParams.update({
    'font.family': 'DejaVu Sans', 'font.size': 8.3, 'axes.titlesize': 10.2, 'axes.titleweight': 'bold',
    'axes.titlepad': 8, 'text.color': INK, 'axes.labelcolor': INK, 'axes.edgecolor': MUTED,
    'axes.spines.right': False, 'axes.spines.top': False, 'axes.linewidth': .65,
    'xtick.color': MUTED, 'ytick.color': MUTED, 'xtick.major.size': 2.5, 'ytick.major.size': 2.5,
    'legend.frameon': False, 'svg.fonttype': 'none', 'svg.hashsalt': 'ng-allen-1', 'pdf.fonttype': 42})


def save(fig, name, description):
    for fmt in ('pdf', 'svg', 'png'):
        path = OUT/(name+'.'+fmt)
        options = {'Title': description, 'Creator': 'NeuroGraph NG-Allen-1'}
        if fmt != 'pdf':
            options['Description'] = description
        fig.savefig(path, dpi=360, metadata=options)
        if fmt == 'svg':
            path.write_text('\n'.join(s.rstrip() for s in path.read_text().splitlines())+'\n')
    plt.close(fig)
    print(name, description)


def paired():
    donors = {r['donor']: r['arms'] for r in STEP['donors']}
    y = np.arange(len(INDEX))
    fig, axes = plt.subplots(1, 3, figsize=(7.55, 4.55), sharey=True)
    fig.subplots_adjust(left=.161, right=.977, bottom=.167, top=.863, wspace=.12)
    for j, (ax, key) in enumerate(zip(axes, ['nominal', 'lif', 'wide'], strict=True)):
        d = [donors[row['donor']] for row in INDEX]
        val = [x[key]['loss'] - x['constrained']['loss'] for x in d]
        color = COLORS[key]
        ax.set_title(chr(65+j)+'   '+LABELS[key], loc='left', color=color, fontsize=10, pad=9)
        ax.set_axisbelow(True)
        ax.set_xlim(-6.5, 6.5)
        ax.set_xticks([-6, -3, 0, 3, 6])
        ax.set_ylim(len(y)+1.2, -.6)
        ax.spines['left'].set_visible(False)
        ax.tick_params(axis='y', length=0, labelsize=7.8)
        ax.grid(axis='y', color=GRID, lw=.55)
        ax.axvline(0, color=MUTED, lw=.9)
        ax.axvline(.5, color='#008972', ls=(0, (2, 2)), lw=1)
        ax.hlines(y, np.minimum(val, 0), np.maximum(val, 0), color=color, lw=1, alpha=.66)
        ax.scatter(val, y, color=color, marker=SYMBOL[key], s=19, zorder=4)
        s = STEP['effects'][key]
        last = len(y)+.25
        ax.axhspan(last-.61, last+.61, color='#f0f4f4', zorder=0)
        ax.plot(s['ci'], [last, last], color=INK, lw=2.6, solid_capstyle='round')
        ax.plot(s['mean'], last, 'o', ms=6, mfc='white', mec=INK, mew=1.5)
        ax.set_yticks([*y, last], [str(t['donor']) for t in INDEX]+['Mean'])
        ax.text(.5, 1.095, f"{s['wins']}/{len(y)} wins for constrained", transform=ax.transAxes,
                ha='center', fontsize=8, color=MUTED)
    fig.text(.035,.892,'Donor', weight='bold', fontsize=9)
    fig.text(.564,.068,'Comparator loss − constrained loss (mV-equivalent)', ha='center', fontsize=9)
    fig.text(.564,.021,'← Comparator lower                         Constrained lower →',
             ha='center', color=MUTED, fontsize=8.2)
    save(fig, 'paired-effects', 'Individual donor effects, fixed 0.5 margin and paired mean with 95% donor intervals.')


def components():
    fig, axes = plt.subplots(1, 3, figsize=(7.55, 2.95))
    fig.subplots_adjust(left=.179, right=.978, top=.794, bottom=.212, wspace=.20)
    limits = [('rmse', 'Voltage RMSE', 'mV', 0, None), ('rateMAE', 'Rate MAE', 'Hz', 0, None),
              ('f1Active', 'F1 on active trials', 'F1 score', 0, 1)]
    for j, (ax, (key, title, unit, low, high)) in enumerate(zip(axes, limits, strict=True)):
        ax.set_title(chr(65+j)+'   '+title, fontsize=9.1, loc='left', pad=13)
        ax.tick_params(axis='y', length=0, labelsize=8.3, pad=6)
        ax.spines['left'].set_visible(False)
        ax.set_axisbelow(True)
        ax.grid(axis='x', color=GRID, lw=.6)
        ax.set_ylim(len(ARMS)-.58, -.54)
        ax.set_yticks(range(len(ARMS)), [LABELS[k] if j == 0 else '' for k in ARMS])
        for i, arm in enumerate(ARMS):
            vals = [r['arms'][arm][key] for r in STEP['donors'] if r['arms'][arm][key] is not None]
            col = COLORS[arm]
            # Fixed donor-order offsets separate coincident points. Vertical order has no scale.
            ax.scatter(vals, i+np.linspace(-.29, .08, len(vals)), s=9, alpha=.55, color=col,
                       edgecolors='none', clip_on=False)
            s = STEP['summaries'][arm][key]
            ax.plot(s['ci'], [i+.22]*2, color=col, lw=2.3, solid_capstyle='round', clip_on=False)
            ax.plot(s['mean'], i+.22, marker=SYMBOL[arm], ms=5, mfc='white', mec=col, mew=1.4, clip_on=False)
        ax.set_xlim(left=low, right=high)
        if key == 'f1Active':
            ax.set_xticks([0, .25, .5, .75, 1], ['0', '.25', '.5', '.75', '1'])
        ax.set_xlabel(unit+'   ·   '+str(STEP['summaries']['constrained'][key]['n'])+' donors', fontsize=8.2)
    save(fig, 'components', 'Voltage, rate and spike timing conditional on recorded activity, with donor intervals.')


def traces():
    # Same outcome-independent default as the interactive inspector.
    row = INDEX[0]
    batch = json.loads(gzip.decompress((ROOT/'public/pilot'/f"{row['donor']}.json.gz").read_bytes()))
    pulse = max((t for t in batch if t['family']=='Long Square'), key=lambda t:t['amplitude'])
    noise, = [t for t in batch if t['family']=='Noise 1']
    t = np.arange(1000)+.5
    fig, axes = plt.subplots(4, 2, figsize=(7.55,4.85), sharex=True,
                             gridspec_kw={'height_ratios':[1,.48,1,.54]})
    fig.subplots_adjust(left=.117, right=.977, bottom=.113, top=.833, wspace=.245, hspace=.32)
    for col, trial in enumerate([pulse,noise]):
        top, raster, middle, drive = axes[:,col]
        heading = f"A   {trial['amplitude']} pA step" if col == 0 else 'B   Noise 1'
        top.set_title(heading+f"   ·   sweep {trial['sweep']}", loc='left', fontsize=9.5, pad=9)
        actual = trial['recorded']
        vlist = actual['voltage']+trial['predictions']['constrained']['voltage']+trial['predictions']['lif']['voltage']
        bounds = (min(-1, min(vlist)-1), max(vlist)*1.08)
        for ax, key in [(top,'constrained'), (middle,'lif')]:
            ax.grid(axis='y', color=GRID, lw=.5)
            ax.set_axisbelow(True)
            ax.plot(t, actual['voltage'], color=INK, lw=.78)
            ax.plot(t, trial['predictions'][key]['voltage'], color=COLORS[key], ls=(0,(4,1.4)), lw=1.12)
            ax.set_ylim(*bounds)
            ax.tick_params(labelsize=7)
            if col == 0:
                ax.set_ylabel('ΔV (mV)')
        for j, (s, color) in enumerate([(actual, INK), (trial['predictions']['constrained'], COLORS['constrained']),
                                        (trial['predictions']['lif'], COLORS['lif'])]):
            raster.axhline(j, color=GRID, lw=.5)
            raster.vlines(s['events'], j-.34, j+.34, color=color, lw=.8)
        raster.set_yticks([0,1,2], ['Data','LTS','LIF'] if col == 0 else ['','',''], fontsize=7)
        raster.set_ylim(2.5,-.5)
        raster.tick_params(length=0)
        raster.spines[['bottom','left']].set_visible(False)
        if col == 1:
            raster.text(500, 1, 'No detected or predicted spikes', ha='center', va='center',
                        color=MUTED, fontsize=7.5, backgroundcolor='white')
        drive.plot(t, trial['current'], lw=.88, color=MUTED)
        drive.set(xlim=(0, 1000), xticks=[0,250,500,750,1000], xlabel='Time from onset (ms)')
        drive.set_ylim(0,max(trial['current'])*1.18)
        if not col:
            drive.set_ylabel('I (pA)')
        drive.tick_params(labelsize=7.5)
    fig.legend([Line2D([0],[0],color=INK,lw=1.1),
                *[Line2D([0],[0],color=COLORS[k],ls='--',lw=1.4) for k in ['constrained','lif']]],
               ['Measured', 'Constrained LTS', 'Fitted LIF'], loc='upper center', ncol=3,
               bbox_to_anchor=(.545,.993), fontsize=8.8)
    save(fig, 'traces', f"First allocated donor {row['donor']}, highest eligible pulse and first noise window.")


if __name__ == '__main__':
    paired()
    components()
    traces()
