"""NG-Allen-1 primary loss, rewritten from PROTOCOL.md with the standard library only.

Nothing here imports research/pilot. math.fsum is correctly rounded, so the
results do not depend on summation order, NumPy version or platform.

    command   rmse  = sqrt( sum_b (predicted_b - recorded_b)^2 / 1000 )     [mV]
              count = |n_predicted_events - n_recorded_events|              [Hz, 1 s window]
              loss  = rmse + 0.10 * count                                   [mV-equivalent]
    donor     unweighted mean over that donor's eligible Long Square commands
    model     unweighted mean over donors

The square root is the only nonlinear step. Everything after it is additive.
"""
import math

MODELS = ('nominal', 'constrained', 'lif', 'wide')
WEIGHT = 0.1          # mV-equivalent per Hz
PENALTY = 1000.0      # mV-equivalent for a failed simulation
BINS = 1000           # 1 ms voltage bins in the 1 s window
WIN = 0.5             # strict practical margin of the original test
WINNER = 'lif'


def need(ok, message):
    if not ok:
        raise ValueError(message)


def mean(values):
    values = list(values)
    need(values, 'mean of nothing')
    return math.fsum(values)/len(values)


def command_terms(recorded, predicted):
    """Both loss components of one command, before any averaging."""
    need('failed' not in predicted, 'failed simulation: the 1000 penalty has no components')
    a, b = recorded['voltage'], predicted['voltage']
    need(len(a) == len(b) == BINS, 'expected 1000 voltage bins')
    need(all(map(math.isfinite, a)) and all(map(math.isfinite, b)), 'nonfinite voltage')
    sse = math.fsum((y-x)**2 for x, y in zip(a, b))
    n_recorded, n_predicted = len(recorded['events']), len(predicted['events'])
    rmse, count = math.sqrt(sse/BINS), abs(n_predicted-n_recorded)
    return dict(sse=sse, rmse=rmse, recorded_events=n_recorded, predicted_events=n_predicted,
                count=count, rate_term=WEIGHT*count, loss=rmse+WEIGHT*count)


def donor_means(commands):
    """commands: {donor: [ {model: command_terms} ]}  ->  {donor: {model: component means}}"""
    out = {}
    for donor, rows in sorted(commands.items()):
        out[donor] = {}
        for model in MODELS:
            terms = [row[model] for row in rows]
            rmse, count = mean(t['rmse'] for t in terms), mean(t['count'] for t in terms)
            out[donor][model] = dict(commands=len(terms), rmse=rmse, count=count,
                                     rate_term=WEIGHT*count, loss=mean(t['loss'] for t in terms))
    return out


def aggregate(donors, omit=None):
    kept = [v for d, v in sorted(donors.items()) if d != omit]
    return {m: {k: mean(d[m][k] for d in kept) for k in ('rmse', 'count', 'rate_term', 'loss')}
            for m in MODELS}


def ranking(totals):
    ordered = sorted(MODELS, key=lambda m: totals[m]['loss'])
    need(len({totals[m]['loss'] for m in MODELS}) == len(MODELS), 'tied aggregate losses')
    return ordered


def margin(totals, rival, winner=WINNER):
    """Rival minus winner. Positive favours the winner, for the total and each component."""
    rmse = totals[rival]['rmse']-totals[winner]['rmse']
    rate = totals[rival]['rate_term']-totals[winner]['rate_term']
    total = totals[rival]['loss']-totals[winner]['loss']
    return dict(total=total, voltage_rmse=rmse, spike_count=rate, residual=total-(rmse+rate))


def leave_one_out(donors):
    folds = []
    for donor in sorted(donors):
        totals = aggregate(donors, donor)
        order = ranking(totals)
        folds.append(dict(omitted=donor, winner=order[0], runner_up=order[1], ranking=order,
                          margin=totals[order[1]]['loss']-totals[order[0]]['loss'],
                          wide_minus_lif=margin(totals, 'wide')))
    return folds


def upper_tail(wins, n):
    return sum(math.comb(n, j) for j in range(wins, n+1))/2**n


def original_test(donors):
    """The prespecified question: does CONSTRAINED beat each comparator? LIF's rank is not tested."""
    out = {}
    for rival in ('nominal', 'lif', 'wide'):
        gaps = [d[rival]['loss']-d['constrained']['loss'] for d in donors.values()]
        wins = sum(g > WIN for g in gaps)
        out[rival] = dict(mean_improvement=mean(gaps), wins=wins, n=len(gaps),
                          tail=upper_tail(wins, len(gaps)))
        out[rival]['passes'] = out[rival]['tail'] <= .05 and out[rival]['mean_improvement'] > WIN
    return out
