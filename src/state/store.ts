import { create } from 'zustand';
import type { Assets, GeometryDetail } from '../render/geometry/assets.ts';
import { POPULATIONS } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { defaults, EXPERIMENTS, type ExperimentId, type ReplicateRow, type Values } from '../sim/experiments.ts';
import type { Intervention } from '../sim/interventions.ts';
import { ms } from '../sim/metrics.ts';
import { Playback } from '../sim/playback.ts';
import { Session } from '../sim/session.ts';

export type Selection = { kind: 'cell'; id: number } | { kind: 'population'; pop: number };
export type Panel = 'none' | 'experiment' | 'key' | 'model';

export interface Replicates {
  status: 'idle' | 'running' | 'done' | 'failed';
  done: number;
  total: number;
  rows: ReplicateRow[];
}

const NO_REPLICATES: Replicates = { status: 'idle', done: 0, total: 0, rows: [] };

export interface LabState {
  status: 'loading' | 'ready' | 'failed';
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
  replicates: Replicates;

  selection: Selection | null;
  hover: number | null;
  isolated: boolean;
  /** Current and duration used when stimulating by hand */
  amplitude: number;
  duration: number;

  structure: boolean;
  activity: boolean;
  field: boolean;
  panel: Panel;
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

  toggleView(key: 'structure' | 'activity' | 'field'): void;
  setPanel(p: Panel): void;
  setNotice(text: string | null): void;
  setReplicates(r: Replicates): void;
  /** Called by the clock when playback stops by itself or changes liveness */
  sync(): void;
}

const planFor = (s: LabState): Intervention[] =>
  s.experiment && s.assets ? EXPERIMENTS[s.experiment].plan(s.assets.circuit, s.values[s.experiment]) : [];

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
    playback.stopAt = s.experiment ? ms(EXPERIMENTS[s.experiment].duration) : null;
    playback.playing = playing;
    set({ playing, live: true, revision: s.revision + 1, notice: null, replicates: NO_REPLICATES });
  };

  /** Act on the state under the playhead, dropping any recording after it. */
  const intervene = (make: (at: number) => Intervention): void => {
    const s = get();
    if (!s.session || !s.playback) return;
    const lost = s.playback.branch();
    s.session.apply(make(s.session.head));
    set({
      live: true,
      revision: s.revision + 1,
      notice: lost > 0 ? `Continued from ${(s.session.head * DT).toFixed(1)} ms. The ${(lost * DT).toFixed(1)} ms recorded after it were discarded.` : null,
    });
  };

  return {
    status: 'loading',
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
    values: {
      evoked: defaults(EXPERIMENTS.evoked),
      connectivity: defaults(EXPERIMENTS.connectivity),
      inhibition: defaults(EXPERIMENTS.inhibition),
    },
    replicates: NO_REPLICATES,
    selection: null,
    hover: null,
    isolated: false,
    amplitude: 400,
    duration: 10,
    structure: true,
    activity: true,
    field: true,
    panel: 'experiment',
    notice: null,

    receive(assets) {
      const s = { ...get(), assets };
      const session = new Session(assets.circuit, s.noiseSeed, planFor(s));
      const playback = new Playback(session, s.speed);
      playback.stopAt = s.experiment ? ms(EXPERIMENTS[s.experiment].duration) : null;
      set({ assets, session, playback, status: 'ready', error: null, playing: false, live: true, selection: null, hover: null, isolated: false, revision: s.revision + 1, replicates: NO_REPLICATES });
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
      set({ experiment, panel: experiment ? 'experiment' : get().panel });
      restart(false);
    },
    setValue(key, value) {
      const { experiment, values } = get();
      if (!experiment || values[experiment][key] === value) return;
      set({ values: { ...values, [experiment]: { ...values[experiment], [key]: value } } });
      restart(false);
    },
    run: () => restart(true),

    select(selection) {
      set({ selection, isolated: selection ? get().isolated : false });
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
    setPanel: (panel) => set({ panel }),
    setNotice: (notice) => set({ notice }),
    setReplicates: (replicates) => set({ replicates }),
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
