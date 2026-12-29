import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Relative paths let the built app be served from any folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'esnext' },
  test: { include: ['tests/**/*.test.ts'] },
});
