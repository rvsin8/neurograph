/** JSON-lines output, with model rows streamed to bound memory. */
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { predict, type Model } from './cell.ts';

const input = JSON.parse(readFileSync(0, 'utf8')) as { models: Model[]; commands: number[][] };
if (Object.keys(input).sort().join(',') !== 'commands,models') throw new Error('Expected only models and commands');
for (const model of input.models) {
  const result = input.commands.map(command => predict(model, command));
  if (!process.stdout.write(JSON.stringify(result) + '\n')) await once(process.stdout, 'drain');
}
