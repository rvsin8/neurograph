import { create } from 'zustand';
import type { Assets, GeometryDetail } from '../render/geometry/assets.ts';
import { POPULATIONS } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { defaults, EXPERIMENT_ORDER, EXPERIMENTS, type ExperimentId, type ReplicateRow, type SweepPoint, type Values } from '../sim/experiments.ts';
import type { Intervention } from '../sim/interventions.ts';
import { ms } from '../sim/metrics.ts';
import { Playback } from '../sim/playback.ts';
import { Session } from '../sim/session.ts';
import { startBatch, stopBatch } from './batches.ts';

export type Selection = { kind: 'cell'; id: number } | { kind: 'population'; pop: number };
/** The panel on the right-hand side */
export type Panel = 'none' | 'inspect' | 'simulation' | 'display' | 'key' | 'model';

/** A batch of runs computed in the background, and what came of it. */
export interface Batch<T> {
  status: 'idle' | 'running' | 'done' | 'failed';
  done: number;
  total: number;
  rows: T[];
}
export type Replicates = Batch<ReplicateRow>;
export type Sweep = Batch<SweepPoint>;

/** Runs behind a mean with its confidence interval, and behind each point of a sweep */
export const REPEATS = 20;
export const SWEEP_REPEATS = 10;

const NOTHING_YET: Batch<never> = { status: 'idle', done: 0, total: 0, rows: [] };

export interface LabState {
  status: 'loading' | 'ready' | 'failed';
  /** Which build step the worker is on while loading */
  stage: number;
  error: string | null;
  assets: Assets | null;
  session: Session | null;
  playback: Playback | null;
  /** Bumped whenever the session changes in a way the clock does not show */
  revision: number;

  circuitSeed: number;
  noiseSeed: number;
  playing: boolean;
  speed: number;
  /** False while an earlier, recorded moment is on screen */
  live: boolean;

  experiment: ExperimentId | null;
  values: Record<ExperimentId, Values>;
  /** The set-up on screen, repeated with other noise */
  replicates: Replicates;
  /** The same, at a series of values of its first parameter */
  sweep: Sweep;

  selection: Selection | null;
  hover: number | null;
  isolated: boolean;
  /** Current and duration used when stimulating by hand */
  amplitude: number;
  duration: number;

  structure: boolean;
  activity: boolean;
  field: boolean;
  /** Depth ruler and scale bar in the scene */
  labels: boolean;
  /** Draw the control circuit in the plots */
  compare: boolean;
  timeline: 'spikes' | 'rates';
  panel: Panel;
  /** Whether the experiment panel is unfolded */
  setup: boolean;
  notice: string | null;
}

export interface LabActions {
  receive(assets: Assets): void;
  fail(message: string): void;

  play(): void;
  pause(): void;
  toggle(): void;
  step(n: number): void;
  seek(step: number): void;
  goLive(): void;
  setSpeed(speed: number): void;
  reset(): void;
  setNoiseSeed(seed: number): void;
  setCircuitSeed(seed: number): void;

  openExperiment(id: ExperimentId | null): void;
  setValue(key: string, value: number): void;
  run(): void;

  select(s: Selection | null): void;
  setHover(id: number | null): void;
  setIsolated(on: boolean): void;
  setStimulus(v: { amplitude?: number; duration?: number }): void;
  stimulate(): void;
  setPathway(pre: number, post: number, scale: number): void;
  setConnection(connection: number, scale: number): void;
  setInhibition(scale: number): void;

  toggleView(key: 'structure' | 'activity' | 'field' | 'labels' | 'compare'): void;
  setTimeline(mode: 'spikes' | 'rates'): void;
  setPanel(p: Panel): void;
  setSetup(open: boolean): void;
  setNotice(text: string | null): void;
  /** Repeat the set-up on screen with other noise, in the background */
  repeat(): void;
  /** Do the same at a series of values of the first parameter */
  sweepParameter(): void;
  /** Called by the clock when playback stops by itself or changes liveness */
  sync(): void;
}

const planFor = (s: LabState): Intervention[] =>
  s.experiment && s.assets ? EXPERIMENTS[s.experiment].plan(s.assets.circuit, s.values[s.experiment]) : [];

