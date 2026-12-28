"""Compare production RS state to independently specified SI equations."""
import json
import subprocess

import brian2 as b
import numpy as np
from brian2 import ms, mV, pA
from brian2.stateupdaters.explicit import ExplicitStateUpdater

b.prefs.codegen.target = "numpy"
heun = ExplicitStateUpdater("""
k1 = dt*f(x,t)
k2 = dt*f(x+k1,t+dt)
x_new = x+(k1+k2)/2
""")


def reference(current, dt, method):
    b.start_scope()
    b.defaultclock.dt = dt * ms
    cell = b.NeuronGroup(1, """
        dv/dt = (0.7*nS/mV*(v+60*mV)*(v+40*mV)-u+I)/(100*pF) : volt
        du/dt = 0.03/ms*(-2*nS*(v+60*mV)-u) : amp
        I : amp
    """, threshold="v>=35*mV", reset="v=-50*mV; u+=100*pA", method=method)
    cell.v = -60*mV
    cell.I = current*pA
    events = b.SpikeMonitor(cell)
    states = b.StateMonitor(cell, ["v", "u"], record=True, when="end")
    b.Network(cell, events, states).run(100*ms, namespace={})
    return np.column_stack((states.v[0]/mV, states.u[0]/pA)), events.t[:]/ms + dt/2


low, high = json.loads(subprocess.check_output(["node", "research/trace.ts"]))
state, silent = reference(40, 0.05, heun)
errors = np.max(np.abs(state[1::2] - low["samples"]), axis=0)
_, spikes = reference(150, 0.005, "rk4")
passed = (not low["spikes"] and not len(silent) and np.all(errors <= 1e-9)
          and len(high["spikes"]) == len(spikes) > 0
          and np.all(np.abs(high["spikes"] - spikes) <= 0.1))
print(json.dumps(dict(brian=b.__version__, max_mV=errors[0], max_pA=errors[1],
                      engine_ms=high["spikes"], brian_ms=spikes.tolist(),
                      passed=bool(passed)), indent=2, allow_nan=False))
if not passed:
    raise SystemExit(1)
