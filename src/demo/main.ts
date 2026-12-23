import { FaceAnimator, PartRegistry } from '../core';
import type { ThreePack, ThreeRenderer as ThreeRendererType } from '../renderers/three';
import {
  PLACEHOLDER_EXPRESSIONS,
  PLACEHOLDER_SHAPE,
  drawFace,
  faceThumbnails,
  placeholderPack2D,
  placeholderPersonality,
  placeholderRegistry,
  placeholderStats,
} from '../content/placeholder';
import { HUMANOID_FACE_LAYOUT } from '../content/humanoid';
import { Layered2DRenderer, ImageCache } from '../renderers/layered2d';
import { readFaceScan } from '../content/realistic/likeness';
import { Designer } from '../ui';
import { demoFaceScans } from './faces';

const registry = new PartRegistry(placeholderRegistry);
const cache = new ImageCache();
// Option thumbnails: face parts drawn as the 3D face decals, everything else from the 2D art.
const thumbnails = faceThumbnails(new Layered2DRenderer(registry, placeholderPack2D, { cache }), HUMANOID_FACE_LAYOUT);

// One face ships with the demo; scans people add are kept in their browser only.
const scans = demoFaceScans(`${import.meta.env.BASE_URL}faces/my-face.face.json`, 'my-face');

let realisticPack: Promise<ThreePack> | null = null;

const designer = new Designer(document.getElementById('app')!, {
  registry,
  thumbnails,
  personality: placeholderPersonality,
  stats: placeholderStats,
  // Paint in the Humanoid's face space, so strokes land on its head where they were drawn.
  face: { expressions: PLACEHOLDER_EXPRESSIONS, draw: (ctx, c, o) => drawFace(ctx, c, { ...o, layout: HUMANOID_FACE_LAYOUT }) },
  shape: PLACEHOLDER_SHAPE,
  scans: {
    view: 'realistic',
    list: async () => {
      const found = await scans.list();
      return Promise.all(found.map(async ({ id, name }) => ({ id, name, defaults: (await scans.get(id))?.defaults })));
    },
    add: async (text) => {
      const scan = readFaceScan(text);
      await scans.put(scan);
      return { id: scan.id, name: scan.name, defaults: scan.defaults };
    },
    remove: (id) => scans.remove(id),
  },
  // Inside a sandboxed iframe downloads are blocked; use copy and in-page views.
  download: window.self === window.top,
  renderers: [
    {
      id: 'realistic',
      label: 'Realistic',
      create: async () => {
        const [{ ThreeRenderer }, { loadRealisticPack }] = await Promise.all([
          import('../renderers/three'),
          import('../content/realistic/pack'),
        ]);
        realisticPack ??= loadRealisticPack(`${import.meta.env.BASE_URL}realistic/`, { scans });
        realisticPack.catch(() => (realisticPack = null)); // try again next time
        const renderer = new ThreeRenderer(registry, await realisticPack);
        attachAnimationTest(renderer);
        return renderer;
      },
    },
    {
      id: 'three',
      label: 'Low poly',
      // Loaded on demand so a 2D-only page never downloads three.js.
      create: async () => {
        const [{ ThreeRenderer }, { placeholderPackThree }] = await Promise.all([
          import('../renderers/three'),
          import('../content/placeholder/three'),
        ]);
        const renderer = new ThreeRenderer(registry, placeholderPackThree);
        attachAnimationTest(renderer);
        return renderer;
      },
    },
    { id: '2d', label: '2D', create: () => new Layered2DRenderer(registry, placeholderPack2D, { cache }) },
  ],
});

// ---------------------------------------------------------------- animation test panel

/** Test actions: a body clip from the rig, an expression for a moment, and a line. */
const ACTIONS: Record<string, { clip: string; expression: string; ms: number; line?: string }> = {
  Jump: { clip: 'jump', expression: 'surprised', ms: 900 },
  Attack: { clip: 'attack', expression: 'shout', ms: 800, line: 'Hyaa!' },
  Hit: { clip: 'hit', expression: 'angry', ms: 900, line: 'Ow!' },
  Cheer: { clip: 'cheer', expression: 'laugh', ms: 1300, line: 'We did it!' },
};

let animator: FaceAnimator | null = null;

function attachAnimationTest(renderer: ThreeRendererType): void {
  animator?.stop();
  animator = new FaceAnimator(renderer);
  animator.start();
  const current = animator;
  const wrap = document.querySelector('.cd-stage-wrap');
  if (!wrap) return;
  wrap.querySelector('.anim-test')?.remove();
  const panel = document.createElement('div');
  panel.className = 'anim-test';
  panel.style.cssText =
    'position:absolute;left:12px;bottom:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:calc(100% - 24px);' +
    'background:rgba(16,18,24,.72);padding:8px;border-radius:10px;font:13px system-ui;color:#e8e8ee;z-index:2';
  const input = document.createElement('input');
  input.value = 'Hey! Ready to fly? Let’s go.';
  input.style.cssText = 'flex:1;min-width:160px;padding:6px 8px;border-radius:6px;border:1px solid #444;background:#1c1f26;color:inherit';
  const btn = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:6px 10px;border-radius:6px;border:0;background:#f0a63a;color:#1a1a1a;font-weight:600;cursor:pointer';
    b.onclick = run;
    return b;
  };
  panel.append(
    input,
    btn('Talk', talk),
    ...Object.entries(ACTIONS).map(([label, a]) =>
      btn(label, () => {
        void current.react(a.expression, a.ms);
        if (a.line) void current.talk(a.line);
        void renderer.play(a.clip);
      }),
    ),
  );
  function talk() {
    void current.talk(input.value);
    void renderer.play('talk');
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && talk());
  wrap.appendChild(panel);
  // Gone with the 3D view.
  const dispose = renderer.dispose.bind(renderer);
  renderer.dispose = () => {
    current.stop();
    panel.remove();
    dispose();
  };
}

// Handy in the browser console: designer.store.get()
(window as unknown as { designer: Designer }).designer = designer;
