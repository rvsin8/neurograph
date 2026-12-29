import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { development, published } from './data.mjs';
import { run } from './experiment.mjs';

const start = performance.now();
const result = run(development(), published);
console.error('Calibration and forecast, ms', performance.now() - start);
const json = JSON.stringify(result, (k, x) => typeof x === 'number' ? Number(x.toFixed(9)) : x);
if (process.argv[2] === '--check') {
  const expected = JSON.parse(readFileSync(new URL('results.json', import.meta.url)));
  assert.deepEqual(JSON.parse(json), expected);
  console.log('All forecast events, scores, choices, intervals and gates reproduced.');
} else {
  console.log(json);
}
