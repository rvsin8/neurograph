import { buildCircuit } from './circuit/build.ts';
import { replicate, type ExperimentId, type ReplicateRow, type Values } from './experiments.ts';

export interface ReplicateRequest {
  circuitSeed: number;
  experiment: ExperimentId;
  values: Values;
  firstSeed: number;
  count: number;
}

export type ReplicateMessage = { done: number } | { rows: ReplicateRow[] };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<ReplicateRequest>) => {
  const { circuitSeed, experiment, values, firstSeed, count } = e.data;
  const send = (m: ReplicateMessage): void => scope.postMessage(m);
  send({ rows: replicate(buildCircuit(circuitSeed), experiment, values, firstSeed, count, (done) => send({ done })) });
};
