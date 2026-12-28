"""Recount NG-Allen-1 events from the frozen manifest. Standard library only.

python3 research/audits/ng-allen/events/audit.py          rewrite outputs
python3 research/audits/ng-allen/events/audit.py --check  compare, write nothing
"""
import gzip
import json
import math
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(HERE.parent/'manifest'))
import validate  # noqa: E402  frozen, unmodified

COMMIT = 'c279ab89af6a721318e23176c16ac40149dc5a9f'
MANIFEST = 'ca8f31e78f0c47c0106dc453f2c2f251528f55b4a23a79311999ef574859405b'
SHARED = (322489543, 324466628, 21)
HEADLINE = dict(recorded=919, lif=54)
REST = -56.      # mV, DYNAMICS.LTS.vr, src/sim/cells.ts:40
CROSSING = -20.  # mV, recorded-event rule, research/pilot/inputs.py:94-101
TOLERANCE = 5.   # ms, prespecified, research/pilot/PROTOCOL.md:168-170
require = validate.require


def inputs():
    """Refuse to read any trace until the frozen manifest reproduces."""
    data = validate.build(ROOT)
    require(validate.sha(data) == MANIFEST, 'manifest hash')
    require((HERE.parent/'manifest/manifest.json').read_bytes() == data, 'manifest bytes')
    manifest = json.loads(data)
    lock = json.loads((ROOT/'research/pilot/results/lock.json').read_text())
    archive = {d['donor']: json.loads(gzip.decompress((ROOT/d['archive']).read_bytes()))
               for d in manifest['donors']}
    return manifest, lock['selected']['lif'], archive


def simulate_lif(drive, p):
    """Second implementation of the locked reset model, voltage relative to rest.

    Follows src/sim/lif.ts and research/pilot/cell.ts:62-86. Returns native
    spike-flag times at right step edges, 1 ms bins, and pre-reset peaks.
    """
    decay = -math.expm1(-.1*p['G']/p['C'])
    v, hold, total = 0., 0, 0.
    times, bins, peaks = [], [], []
    for i, current in enumerate(drive):
        if hold:
            hold -= 1
            v = p['reset']
        else:
            v += decay*(current/p['G']-v)
            if v >= p['theta']:
                times.append((i+1)/10)
                peaks.append(v)
                v, hold = p['reset'], p['hold']
        total += v
        if i % 10 == 9:
            bins.append(total/10)
            total = 0.
    return times, bins, peaks


def crossings(volts, level=CROSSING):
    """Upward crossings visible in a sampled absolute-voltage trace."""
    return sum(a < level <= b for a, b in zip(volts, volts[1:]))


def matched(left, right):
    """Maximum one-to-one pairs within TOLERANCE. Greedy is optimal on a line."""
    i = j = n = 0
    while i < len(left) and j < len(right):
        gap = right[j]-left[i]
        if abs(gap) <= TOLERANCE+1e-10:
            n, i, j = n+1, i+1, j+1
        elif gap < 0:
            j += 1
        else:
            i += 1
    return n


def coverage(times):
    """Fraction of the window lying within TOLERANCE of some event."""
    total, end = 0., 0.
    for t in times:
        left, right = max(t-TOLERANCE, end), min(t+TOLERANCE, 1000.)
        total += max(right-left, 0)
        end = max(end, right)
    return total/1000


def interior(times):
    return sum(0 < t < 1000 for t in times)


