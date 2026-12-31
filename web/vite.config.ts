import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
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
