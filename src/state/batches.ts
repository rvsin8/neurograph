import type { BatchMessage, BatchRequest } from '../sim/replicate.worker.ts';
import type { Batch } from './store.ts';

type Kind = 'replicates' | 'sweep';

/** Batches run in workers of their own and outlive the panel that shows them. */
const workers = new Map<Kind, Worker>();

export function stopBatch(kind: Kind): void {
  workers.get(kind)?.terminate();
  workers.delete(kind);
}

export function startBatch<T>(kind: Kind, request: BatchRequest, report: (b: Batch<T>) => void): void {
  stopBatch(kind);
  report({ status: 'running', done: 0, total: 0, rows: [] });
  const w = new Worker(new URL('../sim/replicate.worker.ts', import.meta.url), { type: 'module' });
  workers.set(kind, w);
  // A message that was under way when the worker was stopped describes an older set-up.
  const stopped = (): boolean => workers.get(kind) !== w;
  w.onmessage = ({ data }: MessageEvent<BatchMessage>) => {
    if (stopped()) return;
    if ('done' in data) {
      report({ status: 'running', ...data, rows: [] });
      return;
    }
    stopBatch(kind);
    report({ status: 'done', done: 0, total: 0, rows: data.rows as T[] });
  };
  w.onerror = () => {
    if (stopped()) return;
    stopBatch(kind);
    report({ status: 'failed', done: 0, total: 0, rows: [] });
  };
  w.postMessage(request);
}
