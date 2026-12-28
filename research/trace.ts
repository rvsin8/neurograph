import { DYNAMICS, SYNAPSE } from "../src/sim/cells.ts";
import { circuit, silenced } from '../tests/unit/fixture.ts';
import { Engine } from '../src/sim/engine.ts';
import { DT } from '../src/sim/circuit/build.ts';

const c = silenced(circuit());
const id = c.cells.findIndex(cell => cell.dynamics === 'RS');
// Match the nominal reference, removing seeded parameter heterogeneity.
for (const key of ["C", "k", "a", "b", "vr", "vt", "vpeak", "c", "d"] as const) {
  c.neurons[key][id] = DYNAMICS.RS[key];
}

function trace(amplitude: number) {
  const engine = new Engine(c, 1);
  engine.silenceBackground();
  if (amplitude === 0) {
    engine.gE[id] = 1;
    engine.gI[id] = 2;
  }
  engine.apply({ kind: 'stimulus', targets: [id], amplitude, at: 0, duration: 1000, arm: 'test' });
  const spikes = [];
  const samples = [];
  for (let i = 0; i < (amplitude ? 1000 : 200); i++) {
    engine.step();
    const v = engine.v[id];
    samples.push(amplitude ? [v, engine.u[id]] : [
      v, engine.gE[id] * (SYNAPSE.eE - v), engine.gI[id] * (SYNAPSE.eI - v),
    ]);
    if (engine.fired.subarray(0, engine.firedCount).includes(id)) spikes.push((i + 0.5) * DT);
  }
  return { samples, spikes };
}
console.log(JSON.stringify(process.argv[2] === "decay" ? trace(0) : [trace(40), trace(150)]));
