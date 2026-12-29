/**
 * The PSX look: low-poly characters in the style of late-1990s games, on a
 * budget of 1,357 triangles, a 512 px texture for body and clothes and a
 * 256 px one for the hair, all painted in code. Two bodies share one texture
 * layout, so every garment and hairstyle fits both. They take the character's
 * colors, face parts, expression and face paint, and play every clip of the
 * Humanoid rig. Armor, hats, glasses and jewelry don't show here yet.
 */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { BuildContext, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS, HUMANOID_CLIP_SHOULDERS, humanoidAnimations } from '../humanoid/animations';
import { HUMANOID_PROPS } from '../humanoid/props';
import { buildHumanoidSkeleton, humanoidJoints } from '../humanoid/rig';
import { OPTION_SHOTS } from '../placeholder/icons';
import type { Reshape } from '../lowpoly/body';
import { drawFace } from '../placeholder/face';
import { SkinLayer, jointsOf } from '../skin/layer';
import { HUMANOID_FACE_SPACE } from '../humanoid';
import { raceStature } from '../placeholder/races';
import { placeholderRegistry } from '../placeholder/registry';
import { reshapeCm } from '../lowpoly/figure';
import { PSX_TINTS, psxColors } from './colors';
import { figureOf } from './figures';
import { SHAPE_SLOTS, psxModel } from './model';
import { PSX_FACE_LAYOUT, PSX_MAN_LAYOUT, paintBody, paintHair, paintScalp, placeFace } from './paint';
import { BODY_SIZE, HAIR_SIZE } from './regions';
import { PSX_HAIR } from './hair';
import { PSX_CLOTHES, outfitOf } from './wear';

export { psxModel } from './model';
export { PSX_HAIR } from './hair';
export { PSX_CLOTHES } from './wear';

const canvas = (size: number): HTMLCanvasElement | null => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
};

/** Chunky pixels up close, no shimmer far away. */
function pixelated<T extends THREE.Texture>(texture: T): T {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const lit = (map: THREE.Texture | null) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 });

/** Paints the hair's texture again when the hair color changes. */
class HairPaint {
  private readonly canvas = canvas(HAIR_SIZE);
  readonly texture = this.canvas ? pixelated(new THREE.CanvasTexture(this.canvas)) : null;
  private key = '';

  update(character: CharacterData): void {
    const colors = psxColors(character.tints);
    const { hair } = character.parts;
    const key = `${!!hair} ${hair ? colors.hair : colors.skin}`;
    if (key === this.key) return;
    this.key = key;
    const ctx = this.canvas?.getContext('2d');
    if (!ctx || !this.texture) return;
    if (hair) paintHair(ctx, colors);
    else paintScalp(ctx, colors);
    this.texture.needsUpdate = true;
  }
}

/** Where a character shows bare skin on its texture: white there, black on clothes. */
class BareSkin {
  private readonly canvas = canvas(BODY_SIZE);
  readonly texture = pixelated(new THREE.Texture(this.canvas ?? undefined));
  private key = '';

  constructor() {
    this.texture.colorSpace = THREE.NoColorSpace;
  }

  update(character: CharacterData): void {
    if (!character.skin?.details?.some((d) => d.area !== 'face')) return;
    const outfit = outfitOf(character.parts);
    const key = JSON.stringify(outfit);
    const ctx = this.canvas?.getContext('2d', { willReadFrequently: true });
    if (key === this.key || !ctx) return;
    this.key = key;
    // Skin is what changes with the skin color.
    const painted = ['#000000', '#ffffff'].map((skin) => {
      paintBody(ctx, { ...psxColors(character.tints), skin }, outfit);
      return ctx.getImageData(0, 0, BODY_SIZE, BODY_SIZE);
    }) as [ImageData, ImageData];
    const [{ data: dark }, light] = painted;
    for (let i = 0; i < dark.length; i += 4) {
      const bare = Math.min(255, 2.2 * Math.abs(light.data[i]! - dark[i]!));
      light.data.set([bare, bare, bare, 255], i);
    }
    ctx.putImageData(light, 0, 0);
    this.texture.needsUpdate = true;
  }
}

