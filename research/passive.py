"""Cross-simulator passive membrane calibration. No reference to cortical fits."""
import json
import os
import subprocess
os.environ["NEST_QUIET"] = "1"
import nest
import numpy as np
from neuron import h

exact, backward = np.array(json.loads(subprocess.check_output(["node", "research/passive.ts"])))
nest.set_verbosity("M_ERROR")
nest.ResetKernel()
nest.resolution = 0.1
cell = nest.Create("iaf_psc_exp", params=dict(E_L=-60., V_m=-60., V_th=-40.,
                   V_reset=-60., C_m=100., tau_m=20., I_e=40.))
meter = nest.Create("voltmeter", params={"interval": 0.1})
nest.Connect(meter, cell)
nest.Simulate(102.)
events = meter.events
t = np.arange(1, 1001)*0.1
np.testing.assert_allclose(events["times"][:1000], t, atol=1e-10, rtol=0)

# Area 10,000 um² gives 100 pF at 1 uF/cm² and 5 nS at 50 uS/cm².
sec = h.Section()
sec.L, sec.diam, sec.cm = 100, 100/np.pi, 1
sec.insert("pas")
sec.g_pas, sec.e_pas = 5e-5, -60
stim = h.IClamp(sec(0.5))
stim.delay, stim.dur, stim.amp = 0, 100, 0.04
h.dt, h.secondorder = 0.1, 0
h.finitialize(-60)
voltage = []
for _ in t:
    h.fadvance()
    voltage.append(sec(0.5).v)
errors = dict(analytic=np.max(abs(exact-(-52-8*np.exp(-t/20)))),
              nest_exact=np.max(abs(exact-events["V_m"][:1000])),
              neuron_backward=np.max(abs(backward-voltage)),
              discretization=np.max(abs(exact-voltage)))
from pathlib import Path
Path("research/results/passive.json").write_text(json.dumps(errors, indent=2, allow_nan=False)+"\n")
if not all(e <= tol for e, tol in zip(errors.values(), [1e-8, 1e-8, 1e-7, 0.01], strict=True)):
    raise SystemExit(1)
