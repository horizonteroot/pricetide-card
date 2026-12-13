import { defineConfig } from 'vite';

// The production bundles are produced by scripts/build.mjs (one library build
// per file). This config only drives Vitest.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['test/**/*.test.ts'],
  },
});
