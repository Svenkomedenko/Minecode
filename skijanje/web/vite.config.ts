import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, normalize } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const shared = fileURLToPath(new URL('../shared', import.meta.url));

/** Zajedničke podatke poslužuje pod /shared i pri izgradnji kopira u dist, da obje igre koriste iste datoteke. */
function sharedData(): Plugin {
  return {
    name: 'zajednicki-podaci',
    configureServer(server) {
      server.middlewares.use('/shared', (req, res, next) => {
        const file = normalize(join(shared, decodeURIComponent((req.url ?? '').split('?')[0] ?? '')));
        if (!file.startsWith(shared) || !existsSync(file) || !statSync(file).isFile()) { next(); return; }
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      if (options.dir) cpSync(shared, join(options.dir, 'shared'), { recursive: true });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [sharedData()],
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined) } },
  },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
