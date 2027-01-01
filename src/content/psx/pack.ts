/**
 * What the painted looks share: a small skinned body whose clothes are painted
 * on one texture, hair with a texture of its own, solid pieces on top. A look
 * says what the shapes are, how they are painted and how they take light.
 */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { BuildContext, FaceDrawOptions, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS, HUMANOID_CLIP_SHOULDERS, humanoidAnimations } from '../humanoid/animations';
import { HUMANOID_PROPS } from '../humanoid/props';
import { humanoidRig, type Warp } from '../humanoid/physique';
import { HUMANOID_BONES, buildHumanoidSkeleton, humanoidJoints } from '../humanoid/rig';
import { OPTION_SHOTS } from '../placeholder/icons';
import type { Reshape } from '../lowpoly/body';
import { bodyKey, physiqueOf } from '../placeholder/bodies';
import { SkinLayer, jointsOf } from '../skin/layer';
import { HUMANOID_FACE_SPACE } from '../humanoid';
import { raceStature } from '../placeholder/races';
import { placeholderRegistry } from '../placeholder/registry';
import { shapingOf } from '../lowpoly/figure';
import { PSX_TINTS, psxColors, type PsxColors } from './colors';
import { figureOf, type PsxFigure } from './figures';
import { SHAPE_SLOTS, type PsxModel } from './model';
import { placeFace } from './paint';
import { BODY_SIZE, HAIR_SIZE } from './regions';
import { PSX_CLOTHES, outfitOf, type Outfit } from './wear';
import { PSX_WORN, WORN_SLOTS, wornSculpt } from './worn';

const canvas = (size: number): HTMLCanvasElement | null => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
};

