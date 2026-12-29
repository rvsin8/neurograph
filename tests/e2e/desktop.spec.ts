import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { buildCircuit } from '../../src/sim/circuit/build.ts';
import { EXPERIMENTS, defaults } from '../../src/sim/experiments.ts';
import { Session } from '../../src/sim/session.ts';
import { expect, litShare, open, overlap, read, test, type Box } from './lab.ts';

const time = (): string => window.document.querySelector('.clock-time')!.textContent!;

test('loads without errors, draws the circuit, and leaves the view to it', async ({ page }) => {
  await open(page);
  const icon = await page.locator('link[rel="icon"]').getAttribute('href');
  expect((await page.request.get(icon!)).headers()['content-type']).toBe('image/svg+xml');
  await expect(page.getByRole('heading', { name: 'NeuroGraph' })).toBeVisible();
  await expect(page.locator('.identity')).toContainText('94 cells, 1,614 synapses');
  // The scene is there, and it is not a blank or blown-out canvas.
  const lit = await litShare(page, { x: 460, y: 70, width: 940, height: 580 });
  expect(lit).toBeGreaterThan(0.08);
  expect(lit).toBeLessThan(0.8);
  // Nothing scrolls, and the main blocks do not run into each other.
  expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
  const box = async (s: string): Promise<Box> => (await page.locator(s).boundingBox())!;
  const [identity, menu, setup, dock] = [await box('.identity'), await box('.menu'), await box('.setup'), await box('.dock')];
  for (const [a, b] of [[identity, menu], [identity, setup], [setup, dock], [menu, dock]]) expect(overlap(a, b)).toBeLessThanOrEqual(0);
  expect(setup.width * setup.height + dock.width * dock.height).toBeLessThan(1440 * 900 * 0.42);
});

test('runs the evoked response and reports what was measured', async ({ page }) => {
  await open(page);
  await read(page, ({ store }) => store.getState().setSpeed(400));
  await page.getByRole('button', { name: 'Run experiment' }).click();
  await expect(page.getByText(/Half of layer 4 had fired/)).toBeVisible();
  await expect(page.locator('.clock-time')).toHaveText('260.0');
  const table = page.getByRole('table', { name: /Mean rate per cell/ });
  await expect(table.getByRole('row')).toHaveCount(4);

  // The browser shows what the engine gives when it runs here, without a browser.
  const { evoked } = EXPERIMENTS;
  const circuit = buildCircuit(7);
  const here = new Session(circuit, 1, evoked.plan(circuit, defaults(evoked)));
  here.advance(evoked.duration * 10);
  for (const { label, cells } of evoked.table(here).rows) {
    await expect(table).toContainText(`Layer ${label.split(' ')[0].slice(1)}${cells.map((x) => (x as number).toFixed(1)).join('')} ms`);
  }
  const digest = await read(page, ({ store }) => store.getState().session!.test.fingerprint);
  expect(digest).toBe(here.test.fingerprint);
  // Ask the second run itself. Until the next frame is drawn, the clock on screen still shows the end of the first.
  const run = (): Promise<number[]> => read(page, ({ store }) => [store.getState().revision, store.getState().session!.head]);
  const [first] = await run();
  await page.getByRole('button', { name: 'Run again' }).click();
  await expect.poll(run).toEqual([first + 1, evoked.duration * 10]);
  expect(await read(page, ({ store }) => store.getState().session!.test.fingerprint)).toBe(digest);

  await page.getByRole('button', { name: 'Repeat with 20 noise seeds' }).click();
  await expect(page.getByRole('table', { name: /20 paired runs/ })).toContainText(/Layer 2\/3|L2\/3/);
});

test('switches experiments, and their controls change the model', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Connectivity' }).click();
  await expect(page.getByRole('heading', { name: /Which pathway/ })).toBeVisible();
  await expect(page.getByText(/111 connections, cut/)).toBeVisible();
  await page.getByRole('button', { name: /^L2\/3 pyramidal to L5 pyramidal/ }).click();
  const plan = await read(page, ({ store }) => store.getState().session!.plan.map((i) => ({ ...i })));
  expect(plan[0]).toMatchObject({ kind: 'pathway', pre: 0, post: 5, scale: 0 });
  await page.getByRole('slider', { name: 'Pathway strength' }).press('ArrowRight');
  expect(await read(page, ({ store }) => store.getState().values.connectivity.scale)).toBe(5);

  await page.getByRole('tab', { name: 'Inhibition' }).click();
  await expect(page.getByRole('heading', { name: 'What does inhibition hold in check?' })).toBeVisible();
  await page.getByText('Method and limits').click();
  await expect(page.getByText(/GABA-B/)).toBeVisible();
  await page.getByRole('tab', { name: 'Free run' }).click();
  expect(await read(page, ({ store }) => store.getState().session!.plan.length)).toBe(0);
});

