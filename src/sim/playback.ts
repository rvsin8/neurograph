import { DT } from './circuit/build.ts';
import type { Session } from './session.ts';

/** Most wall-clock time that moves the playhead in one tick, ms. Slower frames play in slow motion, so nothing is skipped. */
const MAX_GAP = 100;
/** A longer gap is a machine that slept, not a frame, ms */
const ASLEEP = 5000;
/** Most steps computed in one tick, so a slow machine lags instead of freezing. */
export const MAX_STEPS = 600;

/**
 * Turns wall-clock time into whole simulation steps.
 *
 * There is one playhead. Behind the recorded head it replays stored states; at
 * the head it makes the session compute new ones. How wall time is sliced into
 * frames decides only when a step is computed, never what it computes.
 */
export class Playback {
  readonly session: Session;
  /** Playhead in steps, fractional while moving */
  view = 0;
  playing = false;
  /** Simulated milliseconds per wall-clock second */
  speed: number;
  /** Pause when the playhead reaches this step, once */
  stopAt: number | null = null;
  /** Wall-clock milliseconds spent playing since the last reset */
  elapsed = 0;
  /** Share of the requested speed lost over the last second or so, 0..1 */
  private lost = 0;

  constructor(session: Session, speed = 10) {
    this.session = session;
    this.speed = speed;
  }

  /** Simulated time under the playhead, ms. */
  get time(): number {
    return this.view * DT;
  }

  /** Whether the playhead is at the newest computed state. */
  get live(): boolean {
    return this.view > this.session.head - 1;
  }

  /** True when the device cannot draw or compute as fast as was asked. */
  get lagging(): boolean {
    return this.lost > 0.2;
  }

  /** Advance by a slice of wall-clock time. Returns true if the playhead moved. */
  tick(wallMs: number): boolean {
    if (!this.playing) return false;
    const wall = Math.min(Math.max(wallMs, 0), ASLEEP);
    if (wall === 0) return false;
    this.elapsed += wall;
    const asked = (wall * this.speed) / 1000 / DT;
    const due = asked * Math.min(1, MAX_GAP / wall);
    // Recorded states are there already. Only new ones take time to compute.
    const able = Math.min(due, Math.max(0, this.session.head - this.view) + MAX_STEPS);
    this.lost += (1 - able / asked - this.lost) * Math.min(1, wall / 1000);
    this.moveTo(this.view + due);
    return true;
  }

  private moveTo(target: number): void {
    let next = target;
    if (this.stopAt !== null && next >= this.stopAt) {
      next = this.stopAt;
      this.stopAt = null;
      this.playing = false;
    }
    // Summing frame times leaves rounding error, which must not cost a step.
    const need = Math.ceil(next - 1e-6) - this.session.head;
    if (need > 0) this.session.advance(Math.min(need, MAX_STEPS));
    this.view = Math.max(Math.min(next, this.session.head), this.session.tail);
  }

  /** Move by whole steps while paused, computing new ones past the head. */
  step(n: number): void {
    this.playing = false;
    const target = (n > 0 ? Math.floor(this.view + 1e-6) : Math.ceil(this.view - 1e-6)) + n;
    const need = target - this.session.head;
    if (need > 0) this.session.advance(need);
    this.view = Math.max(target, this.session.tail);
  }

  /** Compute up to `step` at once and put the playhead there. */
  skipTo(step: number): void {
    const need = step - this.session.head;
    if (need > 0) this.session.advance(need);
    this.view = Math.max(step, this.session.tail);
  }

  /** Put the playhead on a recorded state. Never computes and never invents. */
  seek(step: number): void {
    this.view = Math.min(Math.max(step, this.session.tail), this.session.head);
  }

  /**
   * Make the state under the playhead the newest one, so that whatever is done
   * next acts on what is being looked at. Returns the steps discarded.
   */
  branch(): number {
    const at = Math.round(this.view);
    const lost = this.session.head - at;
    if (lost > 0) this.session.branch(at);
    this.view = this.session.head;
    return Math.max(0, lost);
  }

  reset(): void {
    this.view = 0;
    this.elapsed = 0;
    this.lost = 0;
  }
}