/** Step at which a run of the current experiment pauses by itself. */
const endOf = (s: LabState): number | null => (s.experiment ? ms(EXPERIMENTS[s.experiment].duration) : null);

/** Baseline left to watch before an experiment acts, ms. The rest is computed at once. */
const LEAD_IN = 25;

const targetsOf = (s: LabState): number[] => {
  if (!s.selection || !s.assets) return [];
  if (s.selection.kind === 'cell') return [s.selection.id];
  const { pop } = s.selection;
  return s.assets.circuit.cells.filter((c) => c.pop === pop).map((c) => c.id);
};

export const useLab = create<LabState & LabActions>()((set, get) => {
  /** Return to time zero with the current experiment, seed and parameters. */
  const restart = (playing: boolean): void => {
    const s = get();
    const { session, playback } = s;
    if (!session || !playback) return;
    session.reset(s.noiseSeed, planFor(s));
    playback.reset();
    playback.stopAt = endOf(s);
    playback.playing = playing;
    set({ playing, live: true, revision: s.revision + 1, notice: null });
  };

  /** Results of earlier batches describe a set-up that is about to change. */
  const forget = (keepSweep = false): void => {
    stopBatch('replicates');
    set({ replicates: NOTHING_YET });
    if (keepSweep) return;
    stopBatch('sweep');
    set({ sweep: NOTHING_YET });
  };

  /** Act on the state under the playhead, dropping any recording after it. */
  const intervene = (make: (at: number) => Intervention): void => {
    const s = get();
    if (!s.session || !s.playback) return;
    const lost = s.playback.branch();
    s.session.apply(make(s.session.head));
    const end = endOf(s);
    s.playback.stopAt = end !== null && s.session.head < end ? end : null;
    set({
      live: true,
      revision: s.revision + 1,
      notice: lost > 0 ? `Continued from ${(s.session.head * DT).toFixed(1)} ms. The ${(lost * DT).toFixed(1)} ms recorded after it were discarded.` : null,
    });
  };

  return {
    status: 'loading',
    stage: 0,
    error: null,
    assets: null,
    session: null,
    playback: null,
    revision: 0,
    circuitSeed: 7,
    noiseSeed: 1,
    playing: false,
    speed: 10,
    live: true,
    experiment: 'evoked',
    values: Object.fromEntries(EXPERIMENT_ORDER.map((id) => [id, defaults(EXPERIMENTS[id])])) as Record<ExperimentId, Values>,
    replicates: NOTHING_YET,
    sweep: NOTHING_YET,
    selection: null,
    hover: null,
    isolated: false,
    // Enough for a spike in every cell. Layer 5 pyramidal cells need the longest.
    amplitude: 500,
    duration: 20,
    structure: true,
    activity: true,
    field: true,
    labels: true,
    compare: true,
    timeline: 'spikes',
    panel: 'none',
    setup: true,
    notice: null,

    receive(assets) {
      forget();
      const s = { ...get(), assets };
      const session = new Session(assets.circuit, s.noiseSeed, planFor(s));
      const playback = new Playback(session, s.speed);
      playback.stopAt = endOf(s);
      set({ assets, session, playback, status: 'ready', error: null, playing: false, live: true, selection: null, hover: null, isolated: false, panel: s.panel === 'inspect' ? 'none' : s.panel, revision: s.revision + 1 });
    },
    fail: (error) => set({ status: 'failed', error }),

    play() {
      const { playback } = get();
      if (!playback) return;
      playback.playing = true;
      set({ playing: true, notice: null });
    },
    pause() {
      const { playback } = get();
      if (!playback) return;
      playback.playing = false;
      set({ playing: false });
    },
    toggle() {
      if (get().playing) get().pause();
      else get().play();
    },
    step(n) {
      get().playback?.step(n);
      get().sync();
    },
    seek(step) {
      const { playback } = get();
      if (!playback) return;
      playback.playing = false;
      playback.seek(step);
      get().sync();
    },
    goLive() {
      const { playback, session } = get();
      if (!playback || !session) return;
      playback.seek(session.head);
      get().sync();
    },
    setSpeed(speed) {
      const { playback } = get();
      if (playback) playback.speed = speed;
      set({ speed });
    },
    reset: () => restart(false),
    setNoiseSeed(noiseSeed) {
      if (noiseSeed !== get().noiseSeed) forget();
      set({ noiseSeed });
      restart(get().playing);
    },
    setCircuitSeed(circuitSeed) {
      if (circuitSeed === get().circuitSeed) return;
      const { playback } = get();
      if (playback) playback.playing = false;
      set({ circuitSeed, status: 'loading', playing: false });
    },

    openExperiment(experiment) {
      if (experiment !== get().experiment) forget();
      set({ experiment, setup: true });
      restart(false);
    },
    setValue(key, value) {
      const { experiment, values } = get();
      if (!experiment || values[experiment][key] === value) return;
      // A sweep covers every value of its own parameter.
      forget(key === EXPERIMENTS[experiment].params[0].key);
      set({ values: { ...values, [experiment]: { ...values[experiment], [key]: value } } });
      restart(false);
    },
    run() {
      restart(true);
      const { experiment, playback } = get();
      if (!experiment || !playback) return;
      // The quiet baseline is simulated and recorded in one go, so the run
      // opens shortly before something happens. It can be scrubbed like the rest.
      playback.skipTo(ms(EXPERIMENTS[experiment].onset - LEAD_IN));
    },

    select(selection) {
      const { isolated, panel } = get();
      set({ selection, isolated: selection ? isolated : false, panel: selection ? 'inspect' : panel === 'inspect' ? 'none' : panel });
    },
    setHover(hover) {
      if (hover !== get().hover) set({ hover });
    },
    setIsolated: (isolated) => set({ isolated }),
    setStimulus: (v) => set(v),
    stimulate() {
      const s = get();
      const targets = targetsOf(s);
      if (targets.length === 0) return;
      intervene((at) => ({ kind: 'stimulus', at, duration: ms(s.duration), amplitude: s.amplitude, targets, arm: 'test' }));
      get().play();
    },
    setPathway: (pre, post, scale) => intervene((at) => ({ kind: 'pathway', at, pre, post, scale, arm: 'test' })),
    setConnection: (connection, scale) => intervene((at) => ({ kind: 'connection', at, connection, scale, arm: 'test' })),
    setInhibition: (scale) => intervene((at) => ({ kind: 'inhibition', at, scale, arm: 'test' })),

    toggleView: (key) => set({ [key]: !get()[key] } as Partial<LabState>),
    setTimeline: (timeline) => set({ timeline }),
    setPanel(panel) {
      // Leaving the inspector means letting go of what was inspected.
      if (get().panel === 'inspect' && panel !== 'inspect') set({ selection: null, isolated: false });
      set({ panel });
    },
    setSetup: (setup) => set({ setup }),
    setNotice: (notice) => set({ notice }),
    repeat() {
      const s = get();
      if (!s.experiment) return;
      startBatch<ReplicateRow>('replicates', { circuitSeed: s.circuitSeed, experiment: s.experiment, values: s.values[s.experiment], firstSeed: s.noiseSeed, count: REPEATS }, (replicates) => set({ replicates }));
    },
    sweepParameter() {
      const s = get();
      if (!s.experiment) return;
      startBatch<SweepPoint>(
        'sweep',
        { circuitSeed: s.circuitSeed, experiment: s.experiment, values: s.values[s.experiment], firstSeed: s.noiseSeed, count: SWEEP_REPEATS, sweep: EXPERIMENTS[s.experiment].params[0].key },
        (sweep) => set({ sweep }),
      );
    },
    sync() {
      const { playback, playing, live } = get();
      if (!playback) return;
      if (playback.playing !== playing || playback.live !== live) set({ playing: playback.playing, live: playback.live });
    },
  };
});

/** Name of the current selection, for headings and announcements. */
export function selectionName(s: Pick<LabState, 'selection' | 'assets'>): string {
  if (!s.selection) return '';
  if (s.selection.kind === 'population') return POPULATIONS[s.selection.pop].name;
  return s.assets?.circuit.cells[s.selection.id].label ?? '';
}

export type { GeometryDetail };
