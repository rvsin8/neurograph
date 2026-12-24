import { buildAssets, transferables, type GeometryDetail } from './geometry/assets.ts';

export interface BuildRequest {
  seed: number;
  detail: GeometryDetail;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (e: MessageEvent<BuildRequest>) => {
  const assets = buildAssets(e.data.seed, e.data.detail);
  scope.postMessage(assets, transferables(assets.geometry));
};
