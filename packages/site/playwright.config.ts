import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:4173', channel: 'msedge', headless: true, reducedMotion: 'reduce' },
  webServer: {
    command: 'node .output/server/index.mjs',
    url: 'http://127.0.0.1:4173',
    env: { PORT: '4173', HOST: '127.0.0.1' },
    reuseExistingServer: false,
  },
});