test('silences one type of cell and sets the effect beside a recording', async ({ page }) => {
  await open(page, '?experiment=silencing');
  await page.getByRole('button', { name: 'L4 spiny stellate, 24 cells' }).click();
  await expect(page.getByText('No published experiment to compare with was found')).toBeVisible();
  await page.getByRole('button', { name: 'L2/3 Martinotti, 4 cells' }).click();
  await expect(page.getByRole('link', { name: 'Xu et al. 2013' })).toHaveAttribute('href', /^https:/);
  const published = page.getByRole('table', { name: /Xu et al\. 2013/ });
  await expect(published.getByRole('row', { name: /Recorded/ })).toContainText('−88%');
  await page.getByRole('button', { name: 'Match the recorded dose' }).click();
  const [plan, labels] = await read(page, ({ store }) => {
    const s = store.getState().session!;
    const iv = s.plan[0] as { amplitude: number; targets: number[] };
    return [iv.amplitude, iv.targets.map((i) => s.circuit.cells[i].label)] as const;
  });
  expect(plan).toBe(-52);
  expect(labels).toEqual(['L23SST-01', 'L23SST-02', 'L23SST-03', 'L23SST-04']);

  await read(page, ({ store }) => store.getState().setSpeed(1000));
  await page.getByRole('button', { name: 'Run experiment' }).click();
  await expect(page.getByText(/L2\/3 Martinotti cells fired at 0\.0\sHz instead of/)).toBeVisible();
  await page.getByRole('button', { name: 'Repeat with 20 noise seeds' }).click();
  await expect(published.getByRole('row', { name: /Model/ })).toContainText('−90%');
  await expect(page.getByText('The model changes in the same direction, but by a different amount.')).toBeVisible();
  // Another dose is another experiment: what was measured no longer applies.
  await page.getByRole('slider', { name: 'Current', exact: true }).press('ArrowRight');
  await expect(published.getByRole('row', { name: /Model/ })).not.toContainText('%');
});

test('sweeps a parameter and saves the numbers', async ({ page }) => {
  await open(page, '?experiment=inhibition');
  await read(page, ({ store }) => store.getState().setSpeed(1000));
  await page.getByRole('button', { name: 'Run experiment' }).click();
  await page.getByRole('button', { name: 'Sweep the inhibition' }).click();
  const chart = page.locator('.sweep');
  await expect(chart).toContainText('Difference from control at 25%');
  // Read another value with the keyboard.
  const at = page.getByRole('slider', { name: 'Inhibition to read the results at' });
  await at.press('End');
  await expect(chart).toContainText('at 200%');
  await expect(at).toHaveAttribute('aria-valuetext', /200%: Excitatory −/);
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the sweep (CSV)' }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe('neurograph-inhibition-sweep-circuit7-noise1.csv');
  const lines = (await readFile(await file.path(), 'utf8')).trimEnd().split('\n');
  expect(lines).toHaveLength(1 + 9 * 4);
  expect(lines[0]).toMatch(/^experiment,circuit_seed,first_noise_seed,runs,scale,measure/);
  // Unchanged inhibition changes nothing.
  for (const l of lines.filter((q) => q.split(',')[4] === '100')) expect(l.split(',')[9]).toBe('0');
});