function widen(g: THREE.BufferGeometry, reshape: Reshape): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...(reshape(p.getX(i) * 100, p.getY(i) * 100, p.getZ(i) * 100).map((v) => v / 100) as THREE.Vector3Tuple));
  return g;
}

const HEAD_SCALE = 1.08;
/** The Humanoid's neck is long for her: her head sits this much lower than the rig's, meters. */
const HEAD_DROP = 0.06;

function build(ctx: BuildContext, id: string): THREE.Object3D {
  const figure = figureOf(id);
  const model = psxModel(ctx.character.parts);
  const reshape = reshapeCm(id);
  /** The heroine is modeled on her own joints; the man takes the body type's build. */
  const shaped = (g: THREE.BufferGeometry) => (figure === 'man' ? widen(g, reshape) : g);
  const { root, skeleton: own } = buildHumanoidSkeleton(reshape);
  const byName = new Map(own.bones.map((b) => [b.name, b]));
  const at = new Map<string, THREE.Vector3>(Object.entries(humanoidJoints(reshape)));
  const springs = model.joints.map(({ name, parent, at: point, spring }) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.userData.spring = { ...spring };
    const position = new THREE.Vector3(...point).multiplyScalar(0.01);
    bone.position.subVectors(position, at.get(parent)!);
    byName.get(parent)!.add(bone);
    byName.set(name, bone);
    at.set(name, position);
    return bone;
  });
  // A slightly large head, as models of this size usually have.
  byName.get('head')!.scale.setScalar(HEAD_SCALE);
  const bones = [...own.bones, ...springs];
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => new THREE.Matrix4().makeTranslation(at.get(b.name)!.clone().negate())));
  const names = bones.map((b) => b.name);
  // After binding, so everything on the head comes along and the neck shortens.
  byName.get('head')!.position.y -= HEAD_DROP;

  // The renderer owns the body's texture (it also carries the face); only the way it is lit is ours.
  const map = (ctx.textureMaterial() as THREE.MeshToonMaterial).map;
  const hair = new HairPaint();
  hair.update(ctx.character);
  const body = new THREE.SkinnedMesh(shaped(model.body.geometry(names)), lit(map && pixelated(map)));
  const locks = new THREE.SkinnedMesh(shaped(model.hair.geometry(names)), lit(hair.texture));
  locks.material.addEventListener('dispose', () => hair.texture?.dispose());
  body.name = 'psx';
  locks.name = 'psxHair';
  body.add(root, locks);
  body.userData.hairPaint = hair;
  // Tattoos and the like on the body, in the texture's coarse pixels. The face's are painted with the face.
  const bare = new BareSkin();
  const { cmPerUnit, centerY } = HUMANOID_FACE_SPACE;
  const skin = new SkinLayer(jointsOf(Object.fromEntries(at)), {
    size: 768,
    pixelated: true,
    bare: { value: bare.texture },
    face: { unit: [cmPerUnit / 100, cmPerUnit / 100], at: [centerY / 100, 128] },
  });
  skin.prepare(body.geometry, names);
  skin.patch(body.material).addEventListener('dispose', () => {
    skin.dispose();
    bare.texture.dispose();
  });
  body.userData.skin = skin;
  body.userData.paintDetails = (character: CharacterData) => {
    bare.update(character);
    skin.update(character);
  };
  body.userData.paintDetails(ctx.character);
  for (const mesh of [body, locks]) {
    mesh.frustumCulled = false; // bones move it past its bind-pose bounds
    mesh.bind(skeleton, new THREE.Matrix4());
  }
  return body;
}

/** The painted body without a face, kept so that a blink doesn't repaint the clothes. */
const bare = new WeakMap<HTMLCanvasElement, { canvas: HTMLCanvasElement; key: string }>();

const parts: Record<string, ThreeBinding> = {};
for (const { id, slot } of placeholderRegistry.parts) {
  if (slot === 'body') parts[id] = { kind: 'procedural', variantsBy: [...SHAPE_SLOTS], build: (ctx) => build(ctx, id) };
  else if (slot === 'eyes' || slot === 'brows' || slot === 'mouth') parts[id] = { kind: 'face' };
  // Part of the body's own mesh and texture.
  else if (['race', 'heritage', 'beard'].includes(slot) || id === 'acc.scarf' || PSX_CLOTHES.includes(id) || PSX_HAIR.includes(id)) parts[id] = { kind: 'texture' };
}

