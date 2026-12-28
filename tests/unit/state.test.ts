import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assets } from '../../src/render/geometry/assets.ts';
import { POP_INDEX } from '../../src/sim/cells.ts';
import { replicate } from '../../src/sim/experiments.ts';
import type { BatchMessage, BatchRequest } from '../../src/sim/replicate.worker.ts';
import { Session } from '../../src/sim/session.ts';
import { batchCSV, decodeSetup, encodeSetup, runRecord } from '../../src/state/share.ts';
import { useLab, type LabActions, type LabState, type Replicates, type Sweep } from '../../src/state/store.ts';
import type { Intervention } from '../../src/sim/interventions.ts';
import { cellsOf, circuit } from './fixture.ts';

const c = circuit();
const lab = (): LabState & LabActions => useLab.getState();
const session = () => lab().session!;
const playback = () => lab().playback!;
const digest = (): string => session().test.fingerprint;

/** Play for some simulated milliseconds, the way the clock does. */
const watch = (ms: number): void => {
  for (let left = (ms / lab().speed) * 1000; left > 1e-9; left -= 16) playback().tick(Math.min(16, left));
  lab().sync();
};

beforeEach(() => {
  useLab.setState(useLab.getInitialState(), true);
  lab().receive({ circuit: c, geometry: {} } as Assets);
  lab().setSpeed(100);
});

describe('running an experiment', () => {
  it('starts paused at time zero, runs from just before the input, and stops at the end', () => {
    expect(lab()).toMatchObject({ playing: false, live: true, status: 'ready' });
    expect(playback().view).toBe(0);
    lab().run();
    expect(lab().playing).toBe(true);
    expect(playback().time).toBeCloseTo(75, 6);
    watch(400);
    expect(lab().playing).toBe(false);
    expect(playback().time).toBeCloseTo(260, 6);
  });

  it('repeats exactly after a reset, and differs with another seed', () => {
    lab().run();
    watch(400);
    const first = digest();
    lab().reset();
    expect(playback().view).toBe(0);
    expect(lab().playing).toBe(false);
    lab().run();
    watch(400);
    expect(digest()).toBe(first);
    lab().setNoiseSeed(2);
    lab().run();
    watch(400);
    expect(digest()).not.toBe(first);
  });

  it('applies parameters by starting over with them', () => {
    lab().run();
    watch(60);
    lab().setValue('amplitude', 0);
    expect(playback().view).toBe(0);
    lab().run();
    watch(400);
    expect(session().test.fingerprint).toBe(session().control.fingerprint);
  });

  it('switches between experiments and a free run', () => {
    lab().openExperiment('inhibition');
    expect(session().plan).toHaveLength(1);
    expect(session().plan[0]).toMatchObject({ kind: 'inhibition', scale: 0.25 });
    lab().openExperiment(null);
    expect(session().plan).toHaveLength(0);
    expect(playback().stopAt).toBeNull();
  });
});

describe('transport', () => {
  it('pauses, resumes and steps', () => {
    lab().openExperiment(null);
    lab().play();
    watch(20);
    lab().pause();
    const at = playback().view;
    watch(20);
    expect(playback().view).toBe(at);
    lab().step(1);
    expect(playback().view).toBe(Math.floor(at + 1e-6) + 1);
    lab().toggle();
    expect(lab().playing).toBe(true);
  });

  it('marks earlier moments as recorded and returns to the newest one', () => {
    lab().run();
    watch(400);
    lab().seek(1200);
    expect(lab().live).toBe(false);
    expect(playback().view).toBe(1200);
    lab().goLive();
    expect(lab().live).toBe(true);
    expect(playback().view).toBe(2600);
  });
});

