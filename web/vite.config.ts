import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Relative paths let the built app be served from any folder.
  base: './',
  worker: { format: 'es' },
  // Safari before 16.4 ignores media queries written as ranges, and with them the phone layout.
  build: { target: 'esnext', cssTarget: 'safari16' },
  test: { include: ['tests/**/*.test.ts'] },
});
