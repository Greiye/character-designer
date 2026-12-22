import { FaceAnimator, PartRegistry } from '../core';
import type { ThreeRenderer as ThreeRendererType } from '../renderers/three';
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
        const renderer = new ThreeRenderer(registry, placeholderPackThree);
        attachAnimationTest(renderer);
        return renderer;
      },
    },
    { id: '2d', label: '2D', create: () => new Layered2DRenderer(registry, placeholderPack2D, { cache }) },
  ],
});

// ---------------------------------------------------------------- animation test panel

/** Whole-body moves for testing (the Humanoid has no rig yet): `object` moves, hair springs react. */
const MOTIONS: Record<string, { expression: string; ms: number; line?: string; move: (t: number, o: import('three').Object3D) => boolean }> = {
  Jump: {
    expression: 'surprised',
    ms: 700,
    move: (t, o) => {
      o.position.y = t < 0.55 ? 0.28 * Math.sin((Math.PI * t) / 0.55) : 0;
      return t < 0.55;
    },
  },
  Attack: {
    expression: 'shout',
    ms: 800,
    line: 'Hyaa!',
    move: (t, o) => {
      const k = t < 0.45 ? Math.sin((Math.PI * t) / 0.45) : 0;
      o.position.z = 0.3 * k;
      o.rotation.x = 0.18 * k;
      o.rotation.y = -0.35 * k;
      return t < 0.45;
    },
  },
  Hit: {
    expression: 'angry',
    ms: 900,
    line: 'Ow!',
    move: (t, o) => {
      const k = t < 0.5 ? 1 - t / 0.5 : 0;
      o.position.z = -0.14 * Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) * k;
      o.position.x = 0.035 * Math.sin(t * 55) * k;
      o.rotation.x = -0.12 * k;
      return t < 0.5;
    },
  },
  Cheer: {
    expression: 'laugh',
    ms: 1300,
    line: 'We did it!',
    move: (t, o) => {
      const hop = (t % 0.45) / 0.45;
      o.position.y = t < 0.9 ? 0.16 * Math.sin(Math.PI * hop) : 0;
      o.rotation.y = t < 0.9 ? (Math.PI * 2 * t) / 0.9 : 0;
      return t < 0.9;
    },
  },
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
    btn('Talk', () => void current.talk(input.value)),
    ...Object.entries(MOTIONS).map(([label, m]) =>
      btn(label, () => {
        void current.react(m.expression, m.ms);
        if (m.line) void current.talk(m.line);
        const o = renderer.object;
        void renderer.animate((_, t) => m.move(t, o)).then(() => {
          o.position.set(0, 0, 0);
          o.rotation.set(0, 0, 0);
        });
      }),
    ),
  );
  input.addEventListener('keydown', (e) => e.key === 'Enter' && void current.talk(input.value));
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
