"""Independent scalar Python reference for the isolated cell. No TS or study imports."""
import math


def predict(p, drive):
    """pA, pF, nS, ms, mV. Return one-ms changes and right-edge times."""
    if len(drive) != 10000 or any(not math.isfinite(x) or abs(x) > 2000 for x in drive):
        raise ValueError("invalid command")
    C, G = p["C"], p["G"]
    v, u, wait = -56., 0., 0
    bins, events = [], []
    total = 0.
    lif = p["kind"] == "LIF"
    if lif:
        advance = -math.expm1(-(.1*G/C))
        reset = -56. + p["reset"]
    elif p["kind"] == "LTS":
        b, k, a = G*p["f"], (1-p["f"])*G/14, p["a"]
    else:
        raise ValueError("unknown cell")
    for tick, I in enumerate(drive, 1):
        spike = False
        if lif:
            if wait:
                wait -= 1
                v = reset
            else:
                v += advance * (-56. + I/G - v)
                if v >= -56. + p["theta"]:
                    spike, v, wait = True, reset, p["hold"]
        else:
            n = 20 if v > -34. else 2
            h = .1/n
            for _ in range(n):
                dv = (k*(v+56)*(v+42) - u + I)/C
                du = a*(b*(v+56)-u)
                x, y = v+h*dv, u+h*du
                vv = v + h/2*(dv + (k*(x+56)*(x+42) - y + I)/C)
                uu = u + h/2*(du + a*(b*(x+56)-y))
                boundary = 40 - .1*uu
                if vv < boundary:
                    v, u = vv, uu
                    continue
                frac = (boundary-v)/(vv-v)
                at = u + frac*(uu-u)
                v, u = -53 + .04*at, min(670., at+p["d"])
                rem = (1-frac)*h
                v, u = (v + rem*((k*(v+56)*(v+42)-u+I)/C),
                        u + rem*a*(b*(v+56)-u))
                spike = True
        if abs(u) > 2000 or abs(v) > 200 or not math.isfinite(v+u):
            raise ValueError("failed state")
        if spike:
            events.append(tick/10)
        total += v+56
        if tick % 10 == 0:
            bins.append(total/10)
            total = 0.
    if len(events) > 500:
        raise ValueError("too many spikes")
    return bins, events


def coincidence(actual, predicted, width=5):
    """Maximum matching on an ordered interval graph by dynamic programming."""
    if not actual or not predicted:
        return float(not actual and not predicted)
    prev = [0]*(1+len(predicted))
    for a in actual:
        row = [0]
        for j, b in enumerate(predicted):
            if abs(a-b) <= width + 1e-10:
                row.append(prev[j]+1)
            else:
                row.append(max(prev[j+1], row[-1]))
        prev = row
    return 2*prev[-1]/(len(actual)+len(predicted))


def measure(voltage, recorded, prediction):
    v, events = prediction
    rmse = math.sqrt(math.fsum((a-b)**2 for a,b in zip(voltage, v, strict=True))/1000)
    bias = len(events)-len(recorded)
    metrics = dict(rmse=rmse, mae=abs(bias), bias=bias, count=len(events), active=None)
    if recorded:
        timing = coincidence(recorded, events)
        shifts = [sorted(((round(x*10)-1+s) % 10000 + 1)/10 for x in events)
                  for s in range(500,10000,500)]
        null = math.fsum(coincidence(recorded, e) for e in shifts)/19
        metrics.update(active=timing, shifted=null, excess=timing-null,
                       tight=coincidence(recorded, events, 1), loose=coincidence(recorded, events, 10))
    return metrics
