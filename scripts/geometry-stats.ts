import { DETAIL, buildAssets } from '../src/render/geometry/assets.ts';
for (const k of ['low', 'medium', 'high'] as const) {
  const t = performance.now();
  const { geometry: g } = buildAssets(7, DETAIL[k]);
  const f = (n: number): string => `${(n / 1000).toFixed(0)}k`;
  const mb = [g.dendrites, g.axons, g.somata].flatMap((m) => Object.values(m)).reduce((s, v) => s + (ArrayBuffer.isView(v) ? v.byteLength : 0), 0) / 1e6;
  console.log(`${k.padEnd(7)} ${(performance.now() - t).toFixed(0)} ms  dendrites ${f(g.dendrites.vertices)}v ${f(g.dendrites.triangles)}t  axons ${f(g.axons.vertices)}v ${f(g.axons.triangles)}t  somata ${f(g.somata.vertices)}v ${f(g.somata.triangles)}t  ${mb.toFixed(1)} MB`);
}
