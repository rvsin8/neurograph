import { beforeEach, describe, expect, it } from 'vitest';
import type { Assets } from '../../src/render/geometry/assets.ts';
import { POP_INDEX } from '../../src/sim/cells.ts';
import { Session } from '../../src/sim/session.ts';
import { decodeSetup, encodeSetup, runRecord } from '../../src/state/share.ts';
import { useLab, type LabActions, type LabState } from '../../src/state/store.ts';
import type { Intervention } from '../../src/sim/interventions.ts';
import { circuit } from './fixture.ts';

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
