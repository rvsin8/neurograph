"""Exact discrete LIF timing control on the NEST kernel."""
import json
import subprocess
from pathlib import Path
import nest
import numpy as np

nest.set_verbosity("M_ERROR")
nest.ResetKernel()
nest.resolution = 0.1
cells = nest.Create("iaf_psc_delta", 3, params={
    "C_m": 100., "tau_m": 20., "E_L": -60., "V_m": -60.,
    "V_th": -40., "V_reset": -60., "t_ref": 0.,
})
cells.I_e = [220., 170., 95.]
nest.Connect(cells[0], cells[2], syn_spec={"weight": 5., "delay": 1.3})
nest.Connect(cells[1], cells[2], syn_spec={"weight": -4., "delay": 2.7})
meter = nest.Create("voltmeter", params={"interval": 0.1})
events = nest.Create("spike_recorder")
nest.Connect(meter, cells)
nest.Connect(cells, events)
# Flush recorder communication, scoring only the first 200 ms.
nest.Simulate(204.)
r = meter.events
reference = []
for ident in cells.tolist():
    selected = r["senders"] == ident
    np.testing.assert_allclose(r["times"][selected][:2000], np.arange(1,2001)*0.1,
                               atol=1e-10, rtol=0)
    reference.append(r["V_m"][selected][:2000])
s = events.events
spikes = sorted([round(t*10), int(sender)-cells.tolist()[0]]
                for sender, t in zip(s["senders"], s["times"], strict=True) if t <= 200.)
result = json.loads(subprocess.check_output(["node", "research/timing.ts"]))
errors = np.abs(np.array(reference).T-result["samples"])
maximum = float(errors.max())
passed = spikes == result["spikes"] and any(i == 2 for _, i in spikes) and maximum <= 1e-8
summary = dict(max_mV=maximum, by_cell_mV=errors.max(axis=0).tolist(),
               nest_bin_cell=spikes, engine_bin_cell=result["spikes"], passed=passed)
Path("research/results/timing.json").write_text(json.dumps(summary, allow_nan=False)+"\n")
print(maximum, len(spikes), passed)
if not passed:
    raise SystemExit(1)
