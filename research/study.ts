import { DYNAMICS } from '../src/sim/cells.ts';
import { DYN_CODE } from '../src/sim/circuit/build.ts';
import { Engine } from '../src/sim/engine.ts';
import { Rng } from '../src/sim/rng.ts';
import { cellsOf, circuit } from '../tests/unit/fixture.ts';

const followUp = process.argv[2] === '--wiring';
const seed = followUp ? Number(process.argv[3]) : 7;
const c = circuit(seed);
function counts(e: Engine, targets: number[], duration: number, steps: number, amplitude: number) {
  e.apply({ kind: 'stimulus', targets, amplitude, duration, at: 0, arm: 'test' });
  const result = Array(e.n).fill(0);
  for (let t = 0; t < steps; t++) {
    e.step();
    for (let j = 0; j < e.firedCount; j++) result[e.fired[j]]++;
  }
  return result;
}

function ladder() {
  // One disconnected cell. Use the nominal parameter set, without jitter.
  const cells = c.cells.filter(x => x.dynamics === 'LTS').slice(0, 1);
  const neurons = c.neurons;
  neurons.dyn[0] = DYN_CODE.LTS;
  for (const k of ['C','k','vr','vt','a','b','c','d','vpeak'] as const) neurons[k][0] = DYNAMICS.LTS[k];
  const e = new Engine({ ...c, cells, synapses: { ...c.synapses, count: 0, g: new Float64Array() }, outStart: new Int32Array(2) }, 0);
  e.silenceBackground();
  const initial = e.snapshot();
  const amps: number[] = JSON.parse(process.argv[2]);
  return Array.from({ length: 36 }, (_, j) => amps.map(amp => {
    e.restore(initial);
    return counts(e, [0], 10000, 10000, amp * ((5 + j) / 20))[0];
  }));
}

function readout() {
  const inputs = cellsOf(c, 'L4E');
  const output = c.cells.filter(x => !inputs.includes(x.id)).map(x => x.id);
  const targets = [0, 1].map(bit => inputs.slice(0, inputs.length - inputs.length % 2).filter((_, i) => i % 2 === bit));
  const rng = new Rng(seed, 111);
  const order = c.connections.map((_, i) => ({ i, key: rng.next() })).sort((a,b) => a.key - b.key);
  const conditions = followUp ? [0, 0.5, 1, 'direct'] as const : [0, 0.5, 1] as const;
  return conditions.map(fraction => {
    const removed = fraction === 'direct'
      ? order.map(x => x.i).filter(i => {
        const pair = c.connections[i];
        return !inputs.includes(pair.pre) || inputs.includes(pair.post);
      })
      : order.slice(0, Math.round(fraction * order.length)).map(x => x.i);
    const mask = new Set(removed);
    const g = c.synapses.g.map((weight, k) => mask.has(c.synapses.connection[k]) ? 0 : weight);
    const network = { ...c, synapses: { ...c.synapses, g } };
    const pairs = Array.from({ length: 80 }, (_, i) => {
      const e = new Engine(network, i + 1);
      e.settle(2000);
      const initial = e.snapshot();
      return targets.map(group => {
        e.restore(initial);
        const spikes = counts(e, group, 150, 600, 320);
        return output.map(id => spikes[id]);
      });
    });
    return { targets, output, removed, pairs };
  });
}
console.log(JSON.stringify(!followUp && process.argv[2] ? ladder() : readout()));
