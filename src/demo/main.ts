import { FaceAnimator, PartRegistry, type CharacterRenderer, type FaceAnimationTarget } from '../core';
import type { StylizedAssets, StylizedOptions } from '../content/stylized';
import type { PortraitRenderer } from '../renderers/portrait';
import type { SpriteRenderer } from '../renderers/sprites';
import type { ThreePack } from '../renderers/three/types';
import type { AnimationInfo, ThreeRenderer as ThreeRendererType } from '../renderers/three';
import {
  PLACEHOLDER_CHARACTERS,
  PLACEHOLDER_EXPRESSIONS,
  PLACEHOLDER_POSES,
  PLACEHOLDER_SHAPE,
  PLACEHOLDER_SHAPE_PRESETS,
  PLACEHOLDER_SKIN,
  aliceChan,
  drawFace,
  drawSkinDesign,
  faceThumbnails,
  placeholderPack2D,
  placeholderPersonality,
  placeholderRegistry,
  placeholderStats,
} from '../content/placeholder';
import { HUMANOID_FACE_LAYOUT } from '../content/humanoid';
import { createStage } from '../content/stage';
import { Layered2DRenderer, ImageCache } from '../renderers/layered2d';
import { vrmFiles } from '../content/vrm/files';
import { readFaceScan } from '../content/stylized/likeness';
import { Designer } from '../ui';
import { demoFaceScans } from './faces';
import { attachModels, modelExport } from './models';
import { fileButton, importMixamo, soundTalk } from './files';

const registry = new PartRegistry(placeholderRegistry);
const cache = new ImageCache();
// Option thumbnails: face parts drawn as the 3D face decals, everything else from the 2D art.
const thumbnails = faceThumbnails(new Layered2DRenderer(registry, placeholderPack2D, { cache }), HUMANOID_FACE_LAYOUT);

// One face ships with the demo; scans people add are kept in their browser only.
const scans = demoFaceScans(`${import.meta.env.BASE_URL}faces/my-face.face.json`, 'my-face');

/** Alice Chan by edisonlee55, CC BY-SA 4.0 (public/models/alice-chan). VRM files people add stay in their browser. */
const models = vrmFiles({ 'alice-chan': `${import.meta.env.BASE_URL}models/alice-chan/alice-chan.vrm` });

const stage = createStage(`${import.meta.env.BASE_URL}stage/`);

/** The stylized and anime looks share their asset files, so switching between them downloads nothing. */
let stylizedAssets: Promise<StylizedAssets> | null = null;
async function stylizedRenderer(options: StylizedOptions): Promise<ThreeRendererType> {
  const [{ ThreeRenderer }, { loadStylizedAssets, stylizedPack }] = await Promise.all([
    import('../renderers/three'),
    import('../content/stylized/pack'),
  ]);
  stylizedAssets ??= loadStylizedAssets(`${import.meta.env.BASE_URL}stylized/`);
  stylizedAssets.catch(() => (stylizedAssets = null)); // try again next time
  const renderer = new ThreeRenderer(registry, stylizedPack(await stylizedAssets, options), { stage });
  return onMount(renderer, attachAnimationTest);
}

/** What the looks are made with. None of it asks for credit; parts and models that do carry their own. */
const CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
const QUATERNIUS_CLIPS = { text: 'Many animations from the Universal Animation Library by Quaternius', url: 'https://quaternius.com', ...CC0 };
const HUMANS = [
  { text: 'Universal Base Characters by Quaternius', url: 'https://quaternius.com', ...CC0 },
  { text: 'Bodies and clothes from MakeHuman', url: 'http://www.makehumancommunity.org', ...CC0 },
  QUATERNIUS_CLIPS,
];

const stylizedExport = (view: string, options: StylizedOptions) => async () => {
  const [{ gameExport3D }, { stylizedPack }] = await Promise.all([import('../export'), import('../content/stylized/pack')]);
  return gameExport3D(registry, stylizedPack(await stylizedAssets!, options), { expressions: PLACEHOLDER_EXPRESSIONS, sources: HUMANS, view, details: ['balanced', 'full', 'light'] });
};

const spriteExport = async (renderer: SpriteRenderer) => {
  const [{ gameExportSprites }, { placeholderPackThree }] = await Promise.all([import('../export'), import('../content/placeholder/three')]);
  return gameExportSprites(registry, renderer, { sources: [QUATERNIUS_CLIPS], drawn: (id) => !!placeholderPackThree.parts[id] });
};

/** Kept, so that coming back to an imported model doesn't read the file again. */
let avatars: ThreePack | null = null;
let frame: ThreePack | null = null;
/**
 * The sections on the page. The others are set aside while the frame of 3D Low Poly Anime is built:
 * their code stays, and `null` here brings them all back.
 */