def count(entry, trace, lif):
    observed, predicted = trace['recorded']['events'], trace['predictions']['lif']
    for t in observed:
        native = t*entry['rate_Hz']/1000
        require(abs(native-round(native)) < 1e-6, 'recorded time is not a native sample')
    times, bins, peaks = simulate_lif(trace['drive'], lif)
    require(times == predicted['events'], ('LIF flags differ from archive', entry))
    error = max(abs(a-b) for a, b in zip(bins, predicted['voltage'], strict=True))
    require(error < 1e-9, ('LIF voltage differs from archive', error))
    reachable = max(trace['drive']) > lif['G']*lif['theta']
    require(reachable or not times, 'LIF fired below its steady-state threshold current')
    row = {k: entry[k] for k in ('donor', 'specimen', 'sweep', 'family', 'amplitude', 'primary')}
    return dict(**row, recorded=len(observed),
                models={m: len(trace['predictions'][m]['events']) for m in validate.MODELS},
                lifResimulated=len(times), difference=len(observed)-len(times),
                interior=dict(recorded=interior(observed), lif=interior(times)),
                matched5ms=matched(observed, times),
                maxPairs=min(len(observed), len(times)),
                uniformCoincidence=round(len(times)*coverage(observed), 6),
                lifCanFire=reachable,
                lifBinCrossings=crossings([REST+x for x in predicted['voltage']]),
                lifBinMax_mV=round(REST+max(predicted['voltage']), 6),
                lifPreResetMax_mV=round(REST+max(peaks), 6) if peaks else None)


def summarize(rows):
    donors = {}
    for r in rows:
        donors.setdefault(r['donor'], []).append(r)
    total = sum(r['difference'] for r in rows)
    table = []
    for donor, batch in sorted(donors.items()):
        n, d = len(batch), sum(r['difference'] for r in batch)
        table.append(dict(donor=donor, commands=n, recorded=sum(r['recorded'] for r in batch),
                          lif=sum(r['models']['lif'] for r in batch), difference=d,
                          share=round(d/total, 6) if total else None,
                          meanAbsoluteCountError=sum(abs(r['difference']) for r in batch)/n,
                          interiorMeanAbsoluteCountError=sum(
                              abs(r['interior']['recorded']-r['interior']['lif']) for r in batch)/n))
    ranked = sorted((t['difference'] for t in table), reverse=True)
    running, half = 0, None
    for i, d in enumerate(ranked, 1):
        running += d
        if half is None and total > 0 and 2*running >= total:
            half = i
    both = [(r['recorded'] > 0, r['models']['lif'] > 0) for r in rows]

    def weighted(key):
        return sum(t[key] for t in table)/len(table)
    return dict(
        donors=len(donors), commands=len(rows), recorded=sum(r['recorded'] for r in rows),
        models={m: sum(r['models'][m] for r in rows) for m in validate.MODELS},
        lifResimulated=sum(r['lifResimulated'] for r in rows),
        countDeficit=total,
        commandShortfall=sum(max(r['difference'], 0) for r in rows),
        commandSurplus=sum(max(-r['difference'], 0) for r in rows),
        activity=dict(bothActive=both.count((True, True)), recordedOnly=both.count((True, False)),
                      lifOnly=both.count((False, True)), bothSilent=both.count((False, False))),
        endpointRemovals=dict(
            recorded=sum(r['recorded']-r['interior']['recorded'] for r in rows),
            lif=sum(r['models']['lif']-r['interior']['lif'] for r in rows)),
        matched5ms=sum(r['matched5ms'] for r in rows),
        maxPairsAnyTolerance=sum(r['maxPairs'] for r in rows),
        uniformCoincidence=round(sum(r['uniformCoincidence'] for r in rows), 3),
        lifCannotFire=dict(commands=sum(not r['lifCanFire'] for r in rows),
                           recorded=sum(r['recorded'] for r in rows if not r['lifCanFire'])),
        lifBinCrossings=sum(r['lifBinCrossings'] for r in rows),
        donorMean=dict(meanAbsoluteCountError=weighted('meanAbsoluteCountError'),
                       interiorMeanAbsoluteCountError=weighted('interiorMeanAbsoluteCountError')),
        concentration=dict(donorsWithDeficit=sum(d > 0 for d in ranked),
                           donorsForHalf=half, largestShare=round(ranked[0]/total, 6) if total else None,
                           topFourShare=round(sum(ranked[:4])/total, 6) if total else None),
        perDonor=table)


