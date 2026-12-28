import { defineConfig, devices } from '@playwright/test';

const PORT = 4180;

// Nema GPU-a: slika nastaje programski (SwiftShader), pa su čekanja duga, a izmjereni FPS nije mjera za stvarni uređaj.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 300_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['./tests/dnevnik.ts']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [
    { name: 'stolno', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } }, testIgnore: /mobitel/ },
    { name: 'mobitel', use: { ...devices['Pixel 7 landscape'] }, testMatch: /mobitel/ },
  ],
  webServer: { command: `npx vite preview --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: true, timeout: 60_000 },
});
