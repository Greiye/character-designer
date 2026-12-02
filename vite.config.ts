import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths so the built demo works from any folder or a GitHub Pages subpath.
  base: './',
  build: {
    outDir: 'dist/demo',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