def chain(entry, trace, test, lif):
    """Follow one command from archived representation to included event."""
    key = {k: entry[k] for k in ('donor', 'specimen', 'sweep', 'amplitude')}
    onset, rate = entry['onsetIndex'], entry['rate_Hz']
    recorded = [dict(ms=t, nativeOffset=round(t*rate/1000), nativeIndex=onset+round(t*rate/1000),
                     absolute_s=round(entry['origin_s']+(onset+round(t*rate/1000))/rate, 6))
                for t in trace['recorded']['events']]
    times, _, peaks = simulate_lif(trace['drive'], lif)
    bins = [test['baseline_mV']+x for x in trace['recorded']['voltage']]
    return dict(**key, rate_Hz=rate, onsetIndex=onset, onset_s=entry['origin_s']+onset/rate,
                recorded=recorded, recordedBinMax_mV=round(max(bins), 6),
                recordedBinCrossings=crossings(bins),
                lif=[dict(step=round(t*10)-1, ms=t, preReset_mV=round(REST+v, 6))
                     for t, v in zip(times, peaks, strict=True)],
                lifBinMax_mV=round(REST+max(trace['predictions']['lif']['voltage']), 6),
                lifBinCrossings=crossings([REST+x for x in trace['predictions']['lif']['voltage']]))


def figure(example, trace, baseline, lif):
    """Static SVG. The archived traces are 1 ms means, so spike peaks are attenuated."""
    left, width, ink, muted, grid = 64, 640, '#191919', '#666666', '#efefef'
    panels = [('Recorded', '#257de0', [baseline+x for x in trace['recorded']['voltage']],
               trace['recorded']['events'], 74),
              ('Fitted LIF', '#f47230', [REST+x for x in trace['predictions']['lif']['voltage']],
               trace['predictions']['lif']['events'], 270)]
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 460" width="860" height="460" '
           'font-family="system-ui, sans-serif" font-size="12" role="img" aria-labelledby="t">',
           f'<title id="t">Fitted LIF spike flags leave no crossing in sampled voltage, donor '
           f'{example["donor"]} sweep {example["sweep"]}</title>',
           '<rect width="860" height="460" fill="#ffffff"/>',
           f'<text x="{left}" y="24" font-size="15" font-weight="600" fill="{ink}">'
           'The LIF spikes without a voltage peak</text>',
           f'<text x="{left}" y="42" fill="{muted}">Donor {example["donor"]}, sweep {example["sweep"]}, '
           f'{example["amplitude"]} pA. Lines are archived 1 ms means. Ticks are archived events.</text>']
    for name, color, volts, events, top in panels:
        def y(v):
            return top+14+(20-v)*1.35
        for v in (-80, -40, 0):
            out.append(f'<path d="M{left} {y(v):.1f}H{left+width}" stroke="{grid}"/>'
                       f'<text x="{left-8}" y="{y(v)+4:.1f}" text-anchor="end" fill="{muted}">{v}</text>')
        out.append(f'<path d="M{left} {y(CROSSING):.1f}H{left+width}" stroke="{muted}" stroke-width="1.5" stroke-dasharray="6 4"/>'
                   f'<text x="{left+width+8}" y="{y(CROSSING)+4:.1f}" fill="{muted}">−20 mV event rule</text>')
        path = ' '.join(f'{left+(i+.5)*width/1000:.2f},{y(v):.2f}' for i, v in enumerate(volts))
        out.append(f'<polyline points="{path}" fill="none" stroke="{color}" stroke-width="2" '
                   'stroke-linejoin="round"/>')
        out.extend(f'<path d="M{left+t*width/1000:.2f} {top-2}v10" stroke="{color}" stroke-width="2"/>'
                   for t in events)
        out.append(f'<text x="{left+width+8}" y="{top+8}" font-weight="600" fill="{ink}">'
                   f'{name}: {len(events)} events</text>')
    out.append(f'<text x="{left+width+8}" y="{270+14+(20-REST-lif["theta"])*1.35+18:.1f}" fill="{muted}">'
               f'resets at {REST+lif["theta"]:.2f} mV'.replace('at -', 'at −')+'</text>')
    for ms in (0, 250, 500, 750, 1000):
        out.append(f'<text x="{left+ms*width/1000:.1f}" y="440" text-anchor="middle" fill="{muted}">{ms}</text>')
    out.append(f'<text x="{left+width+24}" y="440" fill="{muted}">ms from onset</text>'
               f'<text x="{left-8}" y="{panels[0][4]+8}" text-anchor="end" fill="{muted}">mV</text></svg>')
    return '\n'.join(out)+'\n'


