import { buildCircuit } from './circuit/build.ts';
import { replicate, sweep, type ExperimentId, type ReplicateRow, type SweepPoint, type Values } from './experiments.ts';

export interface BatchRequest {
  circuitSeed: number;
  experiment: ExperimentId;
  values: Values;
  firstSeed: number;
  count: number;
  /** Repeat the runs at a series of values of this parameter */
  sweep?: string;
}

export type BatchMessage = { done: number; total: number } | { rows: ReplicateRow[] | SweepPoint[] };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<BatchRequest>) => {
  const { circuitSeed, experiment, values, firstSeed, count, sweep: key } = e.data;
  const send = (m: BatchMessage): void => scope.postMessage(m);
  const circuit = buildCircuit(circuitSeed);
  send({
    rows: key
      ? sweep(circuit, experiment, values, key, firstSeed, count, (done, total) => send({ done, total }))
      : replicate(circuit, experiment, values, firstSeed, count, (done) => send({ done, total: count })),
  });
};
