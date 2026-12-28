import { lifStep } from '../src/sim/lif.ts';
const model = { leak: 5, capacitance: 100, rest: -60, threshold: -40, reset: -60 };
function run(method: 'exact' | 'backward') {
  let v = model.rest;
  return Array.from({ length: 1000 }, () => {
    const step = lifStep(v, 40, 0.1, model, method);
    if (step.fired) throw new Error('Unexpected spike');
    v = step.v;
    return v;
  });
}
console.log(JSON.stringify([run('exact'), run('backward')]));
