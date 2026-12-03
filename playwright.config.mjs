import { defineConfig } from '@playwright/test';

// Lokal (z.B. auf dem Raspberry Pi) kann ein System-Chromium genutzt werden: CHROMIUM_PATH=/usr/bin/chromium
const executablePath = process.env.CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.e2e\.mjs/,
  timeout: 30_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: { executablePath, args: ['--no-sandbox'] },
    serviceWorkers: 'block',
  },
  webServer: { command: 'node scripts/serve.mjs', url: 'http://localhost:4173/', reuseExistingServer: true },
});
