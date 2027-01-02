/**
 * The frame: one standard body, and outfits cut off finished characters that
 * go on over it (assets-src/frame builds the files in public/frame). Every
 * piece is skinned to the same bones, so a character is the body, a head and
 * whatever it wears, on one skeleton.
 *
 * Under a garment the body's triangles are left out, so nothing pokes through.
 * The soft parts of the chest and hips are bones; garments carry their weights
 * too, so it is the clothes that move, each as much as its cloth gives.
 *
 * Everything the maker needs is in frame.json and the GLB files, in metres and
 * with plain names, so a game engine can read the same files.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CharacterData, Credit } from '../../core';
import { SoftBodies, type SoftBodyDef } from '../../renderers/three/softbody';
import type { BodyRig, BuildContext, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS } from '../humanoid/animations';
import { Warp, recent } from '../humanoid/physique';
import { HUMANOID_PROPS } from '../humanoid/props';
import { animationsFor, clipShouldersFor, propsFor } from '../humanoid/retarget';
import { HUMANOID_BONES, PARENT, type BindPose, type HumanoidBone } from '../humanoid/rig';
import { bodyKey, isFemale, physiqueOf, type Physique } from '../placeholder/bodies';
import { OPTION_SHOTS } from '../placeholder/icons';
import { raceStature } from '../placeholder/races';
import { placeholderRegistry } from '../placeholder/registry';

type Vec3 = [number, number, number];

/** A soft part as frame.json has it: a soft body and the slider that sizes it. */
interface SoftPart extends SoftBodyDef {
  part: 'bust' | 'glutes';
}

export interface FramePart {
  slot: string;
  file: string;
  mesh: string;
  triangles: number;
  /** Triangles of the body it covers: one bit each, base64. */
  hides?: string;
  /** How much of the soft parts' movement its cloth lets through, 0 to 1. */
  soft?: Partial<Record<SoftPart['part'], number>>;
}

export interface FrameManifest {
  version: number;
  bones: string[];
  joints: Record<string, Vec3>;
  tips: Record<string, Vec3>;
  soft: SoftPart[];
  files: Record<string, { model: string; skin: string; skinColor: Vec3; credit: { author: string; license: string; licenseUrl: string; url: string } }>;
  body: { file: string; mesh: string; triangles: number };
  /** Underwear: each piece is worn unless something is worn in its `unless` slot. */
  under?: { unless: string; file: string; mesh: string; triangles: number; soft?: FramePart['soft'] }[];
  parts: Record<string, FramePart>;
}

interface Picture {
  image: CanvasImageSource;
  size: number;
  /** Where it is skin, 0 to 255 per pixel. */
  skin: Uint8ClampedArray | null;
  color: Vec3;
}

export interface Frame {
  manifest: FrameManifest;
  meshes: Map<string, THREE.BufferGeometry>;
  pictures: Map<string, Picture>;
}

/** The slots whose parts are pieces of the frame. The head comes with the hair: faces are painted on, under the fringe. */
export const FRAME_SLOTS = ['hair', 'top', 'bottom', 'shoes'] as const;
const DEFAULT_HEAD = 'hair.updo';
/** What the sliders do at 1, as a share of the part's size. */
export const FRAME_REACH = { bust: 0.45, glutes: 0.35, thighs: 0.25 };
/** The frame's own body has the swimmer's proportions: other builds are measured against her. */
const OWN = 'body.female-swimmer';

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });

/** Reads frame.json and the files it names from a folder (ending in a slash). */
export async function loadFrame(base: string): Promise<Frame> {
  const manifest = (await (await fetch(`${base}frame.json`)).json()) as FrameManifest;
  const meshes = new Map<string, THREE.BufferGeometry>();
  const pictures = new Map<string, Picture>();
  await Promise.all(
    Object.entries(manifest.files).map(async ([name, file]) => {
      const [gltf, mask] = await Promise.all([new GLTFLoader().loadAsync(base + file.model), loadImage(base + file.skin)]);
      let picture: Picture | undefined;
      gltf.scene.traverse((node) => {
        const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
        if (!mesh.isMesh) return;
        meshes.set(`${name}/${mesh.name}`, mesh.geometry);
        const image = mesh.material.map?.image as (CanvasImageSource & { width: number }) | undefined;
        if (image && !picture) picture = { image, size: image.width, skin: null, color: file.skinColor };
      });
      if (!picture) throw new Error(`No picture in ${file.model}`);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = picture.size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(mask, 0, 0, picture.size, picture.size);
      const pixels = ctx.getImageData(0, 0, picture.size, picture.size).data;
      picture.skin = new Uint8ClampedArray(picture.size * picture.size);
      for (let i = 0; i < picture.skin.length; i++) picture.skin[i] = pixels[i * 4]!;
      pictures.set(name, picture);
    }),
  );
  return { manifest, meshes, pictures };
}