test('says how the model compares with recordings', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Model' }).click();
  await page.getByText(/^All \d+ comparisons$/).click();
  const { rows } = JSON.parse(await readFile('docs/validation/recordings.json', 'utf8')) as { rows: { verdict: string }[] };
  const agree = rows.filter((r) => r.verdict === 'agrees').length;
  await expect(page.getByText(`${agree} of ${rows.length} measurements agree`)).toBeVisible();
  await expect(page.getByRole('img', { name: 'Inside the published range' })).toHaveCount(agree);
  const [table, panel] = [(await page.locator('.comparisons').boundingBox())!, (await page.locator('.side').boundingBox())!];
  expect(table.x + table.width).toBeLessThanOrEqual(panel.x + panel.width);
  await page.getByText("Does a fit transfer to other cells?").click();
  await page.getByRole('combobox', { name: 'Allen specimen' }).selectOption("2");
  await expect(page.getByRole("table", { name: "Spike counts per pulse" }).getByRole("row")).toHaveCount(18);
  await page.getByText("Can spikes identify an input after damage?").click();
  await page.getByRole('combobox', { name: 'Wiring', exact: true }).selectOption("9");
  await expect(page.getByRole("table", { name: "Held-out classification accuracy" })).toContainText("50.0%");
});

test('keeps the run button in reach and brings the outcome into view', async ({ page }) => {
  // A laptop window, too short for the whole panel.
  await page.setViewportSize({ width: 1440, height: 780 });
  await open(page, '?experiment=connectivity');
  const start = page.getByRole('button', { name: 'Run experiment' });
  await expect(start).toBeInViewport({ ratio: 1 });
  // Nothing of the panel shows through beside or below the held button.
  await expect(page.locator('.run-row[data-pinned]')).toBeVisible();
  const row = (await page.locator('.run-row').boundingBox())!;
  const on = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [row.x + row.width - 12, row.y + row.height / 2]);
  expect(on).toBe('run-row');

  await read(page, ({ store }) => store.getState().setSpeed(500));
  await start.click();
  await expect(page.getByText(/connections cut, L2\/3 pyramidal cells fired at/)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('row', { name: /^All inhibitory/ })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.run-row[data-pinned]')).toHaveCount(0);
  // The panel fades out over its last 30 pixels. What it brings into view stays clear of that.
  const clear = (block: string): Promise<number> =>
    page.locator(block).evaluate((el) => el.closest('.scroller')!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom);
  await expect.poll(() => clear('.outcome')).toBeGreaterThan(29);
  await page.getByRole('button', { name: 'Repeat with 20 noise seeds' }).click();
  await expect(page.getByRole('table', { name: /20 paired runs/ })).toBeVisible();
  await expect.poll(() => clear('.replicates')).toBeGreaterThan(29);
});

test('orbits, zooms and returns to the overview', async ({ page }) => {
  await open(page);
  const pose = () => read(page, ({ viewport: v }) => [v.controls!.azimuthAngle, v.controls!.distance]);
  const [yaw, distance] = await pose();
  await page.mouse.move(900, 360);
  await page.mouse.down();
  await page.mouse.move(1040, 380, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await pose())[0] - yaw)).toBeGreaterThan(0.1);
  // A drag is not a click: nothing may be selected by it.
  expect(await read(page, ({ store }) => store.getState().selection)).toBeNull();
  await page.mouse.wheel(0, -600);
  await expect.poll(async () => (await pose())[1]).toBeLessThan(distance * 0.95);
  await page.keyboard.press('0');
  await expect.poll(async () => Math.abs((await pose())[1] - distance)).toBeLessThan(1);
  await expect.poll(async () => Math.abs((await pose())[0] - yaw)).toBeLessThan(0.01);
});

