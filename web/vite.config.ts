import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Adds a service worker that keeps all files of the build. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  writeBundle: {
    order: 'post',
    async handler({ dir = 'dist' }) {
      const found = await readdir(dir, { recursive: true, withFileTypes: true });
      const files = found
        .filter(
          (entry) => entry.isFile() && !/^(licenses\.txt|service-worker\.js)$/.test(entry.name),
        )
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(file).update(await readFile(file));
      const paths = files.map((file) => file.slice(join(dir, '/').length));
      const worker = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8');
      const version = hash.update(worker).digest('hex').slice(0, 12);
      await writeFile(
        join(dir, 'service-worker.js'),
        `const VERSION = '${version}';\nconst FILES = ${JSON.stringify(paths)};\n${worker}`,
      );
    },
  },
});

export default defineConfig({
  plugins: [react(), offline()],
  // Relative paths let the built app be served from any folder.
  base: './',
  worker: { format: 'es' },
  // The largest part draws in 3D, and is only loaded where the object is in view.
  // Safari before 16.4 ignores media queries written as ranges, and with them the phone layout.
  build: {
    target: 'esnext',
    cssTarget: 'safari16',
    chunkSizeWarningLimit: 700,
    license: { fileName: 'licenses.txt' },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