describe('intervening', () => {
  it('stimulates the selected cell or population with the chosen current', () => {
    lab().openExperiment(null);
    lab().select({ kind: 'population', pop: POP_INDEX.L5E });
    lab().setStimulus({ amplitude: 600, duration: 20 });
    lab().stimulate();
    expect(lab().playing).toBe(true);
    expect(session().log[0]).toMatchObject({ kind: 'stimulus', amplitude: 600, duration: 200 });
    watch(40);
    const fired = c.cells.filter((q) => q.pop === POP_INDEX.L5E && session().rec.byCell[q.id].length > 0);
    expect(fired.length).toBeGreaterThan(15);
    lab().select(null);
    const before = session().log.length;
    lab().stimulate();
    expect(session().log).toHaveLength(before);
  });

  it('offers a current and a duration that make any cell fire', () => {
    const { amplitude, duration } = lab();
    const s = new Session(c, 1);
    for (const { id, label } of c.cells) {
      s.reset(1, [{ kind: 'stimulus', at: 0, duration: duration * 10, amplitude, targets: [id], arm: 'test' }]);
      s.advance((duration + 5) * 10);
      expect(s.rec.byCell[id].length, label).toBeGreaterThan(0);
    }
  });

  it('silences with a negative current', () => {
    lab().openExperiment(null);
    lab().select({ kind: 'population', pop: POP_INDEX.L23SST });
    lab().setStimulus({ amplitude: -200, duration: 500 });
    lab().stimulate();
    const from = session().head;
    watch(520);
    const { rec, ctl } = session();
    const spikes = (r: typeof rec): number => cellsOf(c, 'L23SST').reduce((n, i) => n + r.byCell[i].filter((t) => t >= from && t < from + 5000).length, 0);
    expect(spikes(ctl)).toBeGreaterThan(4);
    expect(spikes(rec)).toBeLessThan(spikes(ctl) / 4);
  });

  it('continues from the moment on screen and says what was discarded', () => {
    lab().run();
    watch(400);
    lab().seek(1500);
    lab().setConnection(0, 0);
    expect(lab().live).toBe(true);
    expect(session().head).toBe(1500);
    expect(lab().notice).toBe('Continued from 150.0 ms. The 110.0 ms recorded after it were discarded.');
    expect(session().test.synapseScale(c.connections[0].first)).toBe(0);
    lab().play();
    watch(400);
    expect(playback().time).toBeCloseTo(260, 6);
  });

  it('reaches the model for every kind of change', () => {
    lab().setPathway(POP_INDEX.L4E, POP_INDEX.L23E, 0.5);
    lab().setInhibition(0.5);
    lab().setConnection(3, 0.25);
    expect(session().test.pathway[POP_INDEX.L4E * 8 + POP_INDEX.L23E]).toBe(0.5);
    expect(session().test.inhibition).toBe(0.5);
    expect(session().test.connectionScale[3]).toBe(0.25);
    expect(session().control.inhibition).toBe(1);
    lab().reset();
    expect(session().test.inhibition).toBe(1);
    expect(session().test.connectionScale[3]).toBe(1);
  });
});

describe('selection', () => {
  it('opens the inspector, and letting go closes it', () => {
    lab().select({ kind: 'cell', id: 5 });
    lab().setIsolated(true);
    expect(lab().panel).toBe('inspect');
    lab().setPanel('key');
    expect(lab()).toMatchObject({ selection: null, isolated: false, panel: 'key' });
    lab().select({ kind: 'cell', id: 5 });
    lab().select(null);
    expect(lab()).toMatchObject({ panel: 'none', isolated: false });
  });
});

describe('links', () => {
  it('carry a set-up from one browser to another', () => {
    lab().openExperiment('connectivity');
    lab().setValue('scale', 45);
    lab().setValue('pre', POP_INDEX.L23E);
    lab().setNoiseSeed(812);
    const link = encodeSetup(lab()).toString();
    const fresh = useLab.getInitialState();
    const read = decodeSetup(new URLSearchParams(link), fresh);
    expect(read).toMatchObject({ circuitSeed: 7, noiseSeed: 812, experiment: 'connectivity' });
    expect(read.values.connectivity).toEqual(lab().values.connectivity);
  });

  it('ignore nonsense and stay inside the allowed ranges', () => {
    const fresh = useLab.getInitialState();
    const read = decodeSetup(new URLSearchParams('circuit=-4&noise=x&experiment=toString&amplitude=9e9&scale=abc'), fresh);
    expect(read).toMatchObject({ circuitSeed: 7, noiseSeed: 1, experiment: 'evoked' });
    expect(read.values.evoked.amplitude).toBe(600);
    expect(decodeSetup(new URLSearchParams('experiment=free'), fresh).experiment).toBeNull();
    const path = decodeSetup(new URLSearchParams('experiment=connectivity&pre=99&post=2'), fresh).values.connectivity;
    expect(path).toMatchObject({ pre: POP_INDEX.L4E, post: 2 });
    const cells = decodeSetup(new URLSearchParams('experiment=silencing&cells=6&current=-9000'), fresh).values.silencing;
    expect(cells).toEqual({ cells: 6, current: -200 });
  });
});

