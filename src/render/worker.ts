import { buildAssets, transferables, type Assets, type GeometryDetail } from './geometry/assets.ts';

export interface BuildRequest {
  seed: number;
  detail: GeometryDetail;
}

export type BuildMessage = { stage: number } | { assets: Assets };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<BuildRequest>) => {
  const send = (m: BuildMessage, move: ArrayBuffer[] = []): void => scope.postMessage(m, move);
  const assets = buildAssets(e.data.seed, e.data.detail, (stage) => send({ stage }));
  send({ assets }, transferables(assets.geometry));
};