/** A picture with its skin in another color. The painted light and shade stay. */
function tinted(picture: Picture, tint: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = picture.size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(picture.image, 0, 0);
  const by = [1, 3, 5].map((at, i) => parseInt(tint.slice(at, at + 2), 16) / 255 / Math.max(picture.color[i]!, 0.02));
  if (picture.skin && by.some((k) => Math.abs(k - 1) > 0.01)) {
    const data = ctx.getImageData(0, 0, picture.size, picture.size);
    const p = data.data;
    for (let i = 0; i < picture.skin.length; i++) {
      const k = picture.skin[i]! / 255;
      if (!k) continue;
      for (let c = 0; c < 3; c++) p[i * 4 + c] = p[i * 4 + c]! * (1 + (by[c]! - 1) * k);
    }
    ctx.putImageData(data, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // as in the GLB files
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const clamp = (v: number | undefined) => Math.min(1, Math.max(-1, v ?? 0));

/** The body's proportions against the frame's own. */
function physiqueOn(character: Pick<CharacterData, 'parts' | 'shape'>): Physique {
  const now = physiqueOf(character);
  const own = physiqueOf({ parts: { body: OWN } });
  const pair = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [a[0] / b[0], a[1] / b[1]];
  return {
    chest: pair(now.chest, own.chest), waist: pair(now.waist, own.waist), hips: pair(now.hips, own.hips),
    neck: now.neck / own.neck, arm: now.arm / own.arm, leg: now.leg / own.leg, armLength: now.armLength / own.armLength, legLength: now.legLength / own.legLength,
  };
}

/** Sizes of the soft parts and the thighs: the sliders, and a flat chest for men's builds. */
function sizesOf(character: Pick<CharacterData, 'parts' | 'shape'>): { bust: number; glutes: number; thighs: number } {
  const female = isFemale(character.parts);
  return {
    bust: female ? 1 + FRAME_REACH.bust * clamp(character.shape?.bust) : 0.3,
    glutes: (female ? 1 : 0.8) + FRAME_REACH.glutes * clamp(character.shape?.glutes),
    thighs: (female ? 1 : 0.88) + FRAME_REACH.thighs * clamp(character.shape?.thighs),
  };
}

interface Shaping {
  warp: Warp;
  sizes: ReturnType<typeof sizesOf>;
  bind: BindPose;
  soft: SoftPart[];
}

const shapings = recent<Shaping>(8);
const shapeKey = (character: Pick<CharacterData, 'parts' | 'shape'>) => [bodyKey(character), isFemale(character.parts), ...(['bust', 'glutes', 'thighs'] as const).map((id) => clamp(character.shape?.[id]).toFixed(3))].join();

function shapingOf(frame: FrameManifest, character: Pick<CharacterData, 'parts' | 'shape'>): Shaping {
  return shapings(shapeKey(character), () => {
    const joints = Object.fromEntries(HUMANOID_BONES.map((b) => [b, frame.joints[b]!])) as Record<HumanoidBone, Vec3>;
    const warp = new Warp(joints, physiqueOn(character));
    const sizes = sizesOf(character);
    const bind: BindPose = {
      joints: Object.fromEntries(HUMANOID_BONES.map((b) => [b, new THREE.Vector3(...warp.joints[b])])) as BindPose['joints'],
      tips: Object.fromEntries(Object.entries(frame.tips).map(([b, p]) => [b, new THREE.Vector3(...warp.byBone(b as HumanoidBone, p))])),
      floor: warp.floor,
    };
    const soft = frame.soft.map((def) => {
      const k = sizes[def.part];
      const moved = warp.soft(def) as SoftPart;
      return { ...moved, radii: moved.radii.map((r) => r * (0.6 + 0.4 * k)) as Vec3, depth: moved.depth * k };
    });
    return { warp, sizes, bind, soft };
  });
}

/** A piece's points on this body: the soft parts and thighs sized first, then the build and the sliders. */
function shaped(frame: FrameManifest, source: THREE.BufferGeometry, { warp, sizes }: Shaping): THREE.BufferGeometry {
  const geometry = source.clone();
  const position = Float32Array.from(source.getAttribute('position').array);
  const index = source.getAttribute('skinIndex').array;
  const weight = source.getAttribute('skinWeight').array;
  const first = HUMANOID_BONES.length;
  const thigh = (['leftUpperLeg', 'rightUpperLeg'] as const).map((b) => {
    const [a, to] = [new THREE.Vector3(...frame.joints[b]!), new THREE.Vector3(...frame.joints[b.replace('Upper', 'Lower')]!)];
    return { bone: HUMANOID_BONES.indexOf(b), a, axis: to.sub(a).normalize() };
  });
  const p = new THREE.Vector3();
  const along = new THREE.Vector3();
  for (let i = 0; i < position.length / 3; i++) {
    p.fromArray(position, i * 3);
    for (let k = 0; k < 4; k++) {
      const w = weight[i * 4 + k]!;
      const bone = index[i * 4 + k]!;
      if (!w) continue;
      if (bone >= first) {
        const def = frame.soft[bone - first]!;
        const by = 1 + (sizes[def.part] - 1) * Math.min(1, w * 1.5); // the whole mound, not only its tip
        p.set(def.center[0] + (p.x - def.center[0]) * by, def.center[1] + (p.y - def.center[1]) * (1 + (by - 1) * 0.5), def.center[2] + (p.z - def.center[2]) * by);
      } else {
        const leg = thigh.find((t) => t.bone === bone);
        if (!leg || sizes.thighs === 1) continue;
        along.copy(leg.axis).multiplyScalar(p.clone().sub(leg.a).dot(leg.axis)).add(leg.a);
        p.sub(along).multiplyScalar(1 + (sizes.thighs - 1) * w).add(along);
      }
    }
    p.toArray(position, i * 3);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(warp.points(position, index, weight), 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/** What the character wears of the frame, by slot. There is always a head. */
export function wornOf(frame: FrameManifest, character: Pick<CharacterData, 'parts'>): [string, FramePart][] {
  const out: [string, FramePart][] = [];
  for (const slot of FRAME_SLOTS) {
    const asked = character.parts[slot];
    // A part the frame has no piece for yet is shown as the slot's first piece, so nobody stands there undressed.
    const id = asked && frame.parts[asked]?.slot === slot ? asked : slot === 'hair' ? DEFAULT_HEAD : asked ? Object.keys(frame.parts).find((other) => frame.parts[other]!.slot === slot) : undefined;
    if (id) out.push([id, frame.parts[id]!]);
  }
  return out;
}

/** The underwear that shows with these parts: nothing stands in its slot. */
export function underOf(frame: FrameManifest, worn: readonly FramePart[]): NonNullable<FrameManifest['under']> {
  return (frame.under ?? []).filter((piece) => !worn.some((part) => part.slot === piece.unless));
}

/** Which of the body's triangles show under these parts. */
export function bodyShown(frame: FrameManifest, worn: readonly FramePart[]): Uint8Array {
  const shown = new Uint8Array(frame.body.triangles).fill(1);
  for (const part of worn) {
    if (!part.hides) continue;
    const bits = atob(part.hides);
    for (let t = 0; t < shown.length; t++) if ((bits.charCodeAt(t >> 3) >> (t & 7)) & 1) shown[t] = 0;
  }
  return shown;
}

/** How freely each soft part moves in these clothes: the stiffest cloth over it decides. */
export function softnessOf(worn: readonly Pick<FramePart, 'soft'>[]): Record<SoftPart['part'], number> {
  const give = (part: SoftPart['part']) => Math.min(1, ...worn.map((w) => w.soft?.[part] ?? 1));
  return { bust: give('bust'), glutes: give('glutes') };
}

interface Built {
  bodies: SoftBodies;
  bones: THREE.Bone[];
  give: Record<SoftPart['part'], number>;
  softness: number;
}

function build(frame: Frame, textures: (file: string, tint: string) => THREE.Texture, ctx: BuildContext): THREE.Object3D {
  const { manifest } = frame;
  const shaping = shapingOf(manifest, ctx.character);
  const { warp, bind, soft } = shaping;

  const bones = new Map<string, THREE.Bone>();
  const at = new Map<string, THREE.Vector3>();
  for (const name of HUMANOID_BONES) {
    const bone = new THREE.Bone();
    bone.name = name;
    bones.set(name, bone);
    at.set(name, bind.joints[name]);
    const parent = PARENT[name];
    if (parent) {
      bone.position.subVectors(bind.joints[name], bind.joints[parent]);
      bones.get(parent)!.add(bone);
    } else bone.position.copy(bind.joints[name]);
  }
  for (const def of soft) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.userData.soft = [0, 0, def.facing * def.depth * 0.8];
    bone.userData.grab = false; // part of the body, not something to pull on
    const center = new THREE.Vector3(...def.center);
    bone.position.subVectors(center, bind.joints[def.bone as HumanoidBone]);
    bone.updateMatrix();
    bone.matrixAutoUpdate = false; // the soft body writes the matrix
    bones.get(def.bone)!.add(bone);
    bones.set(def.name, bone);
    at.set(def.name, center);
  }
  const ordered = manifest.bones.map((name) => bones.get(name)!);
  const skeleton = new THREE.Skeleton(ordered, manifest.bones.map((name) => new THREE.Matrix4().makeTranslation(at.get(name)!.clone().negate())));

  const worn = wornOf(manifest, ctx.character);
  const tint = ctx.character.tints.skin ?? '#f1c9a5';
  const material = (file: string) => Object.assign(new THREE.MeshBasicMaterial({ map: textures(file, tint), side: THREE.DoubleSide }), { userData: { unlit: true, plain: true } });
  const piece = (file: string, mesh: string, name: string): THREE.SkinnedMesh => {
    const out = new THREE.SkinnedMesh(shaped(manifest, frame.meshes.get(`${file}/${mesh}`)!, shaping), material(file));
    out.name = name;
    out.frustumCulled = false; // bones move it past its bind-pose bounds
    return out;
  };

  const body = piece(manifest.body.file, manifest.body.mesh, 'frame');
  const shown = bodyShown(manifest, worn.map(([, part]) => part));
  const all = body.geometry.getIndex()!.array;
  const index: number[] = [];
  for (let t = 0; t < shown.length; t++) if (shown[t]) index.push(all[t * 3]!, all[t * 3 + 1]!, all[t * 3 + 2]!);
  body.geometry.setIndex(index);
  body.position.y = -warp.floor; // stands on the floor
  body.add(bones.get('hips')!);
  const meshes = [body];
  const under = underOf(manifest, worn.map(([, part]) => part));
  for (const part of [...worn.map(([, w]) => w), ...under.map((u) => ({ ...u, slot: 'body' }))]) {
    const mesh = piece(part.file, part.mesh, `frame:${part.slot}`);
    body.add(mesh);
    meshes.push(mesh);
  }
  for (const mesh of meshes) mesh.bind(skeleton, new THREE.Matrix4());
  body.userData.frame = { bodies: new SoftBodies(soft, skeleton), bones: soft.map((def) => bones.get(def.name)!), give: softnessOf([...worn.map(([, part]) => part), ...under]), softness: 1 } satisfies Built;
  return body;
}

const builtIn = (root: THREE.Object3D): Built | undefined => {
  let found: Built | undefined;
  root.traverse((o) => (found ??= o.userData.frame as Built | undefined));
  return found;
};

const matrix = new THREE.Matrix4();

/** The frame as a pack for the 3D renderer. `base` is the folder with frame.json, ending in a slash. */
export async function framePack(base: string): Promise<ThreePack> {
  const frame = await loadFrame(base);
  const { manifest } = frame;
  const kept = recent<THREE.Texture>(6);
  const textures = (file: string, tint: string) => kept(`${file} ${tint}`, () => tinted(frame.pictures.get(file)!, tint));

  const parts: Record<string, ThreeBinding> = {};
  for (const { id, slot } of placeholderRegistry.parts) {
    if (slot === 'body') {
      parts[id] = {
        kind: 'procedural',
        variantsBy: [...FRAME_SLOTS],
        variantKey: (character) => [shapeKey(character), character.tints.skin].join(),
        build: (ctx) => build(frame, textures, ctx),
      };
    } else if ((FRAME_SLOTS as readonly string[]).includes(slot)) parts[id] = { kind: 'merged' };
    // Painted on the head that comes with the hair.
    else if (slot === 'eyes' || slot === 'brows' || slot === 'mouth' || slot === 'race') parts[id] = { kind: 'texture' };
  }

  const standard: BindPose = {
    joints: Object.fromEntries(HUMANOID_BONES.map((b) => [b, new THREE.Vector3(...manifest.joints[b]!)])) as BindPose['joints'],
    tips: Object.fromEntries(Object.entries(manifest.tips).map(([b, p]) => [b, new THREE.Vector3(...p)])),
  };
  const head = standard.joints.head;
  const top = standard.tips.head!.y;
  const anchors: Record<string, { position: Vec3; bone: string }> = {
    head: { position: [0, (head.y + top) / 2, head.z], bone: 'head' },
    crown: { position: [0, top, head.z], bone: 'head' },
    eyes: { position: [0, head.y + (top - head.y) * 0.42, head.z + 0.1], bone: 'head' },
    earL: { position: [0.085, head.y + (top - head.y) * 0.4, head.z], bone: 'head' },
    earR: { position: [-0.085, head.y + (top - head.y) * 0.4, head.z], bone: 'head' },
    neck: { position: standard.joints.neck.toArray(), bone: 'neck' },
  };
  const rigs = recent<BodyRig>(8);
  const credits = (character: CharacterData) => [manifest.body.file, ...wornOf(manifest, character).map(([, part]) => part.file)].map((file) => manifest.files[file]!.credit);

  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: { position: [0, 1.1, 4.6], target: [0, 0.9, 0], fov: 30, minDistance: 0.6, head: { position: [0.22, head.y + 0.1, 1.2], target: [0, head.y + 0.08, 0] } },
    anchors,
    icons: OPTION_SHOTS,
    slotOf: (mesh) => /^frame:(\w+)/.exec(mesh)?.[1],
    stature: raceStature,
    rig: (character) =>
      rigs(shapeKey(character), () => {
        const { bind, warp } = shapingOf(manifest, character);
        return {
          animations: animationsFor(bind),
          clipShoulders: clipShouldersFor(bind),
          anchors: Object.fromEntries(Object.entries(anchors).map(([name, { position: [x, y, z] }]) => [name, [x, y - warp.floor, z] as Vec3])),
        };
      }),
    animations: animationsFor(standard),
    animationInfo: HUMANOID_ANIMATIONS,
    props: propsFor(HUMANOID_PROPS, standard),
    clipShoulders: clipShouldersFor(standard),
    idleAnimation: 'idle',
    tPoseAnimation: 'tPose',
    parts,
    viewOptions: ['bodyPhysics', 'bodySoftness'],
    setOptions: (root, options) => {
      const built = builtIn(root);
      if (built) built.softness = options.bodyPhysics ? options.bodySoftness : 0;
    },
    simulate: (root, dt, space) => {
      const built = builtIn(root);
      if (!built) return false;
      root.updateWorldMatrix(true, true);
      built.bodies.softness = built.softness;
      built.bodies.bodies.forEach((body) => (body.give = built.give[(body.def as SoftPart).part]));
      if (!built.bodies.update(dt, space)) return false;
      built.bodies.bodies.forEach((body, i) => {
        const bone = built.bones[i]!;
        // The movement is in the bind pose; the bone's own matrix is around its joint.
        const [x, y, z] = body.def.center;
        body.affine(bone.matrix).multiply(matrix.makeTranslation(x, y, z));
        bone.matrix.premultiply(matrix.makeTranslation(bone.position.x - x, bone.position.y - y, bone.position.z - z));
        bone.matrixWorldNeedsUpdate = true;
      });
      return true;
    },
    credit: (character): Credit => {
      const [first] = credits(character);
      return { text: `Body, heads and outfits cut from characters by ${first!.author}`, url: first!.url, license: first!.license, licenseUrl: first!.licenseUrl };
    },
  };
}

