/**
 * Measures the production build in a browser. Run `npm run build` first.
 *   node scripts/measure.ts          headless, drawn on the CPU (SwiftShader)
 *   node scripts/measure.ts --gpu    in a window, on this machine's GPU
 */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, type Page } from '@playwright/test';
import { DETAIL, buildAssets, transferables } from '../src/render/geometry/assets.ts';
import { DT } from '../src/sim/circuit/build.ts';
import { Session } from '../src/sim/session.ts';

const gpu = process.argv.includes('--gpu');
const PORT = 3218;
const line = (name: string, value: string): void => console.log(`  ${name.padEnd(34)} ${value}`);

// The model, without a browser.
console.log(`\nModel (${cpus()[0].model.trim()}, one thread, Node ${process.versions.node})`);
for (const tier of ['low', 'medium', 'high'] as const) {
  const t0 = performance.now();
  const { geometry: g } = buildAssets(7, DETAIL[tier]);
  const bytes = transferables(g).reduce((s, b) => s + b.byteLength, 0);
  const triangles = g.dendrites.triangles + g.axons.triangles + g.somata.triangles;
  line(`build circuit, ${tier} detail`, `${((performance.now() - t0) / 1000).toFixed(1)} s, ${(triangles / 1000).toFixed(0)}k triangles, ${(bytes / 1e6).toFixed(1)} MB`);
}
const session = new Session(buildAssets(7, DETAIL.low).circuit, 1);
session.advance(5000);
const t0 = performance.now();
session.advance(20000);
const perStep = ((performance.now() - t0) / 20000) * 1000;
line('step, circuit + control + recording', `${perStep.toFixed(1)} us (${((DT * 1000) / perStep).toFixed(1)}x real time)`);

// What a visitor downloads.
const files: string[] = [];
const walk = (d: string): void => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk('out/_next/static');
const weigh = (end: string): string => {
  const list = files.filter((f) => f.endsWith(end));
  const raw = list.reduce((s, f) => s + statSync(f).size, 0);
  const packed = list.reduce((s, f) => s + (end === '.woff2' ? statSync(f).size : gzipSync(readFileSync(f)).length), 0);
  return `${(packed / 1000).toFixed(0)} kB compressed (${(raw / 1000).toFixed(0)} kB)`;
};
console.log('\nDownload');
line('scripts, both workers included', weigh('.js'));
line('styles', weigh('.css'));
line('fonts', weigh('.woff2'));

interface Handle {
  store: { getState(): Record<string, never> & { run(): void; pause(): void; setSpeed(v: number): void; setCircuitSeed(v: number): void; status: string; playing: boolean } };
  viewport: { drawn: number; scale: number; targets: number; renderer: { info: { memory: { geometries: number; textures: number }; render: { calls: number; triangles: number } } } };
}
declare const window: { neurograph: Handle };

const browser = await chromium.launch({
  headless: !gpu,
  args: gpu ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const server = spawn(process.execPath, ['scripts/serve.ts', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });

async function watch(name: string, width: number, height: number, dpr: number, touch: boolean): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page: Page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const script = async (): Promise<number> => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration')!.value * 1000;
  const start = performance.now();
  await page.goto(`http://localhost:${PORT}`);
  await page.locator('body[data-ready]').waitFor({ state: 'attached', timeout: 60_000 });
  const ready = performance.now() - start;
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')!;
    return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL));
  });
  console.log(`\n${name}, ${width}x${height} at ${dpr}x\n  ${renderer}`);
  line('first picture after', `${(ready / 1000).toFixed(1)} s`);

  await page.evaluate(() => window.neurograph.store.getState().run());
  await page.waitForTimeout(1500);
  const before = await script();
  const seen = await page.evaluate(async () => {
    const { viewport } = window.neurograph;
    const from = viewport.drawn;
    const gaps: number[] = [];
    let last = performance.now();
    const began = last;
    const end = last + 6000;
    while (last < end) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      gaps.push(now - last);
      last = now;
    }
    gaps.sort((a, b) => a - b);
    const { calls, triangles } = viewport.renderer.info.render;
    return { elapsed: last - began, scale: viewport.scale, targets: viewport.targets, drawn: viewport.drawn - from, median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * 0.95)], calls, triangles };
  });
  const cost = (await script()) - before;
  line('drawn frames per second', (1000 * seen.drawn / seen.elapsed).toFixed(2));
  line('frame time, playing, median / p95', `${seen.median.toFixed(1)} / ${seen.p95.toFixed(1)} ms`);
  line('resolution it settled on', `${Math.round(seen.scale * 100)}% of full, per side`);
  line('script time per drawn frame', `${(cost / seen.drawn).toFixed(2)} ms`);
  line('per frame', `${seen.calls} draw calls, ${(seen.triangles / 1000).toFixed(0)}k triangles`);
  line('render targets', `${(seen.targets / 1e6).toFixed(0)} MB`);

  await page.evaluate(() => window.neurograph.store.getState().pause());
  await page.waitForTimeout(700);
  const idle = await page.evaluate(async () => {
    const from = window.neurograph.viewport.drawn;
    await new Promise((r) => setTimeout(r, 1000));
    return window.neurograph.viewport.drawn - from;
  });
  line('frames drawn in 1 s while paused', String(idle));

  if (!touch) {
    const memory = async (): Promise<string> => {
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')!.value;
      const { geometries, textures } = await page.evaluate(() => ({ ...window.neurograph.viewport.renderer.info.memory }));
      return `${geometries} geometries, ${textures} textures, ${(heap / 1e6).toFixed(0)} MB heap`;
    };
    line('memory', await memory());
    for (const seed of [8, 9, 7]) {
      await page.evaluate((s) => window.neurograph.store.getState().setCircuitSeed(s), seed);
      await page.waitForFunction(() => window.neurograph.store.getState().status === 'ready', null, { timeout: 30_000 });
      await page.waitForTimeout(600);
    }
    line('memory after three new circuits', await memory());
  }
  await context.close();
}

try {
  // serve.ts announces readiness only from the listen callback.
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('exit', code => reject(new Error('Preview server stopped: ' + code)));
    server.stdout.once('data', () => resolve());
  });
  await watch('Desktop', 1440, 900, gpu ? 2 : 1, false);
  await watch('Phone', 390, 844, gpu ? 3 : 1, true);
} finally {
  await browser.close();
  server.kill();
}
