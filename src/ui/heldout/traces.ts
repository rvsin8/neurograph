/** Static research archive, separate from the mutable simulation session. */
export const labels = {
  constrained: 'Constrained LTS', nominal: 'Original LTS', lif: 'Fitted LIF', wide: 'Wide LTS',
} as const;
export type Arm = keyof typeof labels;
export const arms = Object.keys(labels) as Arm[];
export type Signal = { voltage: number[]; events: number[] };
export type Trial = {
  donor: number; specimen: number; sweep: number; amplitude: number | null;
  family: 'Long Square' | 'Noise 1'; current: number[]; drive: number[]; recorded: Signal;
  predictions: Record<Arm, Signal | { failed: string }>;
  scores: Record<Arm, { rmse: number; rateMAE: number; bias: number; loss: number; f1: number }>;
};
export type Entry = { donor: number; specimen: number; sweeps: number; uncompressedSHA256: string };

export async function readArchive(entry: Entry): Promise<Trial[]> {
  // Never show unverified traces on origins where Web Crypto is unavailable.
  const verifier = globalThis.crypto?.subtle;
  if (!verifier) throw new Error('Trace verification requires localhost or HTTPS');
  const response = await fetch(`./pilot/${entry.donor}.json.gz`);
  if (!response.ok) throw new Error('Archive unavailable');
  // Some static hosts decode .gz themselves, others serve the original bytes.
  const bytes = await response.arrayBuffer();
  const prefix = new Uint8Array(bytes);
  const raw = prefix[0] === 31 && prefix[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes;
  const digest = await verifier.digest('SHA-256', raw);
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (hash !== entry.uncompressedSHA256) throw new Error('Trace digest mismatch');
  const data = JSON.parse(new TextDecoder().decode(raw)) as Trial[];
  if (data.length !== entry.sweeps || !data.every(t => t.donor === entry.donor && t.specimen === entry.specimen &&
    t.recorded.voltage.length === 1000 && t.current.length === 1000 && t.drive.length === 10000 &&
    arms.every(k => 'failed' in t.predictions[k] || t.predictions[k].voltage.length === 1000))) {
    throw new Error('Incomplete traces');
  }
  return data;
}

export function command(trial: Trial) {
  return trial.amplitude === null ? trial.family : `${trial.amplitude > 0 ? '+' : ''}${trial.amplitude} pA`;
}
