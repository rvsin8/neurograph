"""Rebuild the NG-Allen-1 four-model ranking from archived traces.

Standard library only. No import from research/pilot. Published scores are
opened only after every independent number has been computed.

    python3 research/audits/ng-allen/loss/reconstruct.py --check   verify committed outputs
    python3 research/audits/ng-allen/loss/reconstruct.py --donor 322489543   show the arithmetic
    python3 research/audits/ng-allen/loss/reconstruct.py --write   regenerate the outputs
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path
import struct

import scoring as s
from scoring import need

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
PILOT = ROOT/'research/pilot'
MANIFEST = HERE.parent/'manifest/manifest.json'
MANIFEST_SHA = 'ca8f31e78f0c47c0106dc453f2c2f251528f55b4a23a79311999ef574859405b'
TOLERANCE = 1e-9      # mV-equivalent, frozen in manifest/PROTOCOL.md


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load():
    """Hash-check every input, then return {donor: [record]} for primary commands only."""
    data = MANIFEST.read_bytes()
    need(sha(data) == MANIFEST_SHA, f'manifest mismatch: expected {MANIFEST_SHA}, found {sha(data)}')
    manifest = json.loads(data)
    need(sorted(s.MODELS) == manifest['models'], 'model set')
    for name, digest in manifest['inputs'].items():
        need(sha((PILOT/name).read_bytes()) == digest, f'changed input {name}')
    signals = {(d['donor'], d['specimen'], w['sweep']): w
               for d in json.loads((PILOT/'results/test.json').read_text()) for w in d['sweeps']}
    archives = {}
    for d in manifest['donors']:
        raw = gzip.decompress((ROOT/d['archive']).read_bytes())
        need(sha(raw) == d['rawSHA256'], f"changed archive {d['archive']}")
        archives[d['donor']] = json.loads(raw)
    donors = {}
    for c in manifest['commands']:
        if not c['primary']:
            continue
        key = c['donor'], c['specimen'], c['sweep']
        record = archives[c['donor']][c['row']]
        need(tuple(record[k] for k in ('donor', 'specimen', 'sweep')) == key
             and record['family'] == 'Long Square', f'identity {key}')
        for field, name in (('voltage', 'deltaVSHA256'), ('events', 'eventsSHA256')):
            x = record['recorded'][field]
            need(sha(struct.pack(f'<{len(x)}d', *x)) == signals[key][name], f'changed observation {key}')
        donors.setdefault(c['donor'], []).append(
            {k: record[k] for k in ('donor', 'specimen', 'sweep', 'amplitude', 'recorded', 'predictions')})
    need(len(donors) == 16 and sum(map(len, donors.values())) == 63, 'primary population')
    return donors


def compute(records):
    terms = {d: [{m: s.command_terms(r['recorded'], r['predictions'][m]) for m in s.MODELS} for r in rows]
             for d, rows in records.items()}
    return terms, s.donor_means(terms)


def compare(records, terms, donors, totals):
    """Largest absolute disagreement with the published values at each level. Counts must be exact."""
    scores = {(r['donor'], r['sweep']): r['scores']
              for r in json.loads((PILOT/'results/scores.json').read_text())}
    report = json.loads((PILOT/'results/report.json').read_text())['primary']
    published = {d['donor']: d['arms'] for d in report['donors']}
    gaps = dict(command=0., donor=0., model=0.)
    for d, rows in records.items():
        for r, row in zip(rows, terms[d], strict=True):
            for m in s.MODELS:
                old, new = scores[d, r['sweep']][m], row[m]
                need(old['rateMAE'] == new['count'], f"count mismatch {d}/{r['sweep']}/{m}")
                gaps['command'] = max(gaps['command'], abs(old['loss']-new['loss']),
                                      abs(old['rmse']-new['rmse']))
        for m in s.MODELS:
            for old, new in (('loss', 'loss'), ('rmse', 'rmse'), ('rateMAE', 'count')):
                gaps['donor'] = max(gaps['donor'], abs(published[d][m][old]-donors[d][m][new]))
    for m in s.MODELS:
        for old, new in (('loss', 'loss'), ('rmse', 'rmse'), ('rateMAE', 'count')):
            gaps['model'] = max(gaps['model'], abs(report['summaries'][m][old]['mean']-totals[m][new]))
    need(max(gaps.values()) <= TOLERANCE, f'published scores differ beyond {TOLERANCE}: {gaps}')
    return gaps, published, report


def outputs():
    records = load()
    terms, donors = compute(records)
    totals = s.aggregate(donors)
    order = s.ranking(totals)
    leads = order[0] == s.WINNER
    rival = order[1] if leads else order[0]
    gap = s.margin(totals, rival)
    need(abs(gap['residual']) <= TOLERANCE, 'components do not sum to the margin')
    folds = s.leave_one_out(donors)
    per_donor = {d: s.margin(donors[d], rival) for d in donors}
    need(abs(s.mean(g['total'] for g in per_donor.values())-gap['total']) <= TOLERANCE, 'donor shares')
    test = s.original_test(donors)
    # Independent numbers are fixed above this line.
    gaps, published, report = compare(records, terms, donors, totals)
    for rival_name, got in test.items():
        old = report['effects'][rival_name]
        need(got['wins'] == old['wins'] and abs(got['tail']-old['tail']) <= 1e-12
             and abs(got['mean_improvement']-old['mean']) <= TOLERANCE, 'original test')

    table = io.StringIO()
    writer = csv.writer(table, lineterminator='\n')
    writer.writerow(['donor', 'specimen', 'commands', 'model', 'recorded_events', 'predicted_events',
                     'voltage_rmse_mV', 'abs_count_error_Hz', 'rate_term_mVeq', 'loss_mVeq',
                     'published_loss_mVeq', 'abs_difference_mVeq',
                     'voltage_rmse_minus_lif_mV', 'rate_term_minus_lif_mVeq', 'loss_minus_lif_mVeq'])
    for d, models in donors.items():
        for m in s.MODELS:
            x, g = models[m], s.margin(models, m)
            writer.writerow([d, records[d][0]['specimen'], x['commands'], m,
                             sum(t[m]['recorded_events'] for t in terms[d]),
                             sum(t[m]['predicted_events'] for t in terms[d]),
                             x['rmse'], x['count'], x['rate_term'], x['loss'], published[d][m]['loss'],
                             abs(published[d][m]['loss']-x['loss']),
                             g['voltage_rmse'], g['spike_count'], g['total']])
    lowest = {m: sum(min(s.MODELS, key=lambda k: v[k]['loss']) == m for v in donors.values())
              for m in s.MODELS}
    ordered = sorted(per_donor.items(), key=lambda item: -item[1]['total'])
    result = dict(
        manifest_sha256=MANIFEST_SHA, tolerance_mVeq=TOLERANCE, donors=len(donors),
        commands=sum(map(len, records.values())), ranking=order, lif_leads=leads, models=totals,
        margin=dict(sign='runner-up minus fitted LIF, positive favours LIF', runner_up=rival, **gap),
        margins_all={m: s.margin(totals, m) for m in order if m != s.WINNER},
        per_donor=dict(lowest_of_four=lowest,
                       lif_below_runner_up=sum(g['total'] > 0 for g in per_donor.values()),
                       lif_lower_voltage_rmse=sum(g['voltage_rmse'] > 0 for g in per_donor.values()),
                       lif_smaller_count_error=sum(g['spike_count'] > 0 for g in per_donor.values()),
                       lif_larger_count_error=sum(g['spike_count'] < 0 for g in per_donor.values()),
                       loss_gap_largest_first=[[d, g['total']] for d, g in ordered]),
        leave_one_out=dict(winners=sorted({f['winner'] for f in folds}),
                           runners_up=sorted({f['runner_up'] for f in folds}),
                           margin_min=min(f['margin'] for f in folds),
                           margin_max=max(f['margin'] for f in folds), folds=folds),
        original_superiority_test=dict(question='constrained LTS versus each comparator',
                                       comparisons=test, all_pass=all(t['passes'] for t in test.values()),
                                       published=report['superiority']),
        largest_difference_from_published_mVeq=gaps)
    return {'donor_components.csv': table.getvalue(),
            'result.json': json.dumps(result, indent=1, allow_nan=False)+'\n'}, result


def show(result):
    print('manifest', result['manifest_sha256'])
    print(f"{result['donors']} donors, {result['commands']} primary commands\n")
    print(f"{'rank':<5}{'model':<13}{'loss':>9} = {'voltage RMSE':>12} + {'0.1 x count error':>17}")
    for i, m in enumerate(result['ranking'], 1):
        x = result['models'][m]
        print(f"{i:<5}{m:<13}{x['loss']:>9.4f} = {x['rmse']:>12.4f} + {x['rate_term']:>17.4f}")
    g, f, p = result['margin'], result['leave_one_out'], result['per_donor']
    print(f"\n{g['runner_up']} minus lif {g['total']:+.4f} = voltage {g['voltage_rmse']:+.4f}"
          f" + count {g['spike_count']:+.4f} (residual {g['residual']:.1e})")
    print(f"lif below {g['runner_up']} in {p['lif_below_runner_up']}/{result['donors']} donors,"
          f" lowest of four {p['lowest_of_four']}")
    print(f"leave one donor out: winner {f['winners']}, runner-up {f['runners_up']},"
          f" margin {f['margin_min']:.4f} to {f['margin_max']:.4f}")
    t = result['original_superiority_test']
    print('original test, constrained wins:', {k: v['wins'] for k, v in t['comparisons'].items()},
          'all pass:', t['all_pass'])
    print('largest difference from published:', result['largest_difference_from_published_mVeq'])


def donor_steps(donor):
    """One donor, every intermediate, without opening any published score."""
    rows = load()[donor]
    terms, means = compute({donor: rows})
    for r, row in zip(rows, terms[donor], strict=True):
        print(f"sweep {r['sweep']}, {r['amplitude']:+d} pA, recorded events {row['lif']['recorded_events']}")
        for m in s.MODELS:
            t = row[m]
            print(f"  {m:<12} sqrt({t['sse']:.6f}/1000) = {t['rmse']:.6f} mV;  0.1*|{t['predicted_events']}"
                  f"-{t['recorded_events']}| = {t['rate_term']:.1f};  loss {t['loss']:.6f}")
    print(f'donor mean over {len(rows)} commands')
    for m in s.MODELS:
        x = means[donor][m]
        print(f"  {m:<12} {x['rmse']:.6f} + {x['rate_term']:.6f} = {x['loss']:.6f}")


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--write', action='store_true')
    mode.add_argument('--donor', type=int)
    args = parser.parse_args()
    if args.donor:
        return donor_steps(args.donor)
    files, result = outputs()
    show(result)
    for name, text in files.items():
        if args.write:
            (HERE/name).write_text(text)
        elif args.check:
            need((HERE/name).read_text() == text, f'committed {name} differs from this run')
    if args.check:
        print('Committed outputs match this run byte for byte.')


if __name__ == '__main__':
    main()
