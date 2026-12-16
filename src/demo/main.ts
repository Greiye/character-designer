import { PartRegistry } from '../core';
import { placeholderPack2D, placeholderPersonality, placeholderRegistry } from '../content/placeholder';
import { Layered2DRenderer, ImageCache } from '../renderers/layered2d';
import { Designer } from '../ui';

const registry = new PartRegistry(placeholderRegistry);
const cache = new ImageCache();
// One extra 2D renderer instance feeds option thumbnails in both views.
const thumbnails = new Layered2DRenderer(registry, placeholderPack2D, { cache });

const designer = new Designer(document.getElementById('app')!, {
  registry,
  thumbnails,
  personality: placeholderPersonality,
  // Inside a sandboxed iframe downloads are blocked; use copy and in-page views.
  download: window.self === window.top,
  renderers: [
    { id: '2d', label: '2D', create: () => new Layered2DRenderer(registry, placeholderPack2D, { cache }) },
    {
      id: 'three',
      label: '3D',
      // Loaded on demand so the 2D view never downloads three.js.
      create: async () => {
        const [{ ThreeRenderer }, { placeholderPackThree }] = await Promise.all([
          import('../renderers/three'),
          import('../content/placeholder/three'),
        ]);
        return new ThreeRenderer(registry, placeholderPackThree);
      },
    },
  ],
});

// Handy in the browser console: designer.store.get()
(window as unknown as { designer: Designer }).designer = designer;
