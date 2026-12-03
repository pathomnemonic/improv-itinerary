import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// Builds the UI capture seed page (tools/seed/seed.html + seed.ts)
// against the app's own store and fixture code. Used by the UI
// iteration workflow (.github/workflows/ui-iteration.yml) and by
// local proof captures. Output lands in dist-seed/ at the repo root.
export default defineConfig({
  root: here,
  build: {
    outDir: resolve(here, '../../dist-seed'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: resolve(here, 'seed.html'),
      output: {
        entryFileNames: 'assets/seed-entry.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
