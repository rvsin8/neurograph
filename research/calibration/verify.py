"""Independent standard-library replay. No fit, no writes, no network."""
import gzip
import json
import math
from pathlib import Path
from statistics import fmean

HERE = Path(__file__).resolve().parent


def check(ok, message):
    if not ok:
        raise ValueError(message)


def parameters(index, adaptive):
    # Digit reversal in integer arithmetic.
    def fraction(base):
        value, scale, n = 0, 1, index
        while n:
            n, digit = divmod(n, base)
            value = base * value + digit
            scale *= base
        return value / scale

    def geometric(a, b, base):
        return math.exp(math.log(a) + fraction(base) * math.log(b / a))

    return dict(C=geometric(40, 300, 2), G=geometric(2, 24, 3),
                theta=4 + 28 * fraction(5), reset=10 * fraction(7) - 8,
                hold=int(10.5 + 30 * fraction(11)),
                increment=geometric(.5, 12, 13) if adaptive else 0,
                decay=geometric(20, 250, 17) if adaptive else 100)


def simulate(p, drive):
    decay = math.exp(-p['G'] / (10 * p['C']))
    voltage, times = [], []
    value = 0.
    for tick, current in enumerate(drive, 1):
        if not times or tick - times[-1] > p['hold']:
            equilibrium = current / p['G']
            value = equilibrium + (value - equilibrium) * decay
            # Evaluate the threshold from the full spike history.
            threshold = p['theta']
            if p.get('increment'):
                threshold += p['increment'] * sum(
                    math.exp((s - tick) / (10 * p['decay'])) for s in times)
            if value >= threshold:
                times.append(tick)
                value = p['reset']
        voltage.append(value)
    trace = [fmean(voltage[i:i+10]) for i in range(0, len(voltage), 10)]
    return [t / 10 for t in times], trace


def align(a, b):
    # Maximum ordered bipartite matching by dynamic programming.
    row = [0] * (len(b) + 1)
    for x in a:
        nxt = [0]
        for j, y in enumerate(b):
            nxt.append(max(nxt[-1], row[j+1], row[j] + (abs(x-y) <= 5.0000000001)))
        row = nxt
    return row[-1]


def close(x, y):
    check(math.isclose(x, y, abs_tol=1e-8, rel_tol=0), (x, y))


def bootstrap(xs, expected):
    state = 2417
    draws = []
    for _ in range(10000):
        sample = []
        for _ in xs:
            state = (1664525 * state + 1013904223) % 2**32
            sample.append(xs[(state * len(xs)) // 2**32])
        draws.append(fmean(sample))
    draws.sort()
    check(expected['n'] == len(xs), 'donor count')
    for key, value in [('mean', fmean(xs)), ('low', draws[249]), ('high', draws[9749])]:
        close(expected[key], value)
    return fmean(xs) > .05 and draws[249] > 0


def main():
    result = json.loads((HERE / 'results.json').read_text())
    original = json.loads((HERE / '../pilot/results/lock.json').read_text())['selected']['lif']
    data = json.loads(gzip.decompress((HERE / 'development.json.gz').read_bytes()))
    targets = {(r['donor'], r['sweep']): r for r in result['rows']}
    check(len(targets) == len(result['rows']) == 21, 'target set')
    names = set(result['summary'])
    check(len(names) == 7, 'arm set')
    cells, misses = [], []
    for choice in result['calibrations']:
        mouse = choice['donor']
        group = sorted((t for t in data if t['donor'] == mouse), key=lambda t: t['amplitude'])
        check(choice['sweeps'] == [group[0]['sweep'], group[-1]['sweep']], 'anchors')
        arms = {name: [] for name in names}
        for trial in group[1:-1]:
            row = targets.pop((mouse, trial['sweep']))
            a = trial['events']
            check(row['pA'] == trial['amplitude'] and len(a) == row['recorded'], 'input')
            for name in names:
                p = original if name == 'published' else parameters(
                    choice['indices'][name], name.endswith('Adaptive'))
                b, trace = simulate(p, trial['current'])
                s = row['arms'][name]
                hits = align(a, b)
                check(b == s['events'] and hits == s['hit'], 'event mismatch')
                if name == 'cellAdaptive' and a and not b:
                    check(max(trial['current']) <= p['G'] * p['theta'], 'unexpected silent drive')
                    misses.append((row['pA'], len(a)))
                metrics = dict(count=abs(len(a)-len(b)), rmse=math.sqrt(fmean(
                    (x-y)**2 for x, y in zip(trace, trial['voltage'], strict=True))))
                if a:
                    scale = 2 / (len(a) + len(b))
                    shift = scale * fmean(align(a, sorted((t+k) % 1000 for t in b))
                                          for k in range(10, 1000, 10))
                    metrics.update(f1=scale*hits, shifted=shift, excess=scale*hits-shift,
                                   first5=int(bool(b) and abs(a[0]-b[0]) <= 5.0000000001))
                else:
                    check(all(s[k] is None for k in ('f1', 'shifted', 'excess', 'first5')), 'silence')
                for key, x in metrics.items():
                    close(x, s[key])
                arms[name].append(metrics)
        cells.append(arms)
    check(not targets and len(cells) == 12, 'incomplete coverage')

    def values(name, metric):
        return [fmean(r[metric] for r in c[name] if metric in r) for c in cells
                if any(metric in r for r in c[name])]

    for name in names:
        for metric in ('count', 'rmse', 'f1', 'shifted', 'excess', 'first5'):
            close(fmean(values(name, metric)), result['summary'][name][metric])
    active = values('cellAdaptive', 'f1')
    tests = dict(coverage=len(active) >= 6,
                 count=fmean(values('cellAdaptive', 'count')) <= 5,
                 voltage=fmean(values('cellAdaptive', 'rmse')) <= 1 + fmean(values('cellOld', 'rmse')),
                 vsShift=bootstrap(values('cellAdaptive', 'excess'), result['shifts']['cellAdaptive']))
    for label, other in [('vsPool', 'poolAdaptive'), ('vsLIF', 'cellLIF')]:
        differences = [x-y for x, y in zip(active, values(other, 'f1'), strict=True)]
        tests[label] = bootstrap(differences, result['contrasts']['cellAdaptive-'+other]['f1'])
    check(result['gates'] == tests and all(tests.values()) == result['advance'], 'wrong decision')
    check(len(misses) == 9 and sum(n for _, n in misses) == 82, 'silent failures')
    print('Verified 147 forecasts, timing controls, primary intervals and decision.', tests)
    print('Active commands below fitted threshold (pA, observed spikes)', misses)


if __name__ == '__main__':
    main()
