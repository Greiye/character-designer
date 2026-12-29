import { defineConfig } from 'vite';

// Library build: one ESM file per entry point, three.js left to the host app.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/lib',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      formats: ['es'],
      entry: {
        core: 'src/core/index.ts',
        'renderer-2d': 'src/renderers/layered2d/index.ts',
        'renderer-three': 'src/renderers/three/index.ts',
        'renderer-sprites': 'src/renderers/sprites/index.ts',
        sprites: 'src/sprites/index.ts',
        ui: 'src/ui/index.ts',
        'content-placeholder': 'src/content/placeholder/index.ts',
        'content-stylized': 'src/content/stylized/index.ts',
        'content-placeholder-three': 'src/content/placeholder/three.ts',
      },
    },
    rollupOptions: {
      external: (id) => id === 'three' || id.startsWith('three/'),
    },
  },
});
