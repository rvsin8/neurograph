import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    rules: {
      // Uniforms, controls and the simulation session are mutable by design and
      // live outside React state; the compiler rules assume otherwise.
      'react-hooks/immutability': 'off',
      eqeqeq: ['error', 'always'],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Every random number must come from a seeded stream (src/sim/rng.ts).' },
      ],
    },
  },
  {
    // The simulation core must run anywhere, bit for bit the same.
    files: ['src/sim/**/*.ts'],
    ignores: ['src/sim/replicate.worker.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'requestAnimationFrame', 'Date'],
      'no-restricted-imports': ['error', { patterns: ['react*', 'three*', '@react-three/*', '**/render/*', '**/ui/*', '**/state/*'] }],
    },
  },
  globalIgnores(['.next/**', 'out/**', 'next-env.d.ts', 'test-results/**', 'playwright-report/**']),
]);