const SECTIONS: readonly string[] | null = ['low-anime'];
const shown = <T extends { id: string }>(sections: T[]): T[] => sections.filter((section) => !SECTIONS || SECTIONS.includes(section.id));

const designer = new Designer(document.getElementById('app')!, {
  registry,
  thumbnails,
  personality: placeholderPersonality,
  stats: placeholderStats,
  // Paint in the Humanoid's face space, so strokes land on its head where they were drawn.
  face: { expressions: PLACEHOLDER_EXPRESSIONS, draw: (ctx, c, o) => drawFace(ctx, c, { ...o, layout: HUMANOID_FACE_LAYOUT }) },
  skin: { ...PLACEHOLDER_SKIN, draw: drawSkinDesign },
  shape: PLACEHOLDER_SHAPE,
  shapePresets: PLACEHOLDER_SHAPE_PRESETS,
  tabs: [
    { id: 'tab.face', label: 'Face', pages: ['face', 'shape', 'skin'] },
    { id: 'tab.hair', label: 'Hairstyle', pages: ['hair'] },
    { id: 'tab.body', label: 'Body', pages: ['body', 'race'] },
    { id: 'tab.outfit', label: 'Outfit', pages: ['outfit', 'outfits'] },
    { id: 'tab.armor', label: 'Armor', pages: ['armor'] },
    { id: 'tab.accessories', label: 'Accessories', pages: ['extras'] },
    { id: 'tab.look', label: 'Look', pages: ['poses', 'personality', 'stats'] },
  ],
  poses: PLACEHOLDER_POSES,
  characters: [...PLACEHOLDER_CHARACTERS, aliceChan(`${import.meta.env.BASE_URL}models/alice-chan/card.jpg`)],
  models,
  scans: {
    view: 'stylized',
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
  renderers: shown([
    {
      id: 'stylized',
      label: '3D Stylized',
      create: () => stylizedRenderer({ scans }),
      gameExport: stylizedExport('stylized', { scans }),
    },
    { id: 'anime', label: '3D Anime/Vroid', create: () => stylizedRenderer({ anime: {} }), gameExport: stylizedExport('anime', { anime: {} }) },
    {
      id: 'three',
      label: '3D Low Poly',
      // Loaded on demand so a 2D-only page never downloads three.js.
      create: async () => {
        const [{ ThreeRenderer }, { placeholderPackThree }] = await Promise.all([
          import('../renderers/three'),
          import('../content/placeholder/three'),
        ]);
        const renderer = new ThreeRenderer(registry, placeholderPackThree, { stage });
        return onMount(renderer, attachAnimationTest);
      },
      gameExport: async () => {
        const [{ gameExport3D }, { placeholderPackThree }] = await Promise.all([import('../export'), import('../content/placeholder/three')]);
        return gameExport3D(registry, placeholderPackThree, { expressions: PLACEHOLDER_EXPRESSIONS, sources: [QUATERNIUS_CLIPS], view: 'low-poly' });
      },
    },
    {
      id: 'low-anime',
      label: '3D Low Poly Anime',
      // One standard body with outfits cut from finished characters (content/frame).
      create: async () => {
        const [{ ThreeRenderer }, { framePack }] = await Promise.all([import('../renderers/three'), import('../content/frame')]);
        return onMount(new ThreeRenderer(registry, (frame ??= await framePack(`${import.meta.env.BASE_URL}frame/`)), { stage }), attachAnimationTest);
      },
      gameExport: async () => {
        const [{ gameExport3D }, { framePack }] = await Promise.all([import('../export'), import('../content/frame')]);
        return gameExport3D(registry, (frame ??= await framePack(`${import.meta.env.BASE_URL}frame/`)), { expressions: PLACEHOLDER_EXPRESSIONS, sources: [QUATERNIUS_CLIPS], view: 'low-anime' });
      },
    },
    {
      id: 'psx',
      label: '3D Pixel',
      create: async () => {
        const [{ ThreeRenderer }, { psxPack }] = await Promise.all([import('../renderers/three'), import('../content/psx')]);
        return onMount(new ThreeRenderer(registry, psxPack, { stage }), attachAnimationTest);
      },
      gameExport: async () => {
        const [{ gameExport3D }, { psxPack }] = await Promise.all([import('../export'), import('../content/psx')]);
        return gameExport3D(registry, psxPack, { expressions: PLACEHOLDER_EXPRESSIONS, sources: [QUATERNIUS_CLIPS], view: 'psx' });
      },
    },
    {
      id: 'model',
      label: 'Imported model',
      replaces: 'anime',
      shows: (character) => !!character.model,
      note: 'An imported model has its own body, hair, clothes and colors, so those tabs only change the other views. Poses and expressions work here.',
      create: async () => {
        const [{ ThreeRenderer }, { vrmPack }] = await Promise.all([import('../renderers/three'), import('../content/vrm')]);
        return onMount(new ThreeRenderer(registry, (avatars ??= vrmPack(models)), { stage }), attachAnimationTest);
      },
      gameExport: async () => {
        const { gameExport3D } = await import('../export');
        return gameExport3D(registry, avatars!, { expressions: PLACEHOLDER_EXPRESSIONS, sources: [QUATERNIUS_CLIPS], view: 'model', details: ['full', 'balanced', 'light'], original: async ({ model }) => (model ? models.get(model.id) : null) });
      },
    },
    {
      id: 'unstandardized',
      label: 'Unstandardized Models',
      note: 'Finished models, shown exactly as their artists made them until you change them with Sliders and paint. They have their own bodies and animations, so clothes, hair, poses and expressions from the maker only change the other sections.',
      create: async () => {
        const { ModelRenderer } = await import('../renderers/models');
        return onMount(new ModelRenderer(), (renderer) => attachModels(renderer, () => designer.syncCredit()));
      },
      gameExport: () => modelExport(),
    },
    {
      id: 'portrait',
      label: '2D Vector Portrait Live2D',
      create: async () => {
        const [{ PortraitRenderer }, { portraitArt }] = await Promise.all([import('../renderers/portrait'), import('../content/portrait')]);
        const renderer = new PortraitRenderer(registry, portraitArt, { scenes: stage.scenes });
        // Only on your own computer: publishing this would need a contract with Live2D. Built pages leave it out.
        const live2d = import.meta.env.DEV ? await import('./live2d') : null;
        return onMount(renderer, (r) => {
          attachTalkTest(r);
          live2d?.attachLive2d(r);
        });
      },
      gameExport: async (renderer) => {
        const [{ gameExportPortrait }, { portraitArt }] = await Promise.all([import('../export'), import('../content/portrait')]);
        return gameExportPortrait(registry, portraitArt, { expressions: PLACEHOLDER_EXPRESSIONS, turn: () => (renderer as PortraitRenderer).turn });
      },
    },
    {
      id: '2d',
      label: '2D Pixel',
      create: async () => {
        const [{ SpriteRenderer }, { placeholderPackThree }, { attachSpriteControls, savedSpriteOptions }] = await Promise.all([
          import('../renderers/sprites'),
          import('../content/placeholder/three'),
          import('./sprites'),
        ]);
        const renderer = new SpriteRenderer(registry, placeholderPackThree, { scenes: stage.scenes });
        void renderer.setSpriteOptions(savedSpriteOptions());
        attachSpriteControls(renderer, { character: () => designer.store.get(), view: () => designer.viewOptions, gameExport: spriteExport, download: window.self === window.top });
        return renderer;
      },
      gameExport: (renderer) => spriteExport(renderer as SpriteRenderer),
    },
  ]),
});

// ---------------------------------------------------------------- animation test panel

/** Faces and lines for clips that have one; the rest keep the character's own expression. */
const REACTIONS: Record<string, { expression: string; ms: number; line?: string }> = {
  jump: { expression: 'surprised', ms: 900 },
  attack: { expression: 'shout', ms: 800, line: 'Hyaa!' },
  hit: { expression: 'angry', ms: 900, line: 'Ow!' },
  cheer: { expression: 'laugh', ms: 1300, line: 'We did it!' },
  swordAttack: { expression: 'shout', ms: 1200, line: 'Hyaa!' },
  swordHeavy: { expression: 'shout', ms: 3500 },
  hitBody: { expression: 'angry', ms: 700 },
  hitHead: { expression: 'angry', ms: 700 },
  wave: { expression: 'laugh', ms: 1600, line: 'Hey!' },
};

/** For packs without `animationInfo`. */
const BASIC_CLIPS: Record<string, AnimationInfo> = Object.fromEntries(
  ['Jump', 'Attack', 'Hit', 'Cheer'].map((label) => [label.toLowerCase(), { label, group: 'Basics' }]),
);

let animator: FaceAnimator | null = null;

/** Adds a view's panel once it is on the page: a view that loads after people have moved on never gets there. */
function onMount<T extends CharacterRenderer>(renderer: T, attach: (renderer: T) => void): T {
  const mount = renderer.mount.bind(renderer);
  renderer.mount = (container) => {
    mount(container);
    attach(renderer);
  };
  return renderer;
}

function attachAnimationTest(renderer: ThreeRendererType): void {
  animator?.stop();
  animator = new FaceAnimator(renderer);
  animator.start();
  const current = animator;
  const footer = document.querySelector('.cd-stage-footer');
  if (!footer) return;
  footer.querySelector('.anim-test')?.remove();
  const info = renderer.pack.animationInfo ?? BASIC_CLIPS;
  const panel = document.createElement('div');
  panel.className = 'anim-test';
  panel.style.cssText = 'display:flex;flex-direction:column;gap:6px;max-width:100%';
  // Each row scrolls sideways when it doesn't fit.
  const row = (label?: string) => {
    const r = document.createElement('div');
    r.style.cssText = 'display:flex;gap:6px;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:3px';
    if (label) {
      r.setAttribute('role', 'group');
      r.setAttribute('aria-label', label);
    }
    panel.append(r);
    return r;
  };
  const input = document.createElement('input');
  input.value = 'Hey! Ready to fly? Let’s go.';
  input.setAttribute('aria-label', 'Line to say');
  input.className = 'cd-roll-select';
  input.style.cssText = 'flex:1 0 130px;width:200px';
  const btn = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = 'cd-btn cd-btn-small';
    b.onclick = run;
    return b;
  };

  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.className = 'sprite-status';
  const report = (message: string) => (status.textContent = message);

  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Animation group');
  select.className = 'cd-roll-select';
  const listGroups = () => {
    const groups = [...new Set(Object.values(info).map((i) => i.group))];
    select.hidden = groups.length < 2;
    select.replaceChildren(...groups.map((g) => new Option(g, g)));
  };
  listGroups();
  const clips = row('Animations');
  const showGroup = () =>
    clips.replaceChildren(
      ...Object.entries(info)
        .filter(([name, i]) => i.group === select.value && name !== 'talk')
        .map(([name, i]) => btn(i.label, () => playClip(name))),
    );
  select.onchange = showGroup;
  showGroup();
  const addClip = fileButton('Import Mixamo .fbx', '.fbx', async (file) => {
    const name = await importMixamo(file);
    listGroups();
    select.value = 'Imported';
    showGroup();
    playClip(name);
  }, report);
  addClip.title = 'Pick an animation downloaded from Mixamo as FBX. It plays in every 3D section and in 2D Pixel.';
  const sound = soundTalk(current, report);
  row().append(select, btn('Stop', stop), addClip, input, btn('Talk', talk), sound.element);
  panel.append(status);

  function playClip(name: string) {
    renderer.setProps(info[name]?.props ?? []);
    void renderer.play(name);
    const reaction = REACTIONS[name];
    if (!reaction) return;
    void current.react(reaction.expression, reaction.ms);
    if (reaction.line) void current.talk(reaction.line);
  }
  /** Back to standing: the idle clip, or the T-pose while that option is on. */
  function stop() {
    sound.stop();
    renderer.setProps([]);
    renderer.stop();
  }
  function talk() {
    sound.stop();
    void current.talk(input.value);
    // Mid-ride or aiming, only the face talks.
    if (renderer.playing === 'idle') void renderer.play('talk');
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && talk());
  footer.appendChild(panel);
  // Gone with the 3D view.
  const dispose = renderer.dispose.bind(renderer);
  renderer.dispose = () => {
    sound.dispose();
    current.stop();
    panel.remove();
    dispose();
  };
}

