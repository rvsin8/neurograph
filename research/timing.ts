import { lifStep } from '../src/sim/lif.ts';

// Minimal delta-synapse sentinel, independent of production CSR scheduling.
const model = { capacitance: 100, leak: 5, rest: -60, threshold: -40, reset: -60 };
const drives = [220, 170, 95];
const jumps = new Float64Array(2028);
const spikes: number[][] = [];
const voltage = drives.map(() => model.rest);
const samples: number[][] = [];
for (let bin = 1; bin <= 2000; bin++) {
  for (const [id, drive] of drives.entries()) {
    const next = lifStep(voltage[id], drive, 0.1, model, 'exact', id === 2 ? jumps[bin] : 0);
    voltage[id] = next.v;
    if (next.fired) {
      spikes.push([bin, id]);
      if (id === 0) jumps[bin + 13] += 5;
      if (id === 1) jumps[bin + 27] -= 4;
    }
  }
  samples.push(voltage.slice());
}
console.log(JSON.stringify({ samples, spikes }));
