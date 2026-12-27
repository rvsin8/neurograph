import { defineConfig } from '@playwright/test';

const PORT = 3217;

export default defineConfig({
  testDir: 'tests/e2e',
  // Without a GPU one frame of the scene takes a quarter of a second here and over a second on a small machine.
  // So the tests wait for results, however long they take. These limits only end a test that hangs.
  timeout: 240_000,
  expect: { timeout: 60_000 },
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    actionTimeout: 60_000,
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