/** Heads are larger here than in the other looks, and their features closer together. */
const icons = Object.fromEntries(
  Object.entries(OPTION_SHOTS).map(([slot, shot]) => [slot, shot.unit === 'head' ? { ...shot, size: shot.size * 0.8, up: (shot.up ?? 0) * 0.8 } : shot]),
);
Object.assign(icons, {
  eyes: { ...OPTION_SHOTS.eyes, size: 0.4, up: 0.01 },
  brows: { ...OPTION_SHOTS.brows, size: 0.42, up: 0.05 },
  mouth: { ...OPTION_SHOTS.mouth, size: 0.4, up: -0.2 },
});

export const psxPack: ThreePack = {
  registry: 'placeholder',
  renderer: 'three',
  camera: { position: [0, 1.15, 4.6], target: [0, 0.95, 0], fov: 30, minDistance: 0.6, head: { position: [0.25, 1.68 - HEAD_DROP, 1.35], target: [0, 1.65 - HEAD_DROP, 0] } },
  icons,
  anchors: {
    head: { position: [0, 1.7 - HEAD_DROP, 0.006], bone: 'head' },
    crown: { position: [0, 1.835 - HEAD_DROP, -0.01], bone: 'head' },
    eyes: { position: [0, 1.69 - HEAD_DROP, 0.1], bone: 'head' },
    earL: { position: [0.078, 1.665 - HEAD_DROP, 0], bone: 'head' },
    earR: { position: [-0.078, 1.665 - HEAD_DROP, 0], bone: 'head' },
    neck: { position: [0, 1.5, 0.01], bone: 'neck' },
  },
  stature: raceStature,
  animations: humanoidAnimations(),
  animationInfo: HUMANOID_ANIMATIONS,
  props: HUMANOID_PROPS,
  clipShoulders: HUMANOID_CLIP_SHOULDERS,
  idleAnimation: 'idle',
  tPoseAnimation: 'tPose',
  face: {
    size: 512,
    draw: (ctx, character, options) => drawFace(ctx, character, { ...options, layout: figureOf(character.parts.body) === 'man' ? PSX_MAN_LAYOUT : PSX_FACE_LAYOUT, features: ['eyes', 'brows', 'mouth'] }),
  },
  texture: {
    size: BODY_SIZE,
    tintChannels: [...PSX_TINTS],
    draw: (ctx, character, { face }) => {
      const colors = psxColors(character.tints);
      const outfit = outfitOf(character.parts);
      const key = JSON.stringify([outfit, colors]);
      let kept = bare.get(ctx.canvas);
      if (!kept) bare.set(ctx.canvas, (kept = { canvas: canvas(BODY_SIZE)!, key: '' }));
      const under = kept.canvas.getContext('2d');
      if (!under) return;
      if (kept.key !== key) {
        kept.key = key;
        paintBody(under, colors, outfit);
      }
      ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
      ctx.drawImage(kept.canvas, 0, 0);
      if (face) placeFace(ctx, face);
    },
  },
  // Head, chest and shoulders, for the ponytail and the scarf (meters).
  springColliders: [
    { position: [0, 1.705 - HEAD_DROP, 0.006], radius: 0.095, bone: 'head' },
    { position: [0, 1.3, -0.005], radius: 0.1, bone: 'chest' },
    { position: [0, 1.36, -0.035], radius: 0.09, bone: 'chest' },
    { position: [0.08, 1.38, -0.01], radius: 0.075, bone: 'chest' },
    { position: [-0.08, 1.38, -0.01], radius: 0.075, bone: 'chest' },
  ],
  parts,
  update: (root, character) => {
    root.traverse((o) => {
      (o.userData.hairPaint as HairPaint | undefined)?.update(character);
      (o.userData.paintDetails as ((character: CharacterData) => void) | undefined)?.(character);
    });
  },
};