test('inspects a cell clicked in the scene, then acts on it', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Free run' }).click();
  // Ask the scene where a cell body is drawn, then click there.
  const at = await page.evaluate(() => {
    const { store, viewport } = (window as never as { neurograph: { store: { getState(): never }; viewport: never } }).neurograph as never as {
      store: { getState(): { assets: { circuit: { cells: { label: string; soma: { x: number; y: number; z: number } }[] } } } };
      viewport: { camera: { matrixWorldInverse: { elements: number[] }; projectionMatrix: { elements: number[] } } };
    };
    const { soma } = store.getState().assets.circuit.cells.find((c) => c.label === 'L5E-09')!;
    const mul = (e: number[], [x, y, z, w]: number[]) => [0, 1, 2, 3].map((r) => e[r] * x + e[r + 4] * y + e[r + 8] * z + e[r + 12] * w);
    const p = mul(viewport.camera.projectionMatrix.elements, mul(viewport.camera.matrixWorldInverse.elements, [soma.x, soma.y, soma.z, 1]));
    return { x: ((p[0] / p[3]) * 0.5 + 0.5) * innerWidth, y: (0.5 - (p[1] / p[3]) * 0.5) * innerHeight };
  });
  await page.mouse.click(at.x, at.y);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByRole('heading', { name: 'L5E-09' })).toBeVisible();
  await expect(inspector).toContainText('L5 pyramidal, excitatory');

  await read(page, ({ store }) => store.getState().setSpeed(100));
  await inspector.getByRole('button', { name: 'Stimulate this cell' }).click();
  const id = await read(page, ({ store }) => (store.getState().selection as { id: number }).id);
  await expect.poll(() => read(page, ({ store }) => store.getState().session!.rec.byCell[(store.getState().selection as { id: number }).id].length)).toBeGreaterThan(0);
  expect(await read(page, ({ store }) => store.getState().session!.log[0])).toMatchObject({ kind: 'stimulus', targets: [id], amplitude: 500, duration: 200 });
  await page.getByRole('button', { name: 'Pause' }).click();

  await inspector.getByText('Show only connected cells').click();
  expect(await read(page, ({ store }) => store.getState().isolated)).toBe(true);
  await inspector.getByText(/^Inputs from \d+ cells$/).click();
  await inspector.getByRole('button', { name: /^Cut connection from/ }).first().click();
  expect(await read(page, ({ store }) => [...store.getState().session!.test.connectionScale].filter((s) => s === 0).length)).toBe(1);
  await inspector.getByRole('button', { name: /^Restore connection from/ }).first().click();
  expect(await read(page, ({ store }) => [...store.getState().session!.test.connectionScale].filter((s) => s !== 1).length)).toBe(0);

  await inspector.getByRole('button', { name: /^Close/ }).click();
  await expect(inspector).toBeHidden();
  expect(await read(page, ({ store }) => store.getState().selection)).toBeNull();
});

test('finds cells and populations by name', async ({ page }) => {
  await open(page);
  await page.keyboard.press('/');
  const field = page.getByRole('combobox', { name: /Cell identifier/ });
  await expect(field).toBeFocused();
  await field.fill('l23pv-02');
  await expect(page.getByRole('option')).toHaveCount(1);
  await field.press('Enter');
  await expect(page.getByRole('heading', { name: 'L23PV-02' })).toBeVisible();
  await page.getByRole('button', { name: 'Find a cell' }).click();
  await field.fill('layer 5 population');
  await page.getByRole('option').first().click();
  await expect(page.getByRole('heading', { name: 'L5 pyramidal' })).toBeVisible();
  expect(await read(page, ({ store }) => store.getState().selection)).toEqual({ kind: 'population', pop: 5 });
  await page.getByText("Population activity and wiring").click();
  const maps = page.getByRole("region", { name: "Population maps" });
  const path = maps.getByRole("button", { name: /^L5 pyramidal → L4 spiny stellate,/ });
  await path.click();
  await expect(path).toHaveAttribute("aria-pressed", "true");
  await maps.getByRole("button", { name: "Inspect L4 spiny stellate" }).click();
  await expect(page.getByRole("heading", { name: "L4 spiny stellate" })).toBeVisible();
});

test('pauses, steps and scrubs through recorded states only', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => Number(await page.evaluate(time))).toBeGreaterThan(4);
  await page.getByRole('button', { name: 'Pause' }).click();
  const head = await read(page, ({ store }) => store.getState().session!.head);
  await page.waitForTimeout(250);
  expect(await read(page, ({ store }) => store.getState().session!.head)).toBe(head);

  await page.getByRole('button', { name: /^Advance one/ }).click();
  expect(await read(page, ({ store }) => store.getState().session!.head)).toBeLessThanOrEqual(head + 1);

  const playhead = page.getByRole('slider', { name: 'Playhead' });
  await playhead.focus();
  await playhead.press('Home');
  await expect(page.locator('.clock-time')).toHaveText('0.0');
  await expect(page.locator('.status')).toContainText('Recorded state at 0.0 ms');
  expect(await read(page, ({ store }) => store.getState().session!.head)).toBeGreaterThanOrEqual(head);
  await page.getByRole('button', { name: 'Go to newest state' }).click();
  expect(await read(page, ({ store }) => store.getState().live)).toBe(true);
});

