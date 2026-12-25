import { defineConfig } from 'vitest/config';

// GitHub Pages poslužuje igru iz podmape /<repozitorij>/. Workflow tu putanju
// zadaje varijablom BASE_PATH; bez nje se koristi relativna osnova, koja radi
// i lokalno i na bilo kojoj podmapi.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: {
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