/** Lines and quick reactions for the portrait, which has a face but no body clips. */
function attachTalkTest(renderer: CharacterRenderer & FaceAnimationTarget): void {
  animator?.stop();
  const current = (animator = new FaceAnimator(renderer));
  current.start();
  const panel = document.createElement('div');
  panel.className = 'anim-test';
  panel.style.cssText = 'display:flex;gap:6px;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:3px';
  const input = document.createElement('input');
  input.value = 'Hey! Ready to fly? Let’s go.';
  input.setAttribute('aria-label', 'Line to say');
  input.className = 'cd-roll-select';
  input.style.cssText = 'flex:1 0 130px;width:200px';
  const btn = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = 'cd-btn cd-btn-small';
    b.onclick = run;
    return b;
  };
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.className = 'sprite-status';
  const sound = soundTalk(current, (message) => (status.textContent = message));
  const talk = () => {
    sound.stop();
    void current.talk(input.value);
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && talk());
  const reactions = PLACEHOLDER_EXPRESSIONS.filter((e) => e.id !== 'neutral');
  panel.append(input, btn('Talk', talk), sound.element, status, ...reactions.map((e) => btn(e.label, () => void current.react(e.id, 1600))));
  document.querySelector('.cd-stage-footer')?.append(panel);
  const dispose = renderer.dispose.bind(renderer);
  renderer.dispose = () => {
    sound.dispose();
    current.stop();
    panel.remove();
    dispose();
  };
}

// Handy in the browser console: designer.store.get()
(window as unknown as { designer: Designer }).designer = designer;
