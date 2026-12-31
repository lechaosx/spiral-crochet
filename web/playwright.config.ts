import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Working out a pattern and drawing in 3D without a graphics card take seconds on a busy machine.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: 'http://localhost:4173',
    // The slimmer headless shell of Chromium cannot draw in 3D.
    channel: 'chromium',
    // Keeping all files for later would only slow every test down.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', testIgnore: '**/phone.spec.ts', use: devices['Desktop Chrome'] },
    { name: 'phone', testMatch: '**/phone.spec.ts', use: devices['Pixel 7'] },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
});
