"""Frozen proposal geometry and a command-only boundary to the production solver."""
import json
import math
import subprocess
import tempfile

import numpy as np

from cohort import PILOT, require

ARMS = ('constrained', 'lif', 'wide')
COMPARATORS = ('nominal', 'lif', 'wide')
MODELS = ('constrained', *COMPARATORS)
ANCHOR = dict(kind='LTS', C=100., G=22., f=8/22, a=.03, d=20.)
LIF = dict(kind='LIF', C=100., G=10., theta=14., reset=0., hold=20)
# Ordered coordinates correspond exactly to the protocol tables.
BOXES = {
    'constrained': dict(C=(40, 240), G=(2, 25), f=(.04, .55), a=(.01, .1), d=(5, 100)),
    'wide': dict(C=(20, 400), G=(.5, 65), f=(-.2, .8), a=(.003, .3), d=(-10, 190)),
    'lif': dict(C=(20, 400), G=(.5, 65), theta=(4, 32), reset=(-16, 3), hold=(0, 50)),
}
LOG = {'C', 'G', 'a'}


def design():
    random = np.random.Generator(np.random.PCG64(2417))
    initial = np.column_stack([(random.permutation(95)+random.uniform(size=95))/95 for _ in range(5)])
    return initial, random.standard_normal(size=(32, 5)) * .09


def anchor(arm):
    return dict(LIF if arm == 'lif' else ANCHOR)


def unit(arm, model):
    coords = []
    for k, (left, right) in BOXES[arm].items():
        value = model[k]
        coords.append(math.log(value/left)/math.log(right/left) if k in LOG
                      else (value-left)/(right-left))
    return np.array(coords)


def parameters(arm, coords):
    values = {'kind': 'LIF' if arm == 'lif' else 'LTS'}
    for (k, (left, right)), x in zip(BOXES[arm].items(), coords, strict=True):
        require(0 <= x <= 1, 'out of bounds')
        val = left * (right/left)**float(x) if k in LOG else left+(right-left)*float(x)
        values[k] = round(val) if k == 'hold' else val
    return values


def reflect(x):
    return 1 - abs((x % 2) - 1)


def candidates(arm, center=None):
    grid, offsets = design()
    if center is None:
        return [anchor(arm), *[parameters(arm, x) for x in grid]]
    return [parameters(arm, x) for x in reflect(unit(arm, center)+offsets)]


def plausibility(model):
    result = dict(resistance_MOhm=1000/model['G'], scale_ms=model['C']/model['G'])
    if model['kind'] == 'LTS':
        result.update(b_nS=model['f']*model['G'], k_nS_per_mV=(1-model['f'])*model['G']/14,
                      recovery_ms=1/model['a'], outsideBox=[
                          k for k, (lo, hi) in BOXES['constrained'].items() if not lo <= model[k] <= hi])
    else:
        result.update(hold_ms=model['hold']/10)
    return result


def simulate(models, commands):
    """Yield predictions in proposal order. No ids, response, or QC fields go to Node."""
    payload = dict(models=models, commands=[np.asarray(c).tolist() for c in commands])
    with tempfile.TemporaryFile('w+') as f:
        json.dump(payload, f, allow_nan=False)
        f.seek(0)
        with subprocess.Popen(['node', str(PILOT/'predict.ts')], stdin=f,
                              stdout=subprocess.PIPE, text=True) as process:
            try:
                count = 0
                for line in process.stdout:
                    predictions = json.loads(line)
                    require(len(predictions) == len(commands), 'incomplete simulation')
                    count += 1
                    for pred in predictions:
                        if 'failed' not in pred:
                            validate_trace(pred)
                    yield predictions
                require(process.wait() == 0 and count == len(models), 'simulation failed')
            finally:
                if process.poll() is None:
                    process.kill()


def validate_trace(pred):
    v = np.asarray(pred['voltage'])
    e = np.asarray(pred['events'])
    require(v.shape == (1000,) and np.isfinite(v).all(), 'invalid voltage trace')
    require(e.ndim == 1 and len(e) <= 500 and (np.diff(e) > 0).all() and
            ((e > 0) & (e <= 1000)).all() and
            (np.abs(10*e-np.round(10*e)) < 1e-9).all(), 'invalid event train')
