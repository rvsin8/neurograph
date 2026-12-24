/** Everything a user can do to a running circuit, as plain data. */
export type Arm = 'test' | 'both';

export type Intervention =
  /** Inject a constant current into a set of cells */
  | { kind: 'stimulus'; at: number; duration: number; amplitude: number; targets: number[]; arm: Arm }
  /** Scale every synapse from one population to another */
  | { kind: 'pathway'; at: number; pre: number; post: number; scale: number; arm: Arm }
  /** Scale one connection between two cells */
  | { kind: 'connection'; at: number; connection: number; scale: number; arm: Arm }
  /** Scale all inhibitory (GABA-A) conductances */
  | { kind: 'inhibition'; at: number; scale: number; arm: Arm };

export interface Stimulus {
  start: number;
  end: number;
  amplitude: number;
  targets: number[];
}
