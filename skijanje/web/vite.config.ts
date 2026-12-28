import { cpSync, createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const shared = fileURLToPath(new URL('../shared', import.meta.url));

const MODEL_FILES = ['priroda', 'liftovi', 'zgrade', 'oprema', 'skijas', 'prvo-lice'];

/** Služi samo izgradnji i provjerama, pa ne ide igraču. */
const DEV_ONLY = new Set(['provjera.json', 'provjera-fizike.json', 'POPIS.md', '.gdignore']);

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
      if (!options.dir) return;
      const out = join(options.dir, 'shared');
      cpSync(shared, out, {
        recursive: true,
        filter: (from) => !DEV_ONLY.has(basename(from)) && !from.endsWith('.glb'),
      });
      // Mnogi poslužitelji GLB šalju nesažet; ovako je preuzimanje modela trostruko manje na svakom poslužitelju.
      for (const file of MODEL_FILES) {
        writeFileSync(join(out, 'modeli', `${file}.glbz`), gzipSync(readFileSync(join(shared, 'modeli', `${file}.glb`)), { level: 9 }));
      }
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
