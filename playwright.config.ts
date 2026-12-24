import { defineConfig } from '@playwright/test';

const PORT = 3217;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Each page renders a 3D scene, on the CPU where there is no GPU.
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    // Fail fast when a control is missing.
    actionTimeout: 12_000,
    baseURL: `http://localhost:${PORT}`,
    // Software rendering for WebGL alone. With --use-angle=swiftshader the browser draws everything that way,
    // and a second page may wait half a minute for its first frame.
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testIgnore: /mobile/ },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, testMatch: /mobile/ },
  ],
  // Tests run against the production export: `npm run build` first.
  webServer: { command: `node scripts/serve.ts ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: !process.env.CI },
});
