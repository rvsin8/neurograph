import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = read('../replication/frozen.sha256').toString().trim().split('\n');
const hashes = new Map(manifest.map(line => [line.slice(66), line.slice(0, 64)]));

export function frozen(path) {
  const bytes = read('../../' + path);
  assert.equal(sha(bytes), hashes.get(path), path + ' drift');
  return JSON.parse(path.endsWith('.gz') ? gunzipSync(bytes) : bytes);
}

function signalHash(values) {
  const buf = Buffer.alloc(values.length * 8);
  values.forEach((x, i) => {
    assert.ok(Number.isFinite(x));
    buf.writeDoubleLE(x, 8 * i);
  });
  return sha(buf);
}

export function development() {
  const file = read('development.json.gz');
  assert.equal(sha(file), '8f3cada760d9a28c79ec8b74ce91bb00acecb8b0125107590a0b74c52d4a34c5');
  const data = JSON.parse(gunzipSync(file));
  const original = frozen('research/pilot/results/development.json');
  const expected = original.flatMap(d => d.sweeps.map(s => ({ d, s })));
  assert.equal(data.length, expected.length);
  for (const [i, t] of data.entries()) {
    const { d, s } = expected[i];
    for (const k of ['split', 'donor', 'specimen']) assert.equal(t[k], d[k]);
    for (const k of ['family', 'sweep', 'amplitude']) assert.equal(t[k], s[k]);
    assert.equal(t.current.length, 10000);
    assert.equal(t.voltage.length, 1000);
    assert.equal(signalHash(t.current), s.currentSHA256);
    assert.equal(signalHash(t.voltage), s.deltaVSHA256);
    assert.equal(signalHash(t.events), s.eventsSHA256);
  }
  return data;
}

export const published = frozen('research/pilot/results/lock.json').selected.lif;