/** Chunky pixels up close, no shimmer far away. */
function pixelated<T extends THREE.Texture>(texture: T, hard = false): T {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = hard ? THREE.NearestMipmapLinearFilter : THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

type Ctx = CanvasRenderingContext2D;

export interface PaintedLook {
  /** Names the meshes. */
  id: string;
  model(parts: CharacterData['parts']): PsxModel;
  hair: readonly string[];
  /** The size of the head against the rig's, and how many meters lower it sits. */
  headScale: number;
  headDrop: number;
  /** How much larger the head is on some bodies. */
  heads?: Record<string, number>;
  /** Takes the light its own way; the picture is cut out where it is see-through. */
  material(map: THREE.Texture | null): THREE.Material;
  paintBody(ctx: Ctx, colors: PsxColors, outfit: Outfit): void;
  paintHair(ctx: Ctx, colors: PsxColors, id: string): void;
  paintScalp(ctx: Ctx, colors: PsxColors): void;
  drawFace(ctx: Ctx, character: CharacterData, options: FaceDrawOptions, figure: PsxFigure): void;
  /** How much wider masks are than on the PSX head, and worn pieces that sit elsewhere on it. */
  cheeks?: number;
  fits?: Parameters<typeof wornSculpt>[3];
  /** Armor, hats and other solid pieces: a mesh, and how to color it again. `used`: the triangles of body and hair. */
  worn(sculpt: ReturnType<typeof wornSculpt>, bones: readonly string[], character: CharacterData, used: number): { mesh: THREE.SkinnedMesh; paint(character: CharacterData): void };
  /** More meshes on the same bones, like an outline. */
  over?(meshes: readonly THREE.SkinnedMesh[]): THREE.SkinnedMesh[];
  /** Harder pixels from far away too. */
  hard?: boolean;
  /** Side of the square the face is drawn on (default 512). */
  faceSize?: number;
  /** Where the PSX head's heights (centimeters) are on this head. */
  onHead?(y: number): number;
}

/** Paints the hair's texture again when the hair color changes. */
class HairPaint {
  private readonly canvas = canvas(HAIR_SIZE);
  readonly texture: THREE.CanvasTexture | null;
  constructor(private readonly look: PaintedLook) {
    this.texture = this.canvas ? pixelated(new THREE.CanvasTexture(this.canvas), look.hard) : null;
  }
  private key = '';

  update(character: CharacterData): void {
    const colors = psxColors(character.tints);
    const { hair } = character.parts;
    const key = `${hair} ${hair ? colors.hair : colors.skin}`;
    if (key === this.key) return;
    this.key = key;
    const ctx = this.canvas?.getContext('2d');
    if (!ctx || !this.texture) return;
    if (hair) this.look.paintHair(ctx, colors, hair);
    else this.look.paintScalp(ctx, colors);
    this.texture.needsUpdate = true;
  }
}

/** Where a character shows bare skin on its texture: white there, black on clothes. */
class BareSkin {
  private readonly canvas = canvas(BODY_SIZE);
  readonly texture = pixelated(new THREE.Texture(this.canvas ?? undefined));
  private key = '';

  constructor(private readonly look: PaintedLook) {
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
      this.look.paintBody(ctx, { ...psxColors(character.tints), skin }, outfit);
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

/** Takes a skinned mesh in meters to the build and proportions of `warp`, by its own weights. */
function warped(g: THREE.BufferGeometry, warp: Warp, onBody: readonly number[]): THREE.BufferGeometry {
  if (warp.plain) return g;
  const [p, index, weight] = ['position', 'skinIndex', 'skinWeight'].map((n) => g.getAttribute(n) as THREE.BufferAttribute) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
  const to = warp.points(Array.from(p.array, (v) => v * 100), Array.from(index.array, (b) => onBody[b]!), weight.array);
  p.copyArray(to.map((v) => v / 100));
  return g;
}

/** Moves what sits on the head to where this head has its eyes and crown. */
function fitHead(s: ReturnType<typeof wornSculpt>, onHead: (y: number) => number): void {
  const own = new Set(['head']);
  for (const joint of s.joints) {
    if (!own.has(joint.parent)) continue;
    own.add(joint.name);
    joint.at = [joint.at[0], onHead(joint.at[1]), joint.at[2]];
  }
  for (let i = 0; i < s.corners; i++) if (s.weights[i]!.every(([bone]) => own.has(bone))) s.position[i * 3 + 1] = onHead(s.position[i * 3 + 1]!);
}

function build(look: PaintedLook, ctx: BuildContext, id: string): THREE.Object3D {
  const figure = figureOf(id);
  const model = look.model(ctx.character.parts);
  const { reshape, modeled, warp } = shapingOf({ parts: { body: id }, shape: ctx.character.shape });
  /** The heroine is modeled on her own joints; the man takes the modeled body's width. Then both take the build and the sliders. */
  const shaped = (g: THREE.BufferGeometry) => warped(figure === 'man' ? widen(g, modeled) : g, warp, onBody);
  const { root, skeleton: own } = buildHumanoidSkeleton(reshape);
  const byName = new Map(own.bones.map((b) => [b.name, b]));
  const at = new Map<string, THREE.Vector3>(Object.entries(humanoidJoints(reshape)));
  /** Every bone's place in `HUMANOID_BONES`; a spring joint goes where the bone it hangs on goes. */
  const onBody = own.bones.map((_, i) => i);
  const springs = model.joints.map(({ name, parent, at: rest, spring }) => {
    const carrier = onBody[[...byName.keys()].indexOf(parent)]!;
    onBody.push(carrier);
    const point = warp.byBone(HUMANOID_BONES[carrier]!, rest);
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
  // Solid things on top, already placed on this body.
  const worn = wornSculpt(ctx.character, reshape, look.cheeks, look.fits);
  if (look.onHead) fitHead(worn, look.onHead);
  for (const { name, parent, at: rest, spring } of worn.joints) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.userData.spring = { ...spring };
    const position = new THREE.Vector3(...rest).multiplyScalar(0.01);
    bone.position.subVectors(position, at.get(parent)!);
    byName.get(parent)!.add(bone);
    byName.set(name, bone);
    at.set(name, position);
    springs.push(bone);
  }
  byName.get('head')!.scale.setScalar(look.headScale * (look.heads?.[id] ?? 1));
  const bones = [...own.bones, ...springs];
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => new THREE.Matrix4().makeTranslation(at.get(b.name)!.clone().negate())));
  const names = bones.map((b) => b.name);
  // After binding, so everything on the head comes along and the neck shortens.
  byName.get('head')!.position.y -= look.headDrop;

  // The renderer owns the body's texture (it also carries the face); only the way it is lit is ours.
  const map = (ctx.textureMaterial() as THREE.MeshToonMaterial).map;
  const hair = new HairPaint(look);
  hair.update(ctx.character);
  const body = new THREE.SkinnedMesh(shaped(model.body.geometry(names)), look.material(map && pixelated(map, look.hard)));
  const locks = new THREE.SkinnedMesh(shaped(model.hair.geometry(names)), look.material(hair.texture));
  locks.material.addEventListener('dispose', () => hair.texture?.dispose());
  body.name = look.id;
  body.position.y = -warp.floor / 100; // stands on the floor
  locks.name = `${look.id}Hair`;
  body.add(root, locks);
  body.userData.hairPaint = hair;
  // Tattoos and the like on the body, in the texture's coarse pixels. The face's are painted with the face.
  const bare = new BareSkin(look);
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
  body.userData.paintedFace = true; // expressions are on its texture
  body.material.userData.plain = true;
  body.userData.paintDetails = (character: CharacterData) => {
    bare.update(character);
    skin.update(character);
  };
  body.userData.paintDetails(ctx.character);
  const meshes: THREE.SkinnedMesh[] = [body, locks];
  if (worn.corners) {
    const { mesh, paint } = look.worn(worn, names, ctx.character, model.body.triangles + model.hair.triangles);
    mesh.name = `${look.id}Worn`;
    paint(ctx.character);
    mesh.userData.paintWorn = paint;
    body.add(mesh);
    meshes.push(mesh);
  }
  for (const mesh of look.over?.(meshes) ?? []) {
    body.add(mesh);
    meshes.push(mesh);
  }
  for (const mesh of meshes) {
    mesh.frustumCulled = false; // bones move it past its bind-pose bounds
    mesh.bind(skeleton, new THREE.Matrix4());
  }
  return body;
}

/** A look as a pack for the 3D renderer. */
export function paintedPack(look: PaintedLook): ThreePack {
  /** The painted body without a face, kept so that a blink doesn't repaint the clothes. */
  const bare = new WeakMap<HTMLCanvasElement, { canvas: HTMLCanvasElement; key: string }>();

  const parts: Record<string, ThreeBinding> = {};
  for (const { id, slot } of placeholderRegistry.parts) {
    if (slot === 'body') parts[id] = { kind: 'procedural', variantsBy: [...SHAPE_SLOTS, ...WORN_SLOTS], variantKey: (character) => [bodyKey(character), ...(character.piecesOff ?? [])].join(), build: (ctx) => build(look, ctx, id) };
    else if (slot === 'eyes' || slot === 'brows' || slot === 'mouth') parts[id] = { kind: 'face' };
    // Part of the body's own mesh and texture.
    else if (['race', 'heritage', 'beard'].includes(slot) || id === 'acc.scarf' || id === 'chest.apron' || PSX_CLOTHES.includes(id) || look.hair.includes(id) || PSX_WORN.includes(id)) parts[id] = { kind: 'texture' };
  }

  const high = (m: number) => (look.onHead ? look.onHead(m * 100) / 100 : m) - look.headDrop;
  const anchors: Record<string, { position: THREE.Vector3Tuple; bone: string }> = {
    head: { position: [0, high(1.7), 0.006], bone: 'head' },
    crown: { position: [0, high(1.835), -0.01], bone: 'head' },
    eyes: { position: [0, high(1.69), 0.1], bone: 'head' },
    earL: { position: [0.078, high(1.665), 0], bone: 'head' },
    earR: { position: [-0.078, high(1.665), 0], bone: 'head' },
    neck: { position: [0, 1.5, 0.01], bone: 'neck' },
  };

  /** Heads are larger here than in the other looks, and their features closer together; where the head is shorter, less so. */
  const [near, down, wide] = look.onHead ? [0.68, 0.1, 1.16] : [0.8, 0, 1];
  const icons = Object.fromEntries(
    Object.entries(OPTION_SHOTS).map(([slot, shot]) => [slot, shot.unit === 'head' ? { ...shot, size: shot.size * near, up: (shot.up ?? 0) * 0.8 - down } : shot]),
  );
  Object.assign(icons, {
    eyes: { ...OPTION_SHOTS.eyes, size: 0.4 * wide, up: 0.01 },
    brows: { ...OPTION_SHOTS.brows, size: 0.42 * wide, up: 0.05 },
    mouth: { ...OPTION_SHOTS.mouth, size: 0.4 * wide, up: -0.2 },
  });

  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: { position: [0, 1.15, 4.6], target: [0, 0.95, 0], fov: 30, minDistance: 0.6, head: { position: look.onHead ? [0.19, high(1.68), 1] : [0.25, high(1.68), 1.35], target: [0, high(1.65), 0] } },
    anchors,
    icons,
    stature: raceStature,
    rig: (character) => humanoidRig(physiqueOf(character), anchors),
    animations: humanoidAnimations(),
    animationInfo: HUMANOID_ANIMATIONS,
    props: HUMANOID_PROPS,
    clipShoulders: HUMANOID_CLIP_SHOULDERS,
    idleAnimation: 'idle',
    tPoseAnimation: 'tPose',
    face: {
      size: look.faceSize ?? 512,
      draw: (ctx, character, options) => look.drawFace(ctx, character, options, figureOf(character.parts.body)),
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
          look.paintBody(under, colors, outfit);
        }
        ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
        ctx.drawImage(kept.canvas, 0, 0);
        if (face) placeFace(ctx, face);
      },
    },
    // Head, chest and shoulders, for the ponytail and the scarf (meters).
    springColliders: [
      { position: [0, 1.705 - look.headDrop, 0.006], radius: 0.095, bone: 'head' },
      { position: [0, 1.3, -0.005], radius: 0.1, bone: 'chest' },
      { position: [0, 1.36, -0.035], radius: 0.09, bone: 'chest' },
      { position: [0.08, 1.38, -0.01], radius: 0.075, bone: 'chest' },
      { position: [-0.08, 1.38, -0.01], radius: 0.075, bone: 'chest' },
    ],
    parts,
    update: (root, character) => {
      root.traverse((o) => {
        (o.userData.hairPaint as HairPaint | undefined)?.update(character);
        (o.userData.paintWorn as ((character: CharacterData) => void) | undefined)?.(character);
        (o.userData.paintDetails as ((character: CharacterData) => void) | undefined)?.(character);
      });
    },
  };
}
