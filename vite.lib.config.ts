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
        'renderer-models': 'src/renderers/models/index.ts',
        'renderer-sprites': 'src/renderers/sprites/index.ts',
        sprites: 'src/sprites/index.ts',
        'renderer-portrait': 'src/renderers/portrait/index.ts',
        export: 'src/export/index.ts',
        ui: 'src/ui/index.ts',
        'content-placeholder': 'src/content/placeholder/index.ts',
        'content-portrait': 'src/content/portrait/index.ts',
        'content-stylized': 'src/content/stylized/index.ts',
        'content-psx': 'src/content/psx/index.ts',
        'content-lowanime': 'src/content/lowanime/index.ts',
        'content-vrm': 'src/content/vrm/index.ts',
        'content-stage': 'src/content/stage/index.ts',
        'content-placeholder-three': 'src/content/placeholder/three.ts',
      },
    },
    rollupOptions: {
      external: (id) => id === 'three' || id.startsWith('three/'),
    },
  },
});