describe('batches', () => {
  const done = { status: 'done', done: 0, total: 0, rows: [] } as Replicates & Sweep;

  it('are kept only as long as they describe the set-up on screen', () => {
    lab().openExperiment('silencing');
    const put = (): void => useLab.setState({ replicates: done, sweep: done });
    const kept = (): boolean[] => [lab().replicates.status === 'done', lab().sweep.status === 'done'];
    put();
    lab().run();
    lab().reset();
    expect(kept()).toEqual([true, true]);
    // A sweep already covers other values of its own parameter.
    lab().setValue('current', -40);
    expect(kept()).toEqual([false, true]);
    put();
    lab().setValue('cells', POP_INDEX.L4PV);
    expect(kept()).toEqual([false, false]);
    put();
    lab().setNoiseSeed(9);
    expect(kept()).toEqual([false, false]);
    put();
    lab().openExperiment('evoked');
    expect(kept()).toEqual([false, false]);
  });

  it('stop when the set-up changes, and nothing they still send is shown', () => {
    const workers: { onmessage: (e: { data: BatchMessage }) => void; request?: BatchRequest; stopped: boolean }[] = [];
    class FakeWorker {
      onmessage = (): void => {};
      request?: BatchRequest;
      stopped = false;
      constructor() {
        workers.push(this);
      }
      postMessage(request: BatchRequest): void {
        this.request = request;
      }
      terminate(): void {
        this.stopped = true;
      }
    }
    vi.stubGlobal('Worker', FakeWorker);
    lab().repeat();
    const [w] = workers;
    expect(w.request).toMatchObject({ circuitSeed: 7, experiment: 'evoked', firstSeed: 1, count: 20, values: { amplitude: 320, duration: 15 } });
    w.onmessage({ data: { done: 3, total: 20 } });
    expect(lab().replicates).toMatchObject({ status: 'running', done: 3, total: 20 });

    lab().setValue('amplitude', 200);
    expect(w.stopped).toBe(true);
    expect(lab().replicates.status).toBe('idle');
    w.onmessage({ data: { rows: replicate(c, 'evoked', lab().values.evoked, 1, 2) } });
    expect(lab().replicates).toMatchObject({ status: 'idle', rows: [] });
    vi.unstubAllGlobals();
  });
  it('are saved as a table that names everything needed to repeat them', () => {
    lab().openExperiment('silencing');
    lab().setValue('cells', POP_INDEX.L23SST);
    const rows = replicate(c, 'silencing', lab().values.silencing, 1, 3);
    const [head, ...lines] = batchCSV(lab(), [{ value: -60, rows }]).trimEnd().split('\n').map((l) => l.split(','));
    expect(head).toEqual(['experiment', 'circuit_seed', 'first_noise_seed', 'runs', 'current', 'cells', 'measure', 'unit', 'control', 'test', 'difference', 'ci95_half_width', 'revision', 'release']);
    expect(lines).toHaveLength(rows.length);
    expect(lines[0].slice(0, 8)).toEqual(['silencing', '7', '1', '3', '-60', 'L23SST', 'L2/3 Martinotti', 'Hz']);
    expect(Number(lines[0][10])).toBeCloseTo(rows[0].diff, 4);
    for (const l of lines) expect(l).toHaveLength(head.length);
  });
});

describe('run record', () => {
  it('holds enough to repeat the run, spike for spike', () => {
    lab().run();
    watch(40);
    lab().setInhibition(0.4);
    lab().play();
    watch(400);
    const text = JSON.stringify(runRecord(lab()));
    const r = JSON.parse(text) as NonNullable<ReturnType<typeof runRecord>>;
    expect(r.interventions).toHaveLength(2);
    expect(r.defaultPrediction).toContain('pulse');
    // Rebuild the run from the file alone.
    const steps = (ms: number): number => Math.round(ms / r.stepMs);
    const plan = r.interventions.map(({ atMs, ...iv }) => ({ ...iv, at: steps(atMs), ...('duration' in iv ? { duration: steps(iv.duration as number) } : {}) }) as Intervention);
    const again = new Session(circuit(r.circuitSeed), r.noiseSeed, plan);
    again.advance(steps(r.simulatedMs));
    expect(again.test.fingerprint).toBe(r.fingerprint.test);
    expect(again.control.fingerprint).toBe(r.fingerprint.control);
    expect(again.rec.spikeStep).toEqual(r.spikes.test.ms.map(steps));
    expect(again.rec.spikeCell).toEqual(r.spikes.test.cell);
  });
});