def build():
    manifest, lif, archive = inputs()
    entries = [c for c in manifest['commands'] if c['events']]
    require(len(entries) == 76, 'frozen event population')
    traces = [archive[c['donor']][c['row']] for c in entries]
    rows = [count(c, t, lif) for c, t in zip(entries, traces, strict=True)]
    tests = {(d['donor'], s['sweep']): s for d in json.loads(
        (ROOT/'research/pilot/results/test.json').read_text()) for s in d['sweeps']}

    def follow(i):
        c = entries[i]
        return chain(c, traces[i], tests[c['donor'], c['sweep']], lif)
    shared = [(c['donor'], c['specimen'], c['sweep']) for c in entries].index(SHARED)
    active = next(i for i, r in enumerate(rows) if r['recorded'] and r['models']['lif'])
    example = follow(active)
    trains = {tuple(t['predictions']['lif']['events']) for t in traces} - {()}
    primary = summarize([r for r in rows if r['primary']])
    ledger = dict(
        manifest=dict(commit=COMMIT, sha256=MANIFEST),
        definitions=dict(
            recorded='archived native upward -20 mV crossings, >=2 ms apart, [0,1000) ms',
            lif='native threshold-reset flags at right 0.1 ms edges, (0,1000] ms',
            difference='recorded minus LIF count, not a number of missed matched events',
            matched5ms='maximum one-to-one pairs within the prespecified 5 ms',
            maxPairs='per-command min(recorded, LIF), an upper bound at any tolerance',
            uniformCoincidence='LIF events expected within 5 ms of a recorded event if placed uniformly'),
        verified=dict(recordedAggregation=True, recordedReextraction=False,
                      lifAggregation=True, lifRegeneratedFromDrive=True, otherModelsRegenerated=False),
        headline=dict(**HEADLINE, population='primary',
                      reproduced=primary['recorded'] == HEADLINE['recorded'] and
                      primary['lifResimulated'] == HEADLINE['lif']),
        lif=dict(parameters=lif, threshold_mV=round(REST+lif['theta'], 6),
                 minimumFiringDrive_pA=round(lif['G']*lif['theta'], 6),
                 distinctNonemptyTrains=[list(t) for t in sorted(trains)]),
        sharedTrace=follow(shared), eventBearingExample=example,
        primary=primary, secondary=summarize([r for r in rows if not r['primary']]), commands=rows)
    c = entries[active]
    svg = figure(example, traces[active], tests[c['donor'], c['sweep']]['baseline_mV'], lif)
    return ledger, svg


def encode(ledger):
    """Compact JSON with one command per line, so that diffs stay readable."""
    def dump(x):
        return json.dumps(x, separators=(',', ':'), allow_nan=False)
    parts = [f'{dump(k)}:{dump(v)}' for k, v in ledger.items() if k != 'commands']
    parts.append('"commands":[\n'+',\n'.join(map(dump, ledger['commands']))+'\n]')
    return '{'+',\n'.join(parts)+'}\n'


if __name__ == '__main__':
    require(sys.argv[1:] in ([], ['--check']), 'usage: audit.py [--check]')
    ledger, svg = build()
    for name, text in (('ledger.json', encode(ledger)), ('lif-flags.svg', svg)):
        if sys.argv[1:]:
            require((HERE/name).read_bytes() == text.encode(), f'{name} differs')
        else:
            (HERE/name).write_bytes(text.encode())
        print(validate.sha(text.encode()), name)
    p = ledger['primary']
    print(f"manifest {MANIFEST}\nprimary: {p['donors']} donors, {p['commands']} commands, "
          f"{p['recorded']} recorded, {p['models']['lif']} LIF, net difference {p['countDeficit']}")
