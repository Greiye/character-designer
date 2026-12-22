import { PartRegistry } from '../core';
import {
  PLACEHOLDER_EXPRESSIONS,
  drawFace,
  faceThumbnails,
  placeholderPack2D,
  placeholderPersonality,
  placeholderRegistry,
  placeholderStats,
} from '../content/placeholder';
import { HUMANOID_FACE_LAYOUT } from '../content/humanoid';
import { Layered2DRenderer, ImageCache } from '../renderers/layered2d';
import { Designer } from '../ui';

const registry = new PartRegistry(placeholderRegistry);
const cache = new ImageCache();
// Option thumbnails: face parts drawn as the 3D face decals, everything else from the 2D art.
const thumbnails = faceThumbnails(new Layered2DRenderer(registry, placeholderPack2D, { cache }), HUMANOID_FACE_LAYOUT);

const designer = new Designer(document.getElementById('app')!, {
  registry,
  thumbnails,
  personality: placeholderPersonality,
  stats: placeholderStats,
  // Paint in the Humanoid's face space, so strokes land on its head where they were drawn.
  face: { expressions: PLACEHOLDER_EXPRESSIONS, draw: (ctx, c, o) => drawFace(ctx, c, { ...o, layout: HUMANOID_FACE_LAYOUT }) },
  // Inside a sandboxed iframe downloads are blocked; use copy and in-page views.
  download: window.self === window.top,
  renderers: [
    {
      id: 'three',
      label: '3D',
      // Loaded on demand so a 2D-only page never downloads three.js.
      create: async () => {
        const [{ ThreeRenderer }, { placeholderPackThree }] = await Promise.all([
          import('../renderers/three'),
          import('../content/placeholder/three'),
        ]);
        return new ThreeRenderer(registry, placeholderPackThree);
      },
    },
    { id: '2d', label: '2D', create: () => new Layered2DRenderer(registry, placeholderPack2D, { cache }) },
  ],
});

// Handy in the browser console: designer.store.get()
(window as unknown as { designer: Designer }).designer = designer;