test('view switches change what is drawn, and the key explains it', async ({ page }) => {
  await open(page);
  await read(page, ({ store }) => {
    store.getState().playback!.skipTo(1180);
    store.getState().sync();
  });
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'View' }).click();
  const scene = { x: 420, y: 80, width: 600, height: 560 };
  const before = await litShare(page, scene);
  await page.getByRole('switch', { name: 'Activity' }).locator('..').click();
  await expect.poll(() => litShare(page, scene)).toBeLessThan(before * 0.9);
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Key' }).click();
  await expect(page.getByText('Everything that glows is a number from the simulation.')).toBeVisible();
});

test('a link restores the whole set-up', async ({ page }) => {
  await open(page, '?circuit=7&noise=41&experiment=inhibition&scale=60');
  await expect(page.getByRole('tab', { name: 'Inhibition' })).toHaveAttribute('aria-selected', 'true');
  expect(await read(page, ({ store }) => [store.getState().noiseSeed, store.getState().session!.plan[0]])).toMatchObject([41, { kind: 'inhibition', scale: 0.6 }]);
});

test('saves the run and the morphology as files that can be read back', async ({ page }) => {
  const saved = async (button: Locator): Promise<{ name: string; text: string }> => {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
  };
  await open(page);
  await read(page, ({ store }) => {
    store.getState().playback!.skipTo(1500);
    store.getState().sync();
  });
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Simulation' }).click();
  const run = await saved(page.getByRole('button', { name: 'Download this run (JSON)' }));
  expect(run.name).toBe('neurograph-evoked-circuit7-noise1.json');
  const record = JSON.parse(run.text);
  expect(record).toMatchObject({ format: 'neurograph-run-1', circuitSeed: 7, noiseSeed: 1, simulatedMs: 150 });
  expect(record.fingerprint.test).toBe(await read(page, ({ store }) => store.getState().session!.test.fingerprint));
  expect(record.spikes.test.cell).toEqual(await read(page, ({ store }) => store.getState().session!.rec.spikeCell));

  await read(page, ({ store }) => store.getState().select({ kind: 'cell', id: 3 }));
  await page.getByText('Anatomy', { exact: true }).click();
  const shape = await saved(page.getByRole('button', { name: 'Download morphology (SWC)' }));
  expect(shape.name).toBe('L23E-04.swc');
  const rows = shape.text.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' ').map(Number));
  expect(rows.length).toBeGreaterThan(500);
  expect(rows.every(([id, , , , , , parent], i) => id === i + 1 && parent < id)).toBe(true);
});

test('fits every window size, with the scene never squeezed out', async ({ page }) => {
  await open(page);
  await read(page, ({ store }) => store.getState().select({ kind: 'cell', id: 3 }));
  for (const [width, height] of [[1920, 1080], [1280, 720], [1024, 768], [900, 700]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.side')).toBeVisible();
    // Below 1180 px React unmounts the left panel after the media-query change.
    // The right panel can already fit before this has happened.
    if (width < 1180) await expect(page.locator('.setup .scroller')).toHaveCount(0);
    // Polled, because media queries settle a frame after the window has changed.
    const wide = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.dock *, .menu *, .side, .setup')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.className || e.tagName));
    await expect.poll(wide, { message: `${width} px` }).toEqual([]);
    const free = await page.evaluate(() => document.querySelector('.side')!.getBoundingClientRect().left - (document.querySelector('.setup .scroller')?.getBoundingClientRect().right ?? 0));
    expect(free, `${width} px`).toBeGreaterThan(480);
  }
});

test('exports a clipped structural section without altering circuit state', async ({ page }) => {
  await open(page);
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'View' }).click();
  await page.getByText('Optical section').click();
  const before = await read(page, ({ store }) => store.getState().session!.test.fingerprint);
  await page.getByRole('slider', { name: 'Section centre' }).press('ArrowRight');
  await expect(page.getByRole('img', { name: /Structural section from -15 to 25/ })).toBeVisible();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save section as SVG' }).click();
  const svg = await readFile(await (await file).path(), 'utf8');
  expect(svg).toContain('z = -15 to 25 µm');
  expect(svg).toContain('<circle');
  expect(svg).not.toMatch(/NaN|undefined/);
  expect(await read(page, ({ store }) => store.getState().session!.test.fingerprint)).toBe(before);
});
