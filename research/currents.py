"""Endpoints of a conductance transient, pA positive inward."""
import json
import subprocess
import brian2 as b
import numpy as np
from brian2 import mV, ms, nS, pA

trace = json.loads(subprocess.check_output(["node", "research/trace.ts", "decay"]))
b.prefs.codegen.target = "numpy"
b.defaultclock.dt = 0.005*ms
cell = b.NeuronGroup(1, """
dv/dt = (0.7*nS/mV*(v+60*mV)*(v+40*mV) - u + exc + inh)/(100*pF) : volt
du/dt = 0.03/ms*(-2*nS*(v+60*mV)-u) : amp
dge/dt = -ge/(5*ms) : siemens
dgi/dt = -gi/(9*ms) : siemens
exc = -ge*v : amp
inh = gi*(-75*mV-v) : amp
""", method="rk4")
cell.v, cell.ge, cell.gi = -60*mV, 1*nS, 2*nS
rec = b.StateMonitor(cell, ["v", "exc", "inh"], record=True, when="end")
b.Network(cell, rec).run(20*ms, namespace={})
reference = np.column_stack((rec.v[0]/mV, rec.exc[0]/pA, rec.inh[0]/pA))[19::20]
actual = np.array(trace["samples"])


def ratio(samples):
    return float(abs(samples[:, 1]).sum()/abs(samples[:, 2]).sum())


errors = np.max(abs(reference - actual), axis=0)
print(json.dumps(dict(max_mV=errors[0], max_E_pA=errors[1], max_I_pA=errors[2],
                      ratio=ratio(actual), brian_ratio=ratio(reference)), indent=2, allow_nan=False))
if (trace["spikes"] or np.any(errors > [0.002, 0.005, 0.005]) or
        abs(ratio(actual)-ratio(reference)) > 0.001):
    raise SystemExit(1)
