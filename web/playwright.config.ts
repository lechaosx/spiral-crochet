import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    // The slimmer headless shell of Chromium cannot draw in 3D.
    channel: 'chromium',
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
