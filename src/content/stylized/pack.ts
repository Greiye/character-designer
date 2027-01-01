/**
 * Stylized look: the same registry and character file as the low-poly pack,
 * drawn as Quaternius' hand-painted Universal Base Characters. One skinned
 * skeleton with the low-poly rig's bone names, so its clips, attach points
 * and `FaceAnimator` work unchanged.
 */
import { carryEyes } from '../placeholder/eyes';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CharacterData } from '../../core';
import type { ViewOptions } from '../../core/options';
import { Pinch, bindPoint, mainBone, type Grip } from '../../renderers/three/grab';
import type { SoftBodyDef } from '../../renderers/three/softbody';
import { springJoint } from '../../renderers/three/springs';
import type { AnchorDef, BodyRig, BuildContext, LiveState, ThreeBinding, ThreePack, UpdateResult } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS } from '../humanoid/animations';
import { HUMANOID_PROPS } from '../humanoid/props';
import { Warp, recent } from '../humanoid/physique';
import { animationsFor, clipShouldersFor, propsFor } from '../humanoid/retarget';
import { HUMANOID_BONES, type BindPose, type HumanoidBone, type HumanoidPose } from '../humanoid/rig';
import { animeGlasses } from '../anime/glasses';
import { creaseAttribute, creases, paintFolds } from '../anime/folds';
import { AnimeHead, animeBody, animePhysique, facePlace, headFrame, belowHead, shadeAnime, slimBody, type AnimeOptions } from '../anime/look';
import { BUILDS, DEFAULT_BODY, bodyKey, buildOf, isFemale, physiqueOf, type Physique } from '../placeholder/bodies';
import { DESIGN_HEAD, type Fit } from '../placeholder/design';
import { OPTION_SHOTS } from '../placeholder/icons';
import { headAccessories } from './accessories';
import { CutGarments, cutFrom } from './cuts';
import { ClothSheet, fastNormals, type LegCapsule, type SheetPoint } from './cloth';
import {
  HumanAsset,
  MODELED_ON,
  STANDARD,
  PART_SHAPE,
  addMorph,
  addNormals,
  faceUnits,
  normalize,
  type BodyInfo,
  type GearMeta,
  type HumanMeta,
  type Morph,
  type Sex,
} from './human';
import { scavengerGear, packAnchor } from './gear';
import { HERITAGE, RACES, hidesBeard, raceOf, racePieces, raceStature, withRaceShape } from '../placeholder/races';
import { curlCloud } from './curls';
import { hairKnot, withoutSideBuns } from './knot';
import { raceMeshes, shapeEars } from './race';
import { decodeBase64, type FaceScan, type FaceScanStore } from './likeness';
import { PINCH_FLEX, eyeTexture, fabricMaterial, outfitMaterial, setDetail, skinMaterial, grayingHair, swayingHair, swayingShadow, type Fabric, type HairPinch } from './materials';
import type { FaceFit } from '../skin/face';
import { SkinLayer } from '../skin/layer';
import { bareSkin, paintSkin } from './skin';
import { FEMALE_SOFT_BODIES, SoftCage } from './soft';
import { WORN_PARTS, WORN_SLOTS, dress, garmentSlot, ramp, showsSkin, type BodySpot, type Outfit } from './wear';

/** Hair and beard parts, and the models they wear. */
const HAIR: Record<string, string> = {
  // The asset has no ragged long hair; the anime look draws its own.
  'hair.mane': 'long',
  'hair.tousled': 'spiky',
  // With knots of their own, see `hairKnot`.
  'hair.halfup': 'long', 'hair.updo': 'buns',
  'hair.layered': 'parted',
  'hair.crop': 'parted', 'hair.long': 'long', 'hair.spiky': 'spiky', 'hair.bob': 'bob', 'hair.twintails': 'twintails', 'hair.swept': 'swept', 'hair.buzz': 'buzz', 'hair.afro': 'buzz',
};
/** Styles made of loose locks, worn over the close-cut one. */
const LOCKS = new Set(['spiky', 'bob', 'twintails', 'swept']);
/** Beards, and how far off the skin they stand. */
const BEARD: Record<string, number> = { 'beard.short': 0.45, 'beard.full': 1 };

const TEXTURES = ['skin.m', 'skin.f', 'skin.m.normal', 'skin.f.normal', 'mask.m', 'mask.f', 'hair1', 'hair2', 'hair3', 'hair1.normal', 'hair2.normal', 'peasant', 'peasant.normal', 'ranger', 'ranger.normal'] as const;

export interface StylizedAssets {
  human: HumanAsset;
  images: Record<(typeof TEXTURES)[number], HTMLImageElement>;
}

export interface StylizedOptions {
  /** Where personal face scans are kept. The stylized head takes a scan's shape, not its photo skin or hair. */
  scans?: FaceScanStore;
  /** Anime look: the same bodies and clothes with an anime head, hair and shading. Ignores face scans. */
  anime?: AnimeOptions;
}

const loadImage = async (url: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
};

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Couldn't load ${url} (${response.status})`);
  return response;
}

/** Loads the stylized asset folder (`body`, `gear`, `wardrobe` and the textures). */
export async function loadStylizedAssets(baseUrl: string): Promise<StylizedAssets> {
  const at = (file: string) => `${baseUrl.replace(/\/?$/, '/')}${file}`;
  const [meta, buffer, gearMeta, gear, wardrobeMeta, wardrobe, images] = await Promise.all([
    fetchOk(at('body.json')).then((r) => r.json() as Promise<HumanMeta>),
    fetchOk(at('body.bin')).then((r) => r.arrayBuffer()),
    fetchOk(at('gear.json')).then((r) => r.json() as Promise<GearMeta>),
    fetchOk(at('gear.bin')).then((r) => r.arrayBuffer()),
    fetchOk(at('wardrobe.json')).then((r) => r.json() as Promise<GearMeta>),
    fetchOk(at('wardrobe.bin')).then((r) => r.arrayBuffer()),
    Promise.all(TEXTURES.map((f) => loadImage(at(`${f}.webp`)))),
  ]);
  return {
    human: new HumanAsset(meta, buffer, { meta: gearMeta, buffer: gear }, { meta: wardrobeMeta, buffer: wardrobe }),
    images: Object.fromEntries(TEXTURES.map((name, i) => [name, images[i]!])) as StylizedAssets['images'],
  };
}

/** A character's body in the bind pose: a modeled one, or a mix, taken to its build and proportions. */
interface Shaped {
  key: string;
  info: BodyInfo;
  /** The cage, and the points of the visible skin that ride on it. */
  cage: Float32Array;
  skin: Float32Array;
  physique: Physique;
  soft: SoftBodyDef[];
  /** Height of the floor under its feet. */
  floor: number;
}

const bodies = new WeakMap<HumanAsset, ReturnType<typeof recent<Shaped>>>();
function shapedBody(human: HumanAsset, character: CharacterData, anime = false): Shaped {
  let kept = bodies.get(human);
  if (!kept) bodies.set(human, (kept = recent<Shaped>(12)));
  const key = `${anime ? 'anime:' : ''}${bodyKey(character)}`;
  return kept(key, () => {
    const { base, blend, sex: who } = buildOf(character.parts.body);
    const at = human.meta.bodies[base]!;
    const other = blend && human.meta.bodies[blend[0]]!;
    const k = blend?.[1] ?? 0;
    const mixed = <T extends ArrayLike<number>>(a: T, b: T | undefined) => (b ? Array.from(a, (v, i) => v + (b[i]! - v) * k) : Array.from(a));
    const points = (name: (id: string) => string) => {
      const own = human.floats(name(base.slice(5)));
      return other ? Float32Array.from(mixed(own, human.floats(name(blend![0].slice(5))))) : own;
    };
    // Every measure of the head and joints mixes like the points do.
    const measures = Object.fromEntries(Object.entries(at).map(([name, v]) => {
      const b = other?.[name as keyof BodyInfo];
      if (typeof v === 'number') return [name, mixed([v], b === undefined ? undefined : [b as number])[0]];
      return [name, Array.isArray(v) ? mixed(v, b as number[] | undefined) : v];
    })) as unknown as BodyInfo;
    const joints = Object.fromEntries(Object.entries(at.joints).map(([name, v]) => [name, mixed(v, other?.joints[name])])) as BodyInfo['joints'];
    const physique = (anime ? animePhysique : physiqueOf)(character);
    const warp = new Warp(joints, physique);
    const tips = Object.fromEntries(Object.entries(joints).filter(([name]) => name.endsWith('Tip')).map(([name, v]) => [name, warp.byBone(name.slice(0, -3) as HumanoidBone, v)]));
    const skin = `skin.${at.sex}`;
    return {
      key,
      info: { ...measures, joints: { ...warp.joints, ...tips } },
      cage: warp.points(points((id) => `pos.${id}`), human.raw('skinIndex'), human.raw('skinWeight')),
      skin: warp.points(points((id) => `${skin}.pos.${id}`), human.raw(`${skin}.si`), human.raw(`${skin}.sw`)),
      physique,
      soft: who === 'female' ? FEMALE_SOFT_BODIES.map((def) => warp.soft(def)) : [],
      floor: warp.floor,
    };
  });
}
/** Under swimwear the skin image has no underwear, so all of it can carry tattoos. */
const allSkin = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
allSkin.needsUpdate = true;
const v3 = (p: [number, number, number]) => new THREE.Vector3(...p);

interface BoundMesh {
  mesh: THREE.SkinnedMesh;
  /** Writes positions (and normals, where they follow the shape) from the cage. */
  update(): void;
  /** Moves with expressions, so it updates while talking and blinking. */
  face: boolean;
}

/** Soft clothes, which give way under armor. */
const PRESSED = new Set(['tee', 'teeRib', 'teeS', 'under', 'fieldCollar', 'jacket', 'jacketTrim', 'jacketCuff', 'jacketHem', 'robeTop', 'robeTrim', 'robeCuff', 'pants', 'field', 'fieldTrim', 'fieldCuff', 'fieldPocket', 'fieldFlap', 'cargo', 'cargoPocket', 'cargoFlap', 'cargoKnee']);

interface ScanData {
  /** Changes when the stored scan does. */
  key: string;
  shape: Morph;
}

/** One character's meshes. Rebuilt per body type; everything else swaps in place. */
interface ClothSpot {
  /** Height in the bind pose. */
  y: number;
  /** Depth in the bind pose, forward. */
  z: number;
  /** 0 at the shoulder to 1 at the wrist on the arms, -1 elsewhere. */
  along: number;
  hips: number;
  chest: number;
  knee: number;
}
/** Garments that swing together, and how loose they hang where. */
const CLOTH: { parts: string[]; net: string; legs?: boolean; point(s: ClothSpot): SheetPoint }[] = [
  {
    parts: ['tee', 'teeRib'],
    net: 'drape.idx',
    point: ({ y, along, hips, chest }) => ({ slack: along >= 0 ? 0.022 * ramp(along, 0.05, 0.32) : 0.035 * ramp(chest + 0.12 - y, 0, chest + 0.12 - hips), inward: 0.003 }),
  },
  {
    parts: ['jacket', 'jacketTrim', 'jacketCuff', 'jacketHem'],
    net: 'drape.idx',
    // The open front flaps; the back stays close.
    point: ({ y, z, along, hips, chest }) => ({ slack: along >= 0 ? 0.012 * ramp(along, 0.1, 0.8) : (0.022 + 0.063 * ramp(z, -0.04, 0.07)) * ramp(chest + 0.16 - y, 0, chest + 0.12 - hips), inward: 0.004 }),
  },
  {
    parts: ['robeTop', 'robeTrim', 'robeCuff'],
    net: 'drape.idx',
    // Tucked under the belt; the sleeves are wide and hollow.
    point: ({ along }) => ({ slack: along >= 0 ? 0.004 + 0.13 * ramp(along, 0.45, 1) : 0, inward: 0.004 + 0.035 * ramp(along, 0.6, 1) }),
  },
  {
    // Knee-length: it follows the thighs, and swings below them.
    parts: ['fullSkirt'],
    net: 'skirt.idx',
    legs: true,
    point: ({ y, hips }) => ({ slack: 0.12 * ramp(hips - 0.12 - y, 0, 0.35), inward: 0.002 }),
  },
  {
    // The tails of the long coat.
    parts: ['skirt'],
    net: 'skirt.idx',
    legs: true,
    point: ({ y, hips }) => ({ slack: 0.3 * ramp(hips + 0.02 - y, 0, hips - 0.2), inward: 0.004 + 0.12 * ramp(hips - 0.2 - y, 0, 0.45) }),
  },
  {
    parts: ['robeSkirt'],
    net: 'skirt.idx',
    legs: true,
    point: ({ y, hips }) => ({ slack: 0.42 * ramp(hips + 0.06 - y, 0, hips - 0.05), inward: 0.004 + 0.3 * ramp(hips - 0.2 - y, 0, 0.45) }),
  },
  {
    parts: ['field', 'fieldTrim', 'fieldCuff', 'fieldPocket', 'fieldFlap'],
    net: 'drape.idx',
    point: ({ y, along, hips, chest }) => ({ slack: along >= 0 ? 0.012 * ramp(along, 0.1, 0.8) : 0.026 * ramp(chest + 0.12 - y, 0, chest + 0.12 - hips), inward: 0.003 }),
  },
  // Pants, less so where cargo pants are gathered over the boots.
  { parts: ['pants', 'cargo', 'cargoPocket', 'cargoFlap', 'cargoKnee'], net: 'drape.idx', point: ({ y, knee }) => ({ slack: 0.012 * ramp(knee + 0.1 - y, 0, 0.35), inward: 0.003 }) },
];
const LEGS: LegCapsule[] = ['left', 'right'].flatMap((s) => [
  { from: `${s}UpperLeg`, to: `${s}LowerLeg`, r0: 0.108, r1: 0.09 },
  { from: `${s}LowerLeg`, to: `${s}Foot`, r0: 0.09, r1: 0.08 },
]);

const HANG = new THREE.Vector3(0, -1, 0);

class Figure {
  readonly group = new THREE.Group();
  private readonly positions: Float32Array;
  /** `positions` with human ears, for hair: it must not stretch along with pointed ones. */
  private readonly scalp: Float32Array;
  private readonly normals: Float32Array;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly skeleton: THREE.Skeleton;
  private readonly rootBone: THREE.Bone;
  private readonly bound = new Map<string, BoundMesh>();
  private readonly eyes: { mesh: THREE.Mesh; verts: Uint16Array }[] = [];
  private readonly info: BodyInfo;
  private readonly body: Shaped;
  private readonly skinCanvas: HTMLCanvasElement;
  private readonly skinMap: THREE.CanvasTexture;
  private readonly eyeMaterial = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0 });
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly hairMaterials: THREE.MeshStandardMaterial[];
  /** For the `long` model, which wears texture 2. */
  private readonly grayingHair: THREE.MeshStandardMaterial;
  /** The cage of this build at rest, and of the build that hair and ready-made outfits were modeled on. */
  private readonly cage: Float32Array;
  private readonly modeledOn: Float32Array;
  /** 0 to 1: how far the left and right lids are shut. */
  private readonly lids: [number, number] = [0, 0];
  private readonly skinIndex: Uint16Array;
  private shapeKey = '';
  private faceKey = '';
  private skinKey = '';
  private eyeKey = '';
  private outfitKey = '';
  private hairKey = '';
  private beardKey = '';
  private hat = false;
  private raceKey = '';
  private racial: THREE.Group[] = [];
  private curls: THREE.Mesh | null = null;
  private readonly garments = new Map<string, { ref: Uint16Array; w: Uint8Array; per: number; mesh: THREE.SkinnedMesh; move(cloth: Float32Array | null): void }>();
  private readonly sheets: { sheet: ClothSheet; parts: { move(cloth: Float32Array | null): void }[] }[] = [];
  private clothFrame: THREE.Object3D | undefined;
  private readonly soft: SoftCage | null;
  /** Garments over soft weight. */
  private overSoft: { move(cloth: Float32Array | null): void }[] = [];
  /** Moves the skin over soft weight. */
  private moveSkin: () => void = () => {};
  private readonly toFrame = new THREE.Matrix4();
  /** Stands in for all the strands: they lean the way this one spring bone does. */
  private lookingAt: THREE.Vector3 | null = null;
  private readonly hairSpring = springJoint(0.2, { stiffness: 6, drag: 0.16, gravity: 0, maxAngle: 0.55, collide: false });
  private readonly hairSway = { value: new THREE.Vector3() };
  /** Stands in for the painted head, with its hair, eyes and mouth. */
  private readonly animeHead: AnimeHead | null = null;
  /** Tattoos and the like, makeup and face paint. The anime face has its own texture for what is on it. */
  private readonly details: SkinLayer;
  /** Where its skin image shows skin: read by `details`. */
  private readonly bare: { value: THREE.Texture } | null;
  private readonly underwear: THREE.Texture | null;
  /** Face paint, decoded. The anime head has its own. */
  private paint: HTMLImageElement | null = null;
  private paintKey: string | null = null;
  private readonly hairPinch: HairPinch = { at: { value: new THREE.Vector3() }, by: { value: new THREE.Vector3() } };
  private hairOn = true;
  /** The latest pull on the hair, which has the uniforms. */
  private lock: Grip | null = null;

  constructor(
    private readonly assets: StylizedAssets,
    private readonly shared: { spots: BodySpot[]; arms: Float32Array; cuts: CutGarments },
    character: CharacterData,
    private readonly anime?: AnimeOptions,
  ) {
    const { human } = assets;
    this.body = shapedBody(human, character, !!anime);
    this.info = this.body.info;
    this.cage = this.body.cage;
    this.modeledOn = human.floats(`pos.${MODELED_ON[this.sex]}`);
    this.positions = new Float32Array(human.meta.count * 3);
    this.scalp = new Float32Array(human.meta.count * 3);
    this.normals = new Float32Array(human.meta.count * 3);
    for (const name of HUMANOID_BONES) {
      const bone = new THREE.Bone();
      bone.name = name;
      this.bones[name] = bone;
    }
    const parentOf: Record<string, string> = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
    for (const side of ['left', 'right']) {
      Object.assign(parentOf, {
        [`${side}UpperArm`]: 'chest', [`${side}LowerArm`]: `${side}UpperArm`, [`${side}Hand`]: `${side}LowerArm`,
        [`${side}UpperLeg`]: 'hips', [`${side}LowerLeg`]: `${side}UpperLeg`, [`${side}Foot`]: `${side}LowerLeg`,
      });
    }
    for (const name of HUMANOID_BONES) {
      const parent = parentOf[name];
      const joint = v3(this.info.joints[name]!);
      this.bones[name]!.position.copy(parent ? joint.sub(v3(this.info.joints[parent]!)) : joint);
      if (parent) this.bones[parent]!.add(this.bones[name]!);
    }
    this.rootBone = this.bones.hips!;
    this.group.add(this.rootBone);
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(HUMANOID_BONES.map((b) => this.bones[b]!));
    const softBodies = this.body.soft;
    this.group.position.y = -this.body.floor; // stands on the floor
    this.soft = softBodies.length ? new SoftCage(softBodies, this.skeleton, this.cage, (v) => this.armShare(v)) : null;

    this.skinCanvas = document.createElement('canvas');
    this.skinCanvas.width = this.skinCanvas.height = assets.images[`skin.${this.sex}`].naturalWidth;
    this.skinMap = new THREE.CanvasTexture(this.skinCanvas);
    this.skinMap.colorSpace = THREE.SRGBColorSpace;
    this.skinMap.flipY = false;
    this.skinMap.anisotropy = 8;
    const strands = (n: 1 | 2 | 3) => {
      const material = swayingHair(new THREE.MeshStandardMaterial({
        map: this.texture(`hair${n}`, true), normalMap: n < 3 ? this.texture(`hair${n as 1 | 2}.normal`) : null, side: THREE.DoubleSide, roughness: 0.6, metalness: 0,
      }), this.hairSway, this.hairPinch);
      material.userData = { tintChannel: 'hair', shade: 1.7, shared: true, plain: true };
      return material;
    };
    this.hairMaterials = ([1, 2, 3] as const).map(strands);
    this.grayingHair = grayingHair(strands(2), this.hairSway, this.hairPinch);
    this.bones.head!.add(this.hairSpring);

    this.skinIndex = human.raw(`skin.${this.sex}.idx`) as Uint16Array;
    const bare = anime ? null : new THREE.CanvasTexture(bareSkin(assets.images[`skin.${this.sex}`]));
    if (bare) bare.flipY = false;
    this.underwear = bare;
    this.bare = bare ? { value: bare } : null;
    this.details = new SkinLayer(this.info.joints, { ...(this.bare ? { bare: this.bare, drawFace: { fit: () => this.faceFit, from: this.info.eye[2] - 0.06 } } : {}), face: anime ? facePlace(headFrame(this.info)) : { unit: [this.paintUnit, this.paintUnit], at: [this.info.eye[1], 104] } });
    this.addSkin();
    if (anime) {
      this.animeHead = new AnimeHead(this.info, (...mesh) => this.skinned(...mesh), this.hairSway, this.hairPinch, anime, this.details);
      return;
    }
    this.addSurface('teeth', new THREE.MeshStandardMaterial({ color: '#e6dfd0', roughness: 0.35, side: THREE.DoubleSide })).castShadow = false;
    this.addSurface('tongue', new THREE.MeshStandardMaterial({ color: '#a8504c', roughness: 0.6, side: THREE.DoubleSide })).castShadow = false;
    // The dark of the mouth: a bowl behind the teeth, seen from inside.
    const dark = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10, Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: '#2b0f10', side: THREE.BackSide }));
    dark.name = 'mouth';
    dark.scale.set(0.026, 0.027, 0.026);
    dark.position.copy(v3(this.info.mouth)).add(new THREE.Vector3(0, -0.012, -0.035)).sub(v3(this.info.joints.head!));
    this.bones.head!.add(dark);
    const ball = eyeGeometry();
    for (const side of ['l', 'r']) {
      const mesh = new THREE.Mesh(ball, this.eyeMaterial);
      mesh.name = `eye.${side}`;
      mesh.receiveShadow = true;
      this.bones.head!.add(mesh);
      this.eyes.push({ mesh, verts: human.raw(`eye.${side}`) as Uint16Array });
    }
  }

  /** 0 to 1: how much of a cage vertex the arms carry. */
  private armShare(v: number): number {
    const { human } = this.assets;
    const index = human.raw('skinIndex');
    const weight = human.raw('skinWeight');
    let arm = 0;
    for (let k = 0; k < 4; k++) if (/Arm|Hand/.test(HUMANOID_BONES[index[v * 4 + k]!]!)) arm += weight[v * 4 + k]! / 255;
    return arm;
  }

  /** Movement of the cage by soft weight, if this body has any. */
  private get softDelta(): Float32Array | null {
    return this.soft?.delta ?? null;
  }

  private get sex(): Sex {
    return this.info.sex;
  }

  /** An image of the asset folder as a texture in the models' UV layout. */
  private texture(name: (typeof TEXTURES)[number], srgb = false): THREE.Texture {
    let t = this.textures.get(name);
    if (!t) {
      t = new THREE.Texture(this.assets.images[name]);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 8;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      this.textures.set(name, t);
    }
    return t;
  }

  // ---- meshes that ride on the cage

  /** Moves `rest` along with the cage: every vertex goes where its cage triangle went since `from`. */
  private ride(out: Float32Array, rest: Float32Array, ref: ArrayLike<number>, bary: ArrayLike<number>, from: Float32Array, p = this.positions): void {
    for (let i = 0; i < rest.length; i += 3) {
      let x = rest[i]!, y = rest[i + 1]!, z = rest[i + 2]!;
      for (let r = 0; r < 3; r++) {
        const k = bary[i + r]! / 255;
        if (!k) continue;
        const v = ref[i + r]! * 3;
        x += (p[v]! - from[v]!) * k;
        y += (p[v + 1]! - from[v + 1]!) * k;
        z += (p[v + 2]! - from[v + 2]!) * k;
      }
      out[i] = x;
      out[i + 1] = y;
      out[i + 2] = z;
    }
  }

  /** Sweeps the lids of the skin, or of the lashes, over the eyeballs. */
  private shut(out: Float32Array, on: string): void {
    this.lids.forEach((k, i) => addMorph(out, this.assets.human.morph(`eye-${i ? 'right' : 'left'}-closure`, `${on}.x`), k));
  }

  private addSkin(): void {
    const { human } = this.assets;
    const id = `skin.${this.sex}`;
    const rest = this.body.skin;
    const [ref, bary, src, tris] = ['ref', 'b', 'src', 'tris'].map((n) => human.raw(`${id}.${n}`)) as [Uint16Array, Uint8Array, Uint16Array, Uint16Array];
    const [si, sw, ao] = ['si', 'sw', 'ao'].map((n) => human.raw(`${id}.${n}`)) as [Uint8Array, Uint8Array, Uint8Array];
    // `rest` has every point once; the mesh repeats them along texture seams.
    const points = new Float32Array(rest.length);
    const pointNormals = new Float32Array(rest.length);
    const count = src.length;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.raw(`${id}.uv`) as Uint16Array, 2, true));
    geometry.setIndex(new THREE.BufferAttribute(this.skinIndex, 1));
    // Baked ambient light: folds and the inside of the mouth go dark and warm.
    const shade = new Float32Array(count * 3);
    const index = new Uint8Array(count * 4);
    const weight = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const a = ao[i]! / 255;
      shade.set(this.anime ? [a ** 0.2, a ** 0.35, a ** 0.35] : [a ** 0.6, a ** 0.95, a ** 1.05], i * 3);
      for (let k = 0; k < 4; k++) {
        index[i * 4 + k] = si[src[i]! * 4 + k]!;
        weight[i * 4 + k] = sw[src[i]! * 4 + k]!;
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    Figure.setSkin(geometry, { index, weight });
    const mesh = this.skinned('skin', geometry, this.anime ? new THREE.MeshStandardMaterial({ map: this.skinMap, vertexColors: true }) : skinMaterial(this.skinMap, this.texture(`skin.${this.sex}.normal`)));
    const spots = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) spots[i * 3 + k] = rest[src[i]! * 3 + k]!;
    this.details.prepare(geometry, HUMANOID_BONES, { rest: spots });
    this.details.patch(mesh.material as THREE.Material).addEventListener('dispose', () => this.details.dispose());
    mesh.userData.skin = this.details;
    const update = () => {
      this.ride(points, rest, ref, bary, this.cage);
      this.shut(points, id);
      pointNormals.fill(0);
      addNormals(pointNormals, points, tris);
      normalize(pointNormals);
      const p = position.array as Float32Array;
      const n = normal.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const v = src[i]! * 3;
        for (let k = 0; k < 3; k++) {
          p[i * 3 + k] = points[v + k]!;
          n[i * 3 + k] = pointNormals[v + k]!;
        }
      }
      position.needsUpdate = normal.needsUpdate = true;
      this.moveSkin();
    };
    const { soft } = this;
    if (soft) {
      // Only these points can move; the shift is too small to turn their normals.
      const near = Array.from({ length: count }, (_, i) => i).filter((i) => [0, 1, 2].some((r) => bary[src[i]! * 3 + r] && soft.moves(ref[src[i]! * 3 + r]!)));
      this.moveSkin = () => {
        const p = position.array as Float32Array;
        for (const i of near) {
          const v = src[i]! * 3;
          for (let c = 0; c < 3; c++) {
            let x = points[v + c]!;
            for (let r = 0; r < 3; r++) x += (soft.delta[ref[v + r]! * 3 + c]! * bary[v + r]!) / 255;
            p[i * 3 + c] = x;
          }
        }
        position.needsUpdate = true;
      };
    }
    this.bound.set('skin', { mesh, update, face: true });
  }


  private skinned(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    if (this.anime) shadeAnime(material, name === 'skin' ? 'skin' : 'cloth');
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    // Joints are defined in the group's space; the group may sit anywhere in a game's scene.
    mesh.bind(this.skeleton, new THREE.Matrix4());
    return mesh;
  }

  private weightsFor(refs: ArrayLike<number>, weights: ArrayLike<number> | null, per: number, count: number): { index: Uint8Array; weight: Uint8Array } {
    const { human } = this.assets;
    const bi = human.raw('skinIndex');
    const bw = human.raw('skinWeight');
    const index = new Uint8Array(count * 4);
    const weight = new Uint8Array(count * 4);
    const acc = new Float32Array(HUMANOID_BONES.length);
    for (let i = 0; i < count; i++) {
      if (per === 1) {
        const v = refs[i]! * 4;
        for (let k = 0; k < 4; k++) {
          index[i * 4 + k] = bi[v + k]!;
          weight[i * 4 + k] = bw[v + k]!;
        }
        continue;
      }
      acc.fill(0);
      for (let r = 0; r < per; r++) {
        const w = weights![i * per + r]!;
        const v = refs[i * per + r]! * 4;
        if (w) for (let k = 0; k < 4; k++) acc[bi[v + k]!] = acc[bi[v + k]!]! + (bw[v + k]! * w) / 255;
      }
      let total = 0;
      for (let k = 0; k < 4; k++) {
        let best = 0;
        for (let b = 1; b < acc.length; b++) if (acc[b]! > acc[best]!) best = b;
        index[i * 4 + k] = best;
        weight[i * 4 + k] = Math.round(acc[best]!);
        total += weight[i * 4 + k]!;
        acc[best] = 0;
      }
      weight[i * 4] = weight[i * 4]! + 255 - total;
    }
    return { index, weight };
  }

  private static setSkin(geometry: THREE.BufferGeometry, w: { index: Uint8Array; weight: Uint8Array }): void {
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(w.index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(w.weight, 4, true));
  }

  /** Part of the cage itself that shows: teeth and tongue. */
  private addSurface(name: string, material: THREE.Material): THREE.SkinnedMesh {
    const { human } = this.assets;
    const src = human.raw(`${name}.src`) as Uint16Array;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(src.length * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(src.length * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.raw(`${name}.uv`) as Uint16Array, 2, true));
    geometry.setIndex(new THREE.BufferAttribute(human.raw(`${name}.idx`) as Uint16Array, 1));
    Figure.setSkin(geometry, this.weightsFor(src, null, 1, src.length));
    const mesh = this.skinned(name, geometry, material);
    const update = () => {
      const p = position.array as Float32Array;
      const n = normal.array as Float32Array;
      for (let i = 0; i < src.length; i++) {
        const v = src[i]! * 3;
        for (let k = 0; k < 3; k++) {
          p[i * 3 + k] = this.positions[v + k]!;
          n[i * 3 + k] = this.normals[v + k]!;
        }
      }
      position.needsUpdate = normal.needsUpdate = true;
    };
    this.bound.set(name, { mesh, update, face: true });
    return mesh;
  }

  private remove(prefix: string): void {
    for (const [name, b] of this.bound) {
      if (!name.startsWith(prefix)) continue;
      this.group.remove(b.mesh);
      b.mesh.geometry.dispose();
      const material = b.mesh.material as THREE.MeshStandardMaterial;
      if (!material.userData.shared) {
        material.bumpMap?.dispose();
        material.dispose();
      }
      this.bound.delete(name);
    }
  }

  /** Asset name of a garment; the ready-made outfits have a cut for each body mesh. */
  private garmentId(name: string): string {
    const own = `${name.startsWith('q.') ? '' : 'g.'}${name}.${this.sex}`; // fitted to each sex
    return this.assets.human.garment(own) ? own : `g.${name}`;
  }

  /** A piece of a ready-made Quaternius outfit: rides on the clothing base as it was modeled. */
  private addOutfitPiece(name: string): void {
    const { human } = this.assets;
    const id = this.garmentId(name);
    const info = human.garment(id)!;
    const rest = human.floats(`${id}.pos`);
    const ref = human.raw(`${id}.ref`) as Uint16Array;
    const w = human.raw(`${id}.b`) as Uint8Array;
    const map = info.map as 'peasant' | 'ranger';
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(rest.length), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new THREE.BufferAttribute(human.raw(`${id}.nrm`) as Int8Array, 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.raw(`${id}.uv`) as Uint16Array, 2, true));
    geometry.setIndex(new THREE.BufferAttribute(human.raw(`${id}.idx`) as Uint16Array, 1));
    Figure.setSkin(geometry, { index: human.raw(`${id}.si`) as Uint8Array, weight: human.raw(`${id}.sw`) as Uint8Array });
    const mesh = this.skinned(`g.${name}`, geometry, outfitMaterial(this.texture(map), this.texture(`${map}.normal`), info.tint, info.tint2 ?? info.tint));
    const still = new Float32Array(rest.length);
    const move = (cloth: Float32Array | null) => {
      const p = position.array as Float32Array;
      p.set(still);
      for (const delta of [cloth, this.softDelta]) {
        if (!delta) continue;
        for (let i = 0; i < p.length; i += 3) {
          for (let r = 0; r < 3; r++) {
            const k = w[i + r]! / 255;
            const v = ref[i + r]! * 3;
            for (let c = 0; c < 3; c++) p[i + c] = p[i + c]! + delta[v + c]! * k;
          }
        }
      }
      position.needsUpdate = true;
    };
    const update = () => {
      this.ride(still, rest, ref, w, this.modeledOn);
      move(null);
    };
    this.bound.set(`g.${name}`, { mesh, update, face: false });
    this.garments.set(name, { ref, w, per: 3, mesh, move });
  }

  private addGarment(name: string, outfit: Outfit): void {
    if (name.startsWith('q.')) return this.addOutfitPiece(name);
    const { human } = this.assets;
    const id = this.garmentId(name);
    const made = this.shared.cuts.get(name, this.sex);
    const info = made ?? human.garment(id)!;
    const seen = outfit.seen[name];
    const kept = outfit.kept[name];
    const inset = outfit.inset[name];
    const cap = outfit.cap[name];
    const back = outfit.back[name] ?? 0;
    const ref = made?.ref ?? human.raw(`${id}.ref`);
    const w = made?.w ?? human.raw(`${id}.w`);
    const h = made?.h.slice() ?? human.floats(`${id}.h`);
    const off = made?.off.slice() ?? human.floats(`${id}.off`);
    const count = h.length;
    const pressed = PRESSED.has(cutFrom(name) ?? name);
    if (inset || cap || pressed) {
      const { spots } = this.shared;
      for (let i = 0; i < count; i++) {
        // Where this vertex is: between the base vertices it hangs on.
        const at = { x: 0, y: 0, z: 0, along: spots[ref[i * 4]!]!.along };
        for (let r = 0; r < 4; r++) {
          const spot = spots[ref[i * 4 + r]!]!;
          at.x += (spot.x * w[i * 4 + r]!) / 255;
          at.y += (spot.y * w[i * 4 + r]!) / 255;
          at.z += (spot.z * w[i * 4 + r]!) / 255;
        }
        if (inset) h[i] = h[i]! - inset(at);
        if (cap) h[i] = Math.min(h[i]!, cap(at));
        // Folds and slack lie flat under straps and plates.
        const k = pressed ? 1 - outfit.press(at) : 1;
        if (k < 1) for (let c = 0; c < 3; c++) off[i * 3 + c] = off[i * 3 + c]! * k;
      }
    }
    // Round waists bulge between the belt's points, so it needs more room there.
    if (name === 'belt') {
      const room = 0.025 * Math.max(0, Math.max(...this.body.physique.waist) - 1);
      if (room) for (let i = 0; i < count; i++) h[i] = h[i]! + room;
    }
    if (back) for (let i = 2; i < off.length; i += 3) off[i] = off[i]! - back;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', new THREE.BufferAttribute(made?.uv ?? human.floats(`${id}.uv`), 2));
    // Baked in the builder: fold shading, and distances to the hem and seams for stitching.
    geometry.setAttribute('shade', new THREE.BufferAttribute(made?.ao ?? (human.raw(`${id}.ao`) as Uint8Array), 1, true));
    geometry.setAttribute('stitch', new THREE.BufferAttribute(pad4(made?.st ?? (human.raw(`${id}.st`) as Int8Array)), 4, true));
    let triangles = made?.idx ?? (human.raw(`${id}.idx`) as Uint16Array);
    if (seen) {
      triangles = triangles.filter((_, i, all) => seen(this.shared.spots[ref[all[i - (i % 3)]! * 4]!]!));
    }
    if (kept) {
      const shape = shapesOf(triangles, count);
      const middles = middlesOf(shape, Array.from({ length: count }, (_, i) => this.shared.spots[ref[i * 4]!]!));
      triangles = triangles.filter((_, i, all) => kept(middles.get(shape[all[i - (i % 3)]!]!)!));
    }
    geometry.setIndex(new THREE.BufferAttribute(triangles, 1));
    Figure.setSkin(geometry, this.weightsFor(ref, w, 4, count));
    const fabric = fabricMaterial(info.mat as Fabric, info.tint, info.shade);
    const half = this.anime && creases(cutFrom(name) ?? name, info.mat);
    if (half) {
      geometry.setAttribute('crease', creaseAttribute(ref, w, this.shared.spots, this.shared.arms));
      paintFolds(fabric, half, /^(suit|tux|coat)/.test(name));
    }
    const mesh = this.skinned(id, geometry, fabric);
    const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('normal', normal);
    const index = geometry.getIndex()!.array;
    /** The garment at rest; cloth motion is added on top. */
    const still = new Float32Array(count * 3);
    const move = (cloth: Float32Array | null) => {
      const p = position.array as Float32Array;
      p.set(still);
      for (const delta of [cloth, this.softDelta]) {
        if (!delta) continue;
        for (let i = 0; i < count; i++) {
          for (let r = 0; r < 4; r++) {
            const k = w[i * 4 + r]! / 255;
            if (!k) continue;
            const v = ref[i * 4 + r]! * 3;
            p[i * 3] = p[i * 3]! + delta[v]! * k;
            p[i * 3 + 1] = p[i * 3 + 1]! + delta[v + 1]! * k;
            p[i * 3 + 2] = p[i * 3 + 2]! + delta[v + 2]! * k;
          }
        }
      }
      fastNormals(p, index, normal.array as Float32Array);
      position.needsUpdate = normal.needsUpdate = true;
    };
    const update = () => {
      const p = still;
      for (let i = 0; i < count; i++) {
        let nx = 0, ny = 0, nz = 0, x = 0, y = 0, z = 0;
        for (let r = 0; r < 4; r++) {
          const k = w[i * 4 + r]! / 255;
          if (!k) continue;
          const v = ref[i * 4 + r]! * 3;
          x += this.positions[v]! * k; y += this.positions[v + 1]! * k; z += this.positions[v + 2]! * k;
          nx += this.normals[v]! * k; ny += this.normals[v + 1]! * k; nz += this.normals[v + 2]! * k;
        }
        const l = h[i]! / (Math.hypot(nx, ny, nz) || 1);
        p[i * 3] = x + nx * l + off[i * 3]!;
        p[i * 3 + 1] = Math.max(this.body.floor + 0.001, y + ny * l + off[i * 3 + 1]!); // soles rest on the floor
        p[i * 3 + 2] = z + nz * l + off[i * 3 + 2]!;
      }
      // Skirts bridge the gap between the legs they hang on, so their folds go by their own shape.
      if (half === 'skirt' || half === 'pencil') {
        const crease = geometry.getAttribute('crease');
        const { hips } = this.info.joints;
        for (let i = 0; i < count; i++) crease.setXYZW(i, p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]! - hips![2], 0);
        crease.needsUpdate = true;
      }
      move(null);
    };
    this.bound.set(id, { mesh, update, face: false });
    this.garments.set(name, { ref: ref as Uint16Array, w: w as Uint8Array, per: 4, mesh, move });
  }

  /** Hangs the loose garments of the outfit on spring sheets. */
  private addCloth({ garments: names, press }: Outfit): void {
    const { human } = this.assets;
    this.sheets.length = 0;
    this.clothFlat = false;
    const joints = this.info.joints;
    const [armX, armY] = joints.leftUpperArm!;
    const [handX, handY] = joints.leftHand!;
    const armLength2 = (handX! - armX!) ** 2 + (handY! - armY!) ** 2;
    const base = this.cage;
    const index = human.raw('skinIndex');
    const weight = human.raw('skinWeight');
    const isArm = HUMANOID_BONES.map((b) => /Arm|Hand/.test(b));
    for (const def of CLOTH) {
      const parts = names.filter((n) => def.parts.includes(cutFrom(n) ?? n)).map((n) => this.garments.get(n)!);
      if (!parts.length) continue;
      const used = new Set<number>();
      for (const { ref, w } of parts) for (let i = 0; i < ref.length; i++) if (w[i]) used.add(ref[i]!);
      const verts = Uint16Array.from([...used].sort((a, b) => a - b));
      const points = Array.from(verts, (v) => {
        let arm = 0;
        for (let k = 0; k < 4; k++) if (isArm[index[v * 4 + k]!]) arm += weight[v * 4 + k]! / 255;
        const x = Math.abs(base[v * 3]!);
        const y = base[v * 3 + 1]!;
        const along = arm > 0.4 ? Math.max(0, ((x - armX!) * (handX! - armX!) + (y - armY!) * (handY! - armY!)) / armLength2) : -1;
        const free = 1 - press(this.shared.spots[v]!);
        const { slack, inward } = def.point({ y, z: base[v * 3 + 2]!, along, hips: joints.hips![1]!, chest: joints.chest![1]!, knee: joints.leftLowerLeg![1]! });
        return { slack: slack * free, inward: inward * free, give: free };
      });
      const triangles = human.raw(def.net) as Uint16Array;
      const legs = def.legs ? LEGS.map((l) => ({ ...l, r0: l.r0 * this.body.physique.leg, r1: l.r1 * this.body.physique.leg })) : [];
      const sheet = new ClothSheet(verts, triangles, points, { index, weight }, this.skeleton, human.meta.count, legs);
      sheet.under = this.softDelta;
      this.sheets.push({ sheet, parts });
    }
  }

  private clothOn = true;
  private clothFlat = false;

  setOptions(options: ViewOptions): void {
    if (options.clothPhysics !== this.clothOn) this.clothFlat = false;
    this.clothOn = options.clothPhysics;
    this.hairOn = options.hairPhysics;
    if (this.soft) this.soft.bodies.softness = options.bodyPhysics ? options.bodySoftness : 0;
    for (const { sheet } of this.sheets) sheet.looseness = options.clothLooseness;
    for (const { mesh } of this.bound.values()) {
      setDetail(mesh.material as THREE.Material, { fabric: options.fabricDetail, skin: options.skinDetail });
    }
  }

  /** A pinch of the cloth or hair that was hit, if it gives way. */
  grab(hit: THREE.Intersection): Grip | null {
    if (!hit.face) return null;
    const mesh = hit.object as THREE.SkinnedMesh;
    if (mesh === this.bound.get('hair')?.mesh || this.animeHead?.isHair(mesh)) {
      const flex = mesh.geometry.getAttribute('flex') as THREE.BufferAttribute;
      const { a, b, c } = hit.face;
      if (!this.hairOn || Math.max(flex.getX(a), flex.getX(b), flex.getX(c)) < PINCH_FLEX * 0.4) return null;
      const { at, by } = this.hairPinch;
      const spot = bindPoint(mesh, hit);
      let started = false;
      const grip: Grip = new Pinch({ ...mainBone(mesh, hit.face), at: spot, reach: 0.12 }, (offset) => {
        if (!started) {
          started = true;
          this.lock?.end(); // only one lock at a time
          this.lock = grip;
        }
        at.value.copy(spot);
        by.value.copy(offset);
      });
      return grip;
    }
    if (!this.clothOn) return null;
    for (const garment of this.garments.values()) {
      if (garment.mesh !== mesh) continue;
      const sheet = this.sheets.find(({ parts }) => parts.includes(garment))?.sheet;
      const { ref, w, per } = garment;
      const spot = [hit.face.a, hit.face.b, hit.face.c].flatMap((i) => Array.from({ length: per }, (_, k) => [ref[i * per + k]!, w[i * per + k]!] as const));
      return sheet?.grab(spot, hit.point) ?? null;
    }
    return null;
  }

  /** Anime: where the eyes look, in world space. */
  look(at: THREE.Vector3 | null): void {
    this.lookingAt = at;
  }

  /** Leans the hair and runs the cloth. Inertia is measured in `frame`'s space, or in the world. */
  simulate(dt: number, frame?: THREE.Object3D, wind?: THREE.Vector3): boolean {
    this.hairSway.value.copy(HANG).applyQuaternion(this.hairSpring.quaternion).sub(HANG);
    this.group.updateWorldMatrix(true, true);
    let faceMoves = false;
    if (this.animeHead) {
      // From the world into the bind pose, which the head is made in.
      const { head } = this.bones;
      this.animeHead.gaze.at = this.lookingAt && head!.worldToLocal(this.lookingAt.clone()).add(v3(this.info.joints.head!));
      faceMoves = this.animeHead.step(dt);
    }
    const shifted = this.soft?.update(dt, frame) ?? false;
    if (shifted) this.moveSkin();
    const clothStill = !this.sheets.length || (!this.clothOn && this.clothFlat);
    const drawn = new Set<object>();
    const moving = clothStill ? false : this.swing(dt, shifted, drawn, frame, wind);
    if (shifted) for (const part of this.overSoft) if (!drawn.has(part)) part.move(null);
    return moving || shifted || faceMoves;
  }

  /** Runs the cloth, and adds the garments it drew to `drawn`. */
  private swing(dt: number, shifted: boolean, drawn: Set<object>, frame?: THREE.Object3D, wind?: THREE.Vector3): boolean {
    const toFrame = this.toFrame.identity();
    if (frame) {
      frame.updateWorldMatrix(true, false);
      toFrame.copy(frame.matrixWorld).invert();
    }
    if (frame !== this.clothFrame) for (const { sheet } of this.sheets) sheet.reset();
    this.clothFrame = frame;
    let moving = false;
    this.clothFlat = !this.clothOn;
    for (const { sheet, parts } of this.sheets) {
      if (!this.clothOn) sheet.reset(); // back to its place, then left alone
      if (wind) sheet.wind.copy(wind);
      else sheet.wind.set(0, 0, 0);
      const still = sheet.update(dt, toFrame) < 0.0002; // too little to see
      if (still && !(shifted && parts.some((part) => (this.overSoft as object[]).includes(part)))) continue;
      moving ||= !still;
      for (const part of parts) {
        part.move(sheet.delta);
        drawn.add(part);
      }
      sheet.markShown();
    }
    return moving;
  }

  /** Hair, beard, or brows with lashes: a model that rides on the head. `grow` scales its height off the skin; `graying` fades the lock at the left temple. */
  private addHair(style: string, name: string, kind: 'hair' | 'beard' | 'brows', grow = 1, graying = false): void {
    const { human } = this.assets;
    const id = `hair.${style}.${this.sex}`;
    const info = human.meta.hair[`${style}.${this.sex}`];
    if (!info) return;
    const rest = human.floats(`${id}.pos`);
    const ref = human.raw(`${id}.ref`);
    const bary = human.raw(`${id}.b`);
    const count = info.verts;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new THREE.BufferAttribute(human.raw(`${id}.nrm`) as Int8Array, 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.raw(`${id}.uv`) as Uint16Array, 2, true));
    const index = human.raw(`${id}.idx`) as Uint16Array;
    geometry.setIndex(new THREE.BufferAttribute(style === 'buns' ? withoutSideBuns(index, rest) : index, 1));
    // The head carries hair; what hangs below the neck goes partly with the chest, and sways.
    const HEAD = HUMANOID_BONES.indexOf('head');
    const CHEST = HUMANOID_BONES.indexOf('chest');
    const at = human.meta.bodies[`body.${STANDARD[this.sex]}`]!;
    const si = new Uint8Array(count * 4);
    const sw = new Uint8Array(count * 4);
    const flex = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const y = rest[i * 3 + 1]!;
      const below = kind === 'hair' ? ramp(at.joints.neck![1] + 0.03 - y, 0, 0.12) : 0;
      si[i * 4] = HEAD;
      si[i * 4 + 1] = CHEST;
      sw[i * 4 + 1] = Math.round(150 * below);
      sw[i * 4] = 255 - sw[i * 4 + 1]!;
      if (kind === 'hair') flex[i] = 0.55 * Math.min(0.26, Math.max(0, at.eye[1] + 0.02 - y));
    }
    geometry.setAttribute('flex', new THREE.BufferAttribute(flex, 1));
    if (graying) {
      const gray = Float32Array.from({ length: count }, (_, i) => {
        const [x, y, z] = [0, 1, 2].map((a) => rest[i * 3 + a]!) as [number, number, number];
        return ramp(x, 0.02, 0.035) * ramp(z, at.joints.head![2] + 0.02, at.joints.head![2] + 0.05) * (0.75 + 0.25 * Math.sin(x * 900 + y * 40));
      });
      geometry.setAttribute('gray', new THREE.BufferAttribute(gray, 1));
    }
    Figure.setSkin(geometry, { index: si, weight: sw });
    const mesh = this.skinned(name, geometry, kind === 'brows' ? this.browMaterial : graying ? this.grayingHair : this.hairMaterials[info.map - 1]!);
    if (kind === 'brows') mesh.castShadow = false;
    else swayingShadow(mesh);
    const skin = new Float32Array(3);
    const update = () => {
      const p = position.array as Float32Array;
      this.ride(p, rest, ref, bary, this.modeledOn, this.scalp);
      if (kind === 'brows') this.shut(p, id);
      const flatten = kind === 'hair' && this.hat;
      if (flatten || grow !== 1) {
        for (let i = 0; i < p.length; i += 3) {
          skin.fill(0);
          for (let r = 0; r < 3; r++) for (let a = 0; a < 3; a++) skin[a] = skin[a]! + (this.scalp[ref[i + r]! * 3 + a]! * bary[i + r]!) / 255;
          const k = grow * (flatten ? this.underHat(p[i + 1]!) : 1);
          for (let a = 0; a < 3; a++) p[i + a] = skin[a]! + (p[i + a]! - skin[a]!) * k;
        }
      }
      position.needsUpdate = true;
    };
    this.bound.set(name, { mesh, update, face: kind !== 'hair' });
  }
  private readonly browMaterial = Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), {
    userData: { tintChannel: 'hair', shade: 0.45, shared: true },
  });

  /** Hair above a hat's rim lies flat on the scalp: how much of a strand's height is left at `y`. */
  private underHat(y: number): number {
    if (!this.hat) return 1;
    const t = Math.min(1, Math.max(0, (y - this.info.eye[1] - 0.008) / 0.02));
    return 1 - 0.97 * t;
  }

  // ---- shape

  /** Mixes sliders, scan and expression into the cage. */
  private solve(character: CharacterData, state: LiveState, data: ScanData | null): void {
    const { human } = this.assets;
    const p = this.positions;
    p.set(this.cage);
    if (this.anime) return slimBody(this.info, p);
    if (data) addMorph(p, data.shape, 1);
    const shape: Record<string, number> = { ...(character.shape ?? {}) };
    if (!data) for (const part of Object.values(character.parts)) for (const [id, v] of Object.entries(PART_SHAPE[part ?? ''] ?? {})) shape[id] = (shape[id] ?? 0) + v;
    const eyes = carryEyes(character.shape);
    for (const [id, v] of [['eyeSize', 1.6 * (eyes.wide - 1) + 0.6 * (eyes.high - 1)], ['eyeOpen', 2.2 * (eyes.high - 1)], ['eyeTilt', eyes.tilt]] as const) if (v) shape[id] = (shape[id] ?? 0) + v;
    for (const [id, value] of Object.entries(shape)) addMorph(p, human.morph(`${id}${value < 0 ? '-' : '+'}`), Math.abs(value));
    const units = faceUnits(character.parts, state);
    this.lids[0] = units['eye-left-closure'] ?? 0;
    this.lids[1] = units['eye-right-closure'] ?? 0;
    for (const [unit, value] of Object.entries(units)) addMorph(p, human.morph(`x.${unit}`), value);
    this.scalp.set(p);
    const { ears } = raceOf(character);
    if (ears !== undefined) shapeEars(p, this.cage, this.info, ears);
  }

  /** Normals of the cage: all of it after a change of shape, else only what shows of it in the mouth. */
  private solveNormals(all: boolean): void {
    const { human } = this.assets;
    this.normals.fill(0);
    for (const part of ['teeth', 'tongue']) {
      const s = human.raw(`${part}.src`);
      addNormals(this.normals, this.positions, (this.extraTris[part] ??= Uint16Array.from(human.raw(`${part}.idx`), (i) => s[i]!)));
    }
    if (all) for (const part of ['cage.idx', 'drape.idx', 'skirt.idx']) addNormals(this.normals, this.positions, human.raw(part));
    normalize(this.normals);
  }
  private readonly extraTris: Record<string, Uint16Array> = {};

  /** Eyeballs go where the cage's sockets go, and grow with them. */
  private placeEyes(): void {
    const head = v3(this.info.joints.head!);
    const box = new THREE.Box3();
    const q = new THREE.Vector3();
    const measure = (p: Float32Array, verts: Uint16Array) => {
      box.makeEmpty();
      for (const v of verts) box.expandByPoint(q.fromArray(p, v * 3));
      const size = box.getSize(new THREE.Vector3());
      return { center: box.getCenter(new THREE.Vector3()), size: Math.max(size.x, size.y) };
    };
    for (const { mesh, verts } of this.eyes) {
      const [rest, now] = [measure(this.cage, verts), measure(this.positions, verts)];
      const [, y, z] = this.info.eye;
      mesh.position.set(rest.center.x < 0 ? -this.info.eyeX : this.info.eyeX, y, z).add(now.center).sub(rest.center).sub(head);
      mesh.scale.setScalar((this.info.eyeR * now.size) / rest.size);
    }
  }

  // ---- update

  /** Hair the models don't have: the curls of an afro, and the knot of half-up hair. */
  private setCurls(hair: string): void {
    if (this.curls) {
      this.curls.removeFromParent();
      this.curls.geometry.dispose();
      (this.curls.material as THREE.Material).dispose();
    }
    this.curls = hair === 'hair.afro' ? curlCloud(this.info, this.hat) : hair === 'hair.updo' || (hair === 'hair.halfup' && !this.hat) ? hairKnot(this.info, hair === 'hair.updo') : null;
    if (this.curls) this.bones.head!.add(this.curls);
  }

  /** Head size, horns, tusks, cat ears and tail. True when the pieces changed. */
  private setRace(character: CharacterData): boolean {
    const [wide, high] = raceOf(character).head;
    this.bones.head!.scale.set(wide, high, wide);
    const key = JSON.stringify([character.parts.race, racePieces(character).length]);
    if (key === this.raceKey) return false;
    this.raceKey = key;
    for (const group of this.racial) {
      group.removeFromParent();
      group.traverse((o) => {
        const { geometry, material } = o as THREE.Mesh;
        geometry?.dispose();
        (material as THREE.Material | undefined)?.dispose();
      });
    }
    this.racial = (['head', 'hips'] as const).map((on) => {
      const group = raceMeshes(character, this.anime ? animeBody(this.info) : this.info, on, this.anime ? 0.97 : 1, this.anime ? 0.52 : 1);
      if (this.anime) group.traverse((o) => { if ((o as THREE.Mesh).isMesh) shadeAnime((o as THREE.Mesh).material as THREE.Material, 'cloth'); });
      this.bones[on]!.add(group);
      return group;
    });
    return true;
  }

  /** Resolves to `springs` when a tail came or went. */
  async update(character: CharacterData, state: LiveState, data: ScanData | null): Promise<UpdateResult> {
    character = withRaceShape(character);
    const parts = character.parts;
    let added = false;
    const result = this.setRace(character) ? 'springs' : undefined;

    const outfitKey = [...WORN_SLOTS.map((slot) => parts[slot] ?? ''), ...(character.piecesOff ?? [])].join();
    if (outfitKey !== this.outfitKey) {
      this.outfitKey = outfitKey;
      this.remove('g.');
      this.garments.clear();
      const outfit = dress(parts, character.piecesOff);
      // Each look has its own turtleneck: their necks differ.
      for (const name of outfit.garments) if (!(this.anime ? /Throat$/ : /^(knitNeck|sweaterRoll)$/).test(name)) this.addGarment(name, outfit);
      this.addCloth(outfit);
      const { soft } = this;
      soft?.setGive(outfit.give);
      this.overSoft = soft ? [...this.garments.values()].filter(({ ref, w }) => ref.some((v, i) => w[i]! > 0 && soft.moves(v))) : [];
      this.hideCovered(outfit);
      added = true;
    }
    const hair = this.animeHead ? '' : (parts.hair ?? '');
    if (hair !== this.hairKey) {
      this.hairKey = hair;
      this.remove('hair');
      const style = HAIR[hair];
      if (style) this.addHair(style, 'hair', 'hair', 1, hair === 'hair.halfup');
      if (style && LOCKS.has(style)) this.addHair('buzz', 'hair:under', 'hair');
      added = true;
    }
    const beard = this.animeHead || hidesBeard(parts) ? '' : (parts.beard ?? '');
    if (beard !== this.beardKey) {
      this.beardKey = beard;
      this.remove('beard');
      if (BEARD[beard]) this.addHair('beard', 'beard', 'beard', BEARD[beard]);
      added = true;
    }
    if (!this.animeHead && !this.bound.has('brows')) {
      this.addHair('brows', 'brows', 'brows');
      added = true;
    }

    // Sliders and expressions are the anime head's own business.
    const shapeKey = this.anime ? 'anime' : JSON.stringify([character.shape ?? null, data?.key ?? null, data ? null : [parts.eyes], parts.race]);
    const faceKey = this.anime ? 'anime' : JSON.stringify([parts.eyes, parts.brows, parts.mouth, state]);
    const hat = !!parts.hat && parts.hat !== 'acc.headband';
    if (hat !== this.hat) {
      this.hat = hat;
      added = true;
    }
    if (added) this.setCurls(hair);
    const reshaped = shapeKey !== this.shapeKey || added;
    if (reshaped || faceKey !== this.faceKey) {
      this.shapeKey = shapeKey;
      this.faceKey = faceKey;
      this.solve(character, state, data);
      this.solveNormals(reshaped);
      for (const b of this.bound.values()) if (reshaped || b.face) b.update();
      if (reshaped) for (const { sheet } of this.sheets) sheet.setRest(this.positions, this.normals);
      this.placeEyes();
    }

    await this.animeHead?.update(character, state, hat);

    const eyeColor = character.tints.eyes ?? '#5a7fb0';
    if (!this.anime && eyeColor !== this.eyeKey) {
      this.eyeKey = eyeColor;
      this.eyeMaterial.map?.dispose();
      this.eyeMaterial.map = eyeTexture(eyeColor);
      this.eyeMaterial.needsUpdate = true;
    }

    const skinTint = character.tints.skin ?? '#e0b08f';
    const hairTint = character.tints.hair ?? '#3b2a2a';
    const paint = character.face?.paint ?? null;
    const { images } = this.assets;
    const swim = showsSkin(parts);
    const skinKey = JSON.stringify([skinTint, hairTint, swim, parts.beard, !!parts.hair]);
    if (this.anime) {
      if (skinTint !== this.skinKey) {
        this.skinKey = skinTint;
        const g = this.skinCanvas.getContext('2d')!;
        g.fillStyle = skinTint;
        g.fillRect(0, 0, this.skinCanvas.width, this.skinCanvas.height);
        this.skinMap.needsUpdate = true;
      }
    } else if (skinKey !== this.skinKey) {
      this.skinKey = skinKey;
      this.bare!.value = swim ? allSkin : this.underwear!;
      paintSkin(this.skinCanvas, images[`skin.${this.sex}`], images[`mask.${this.sex}`], {
        skin: skinTint,
        hair: hairTint,
        beard: parts.beard ?? null,
        scalp: !!parts.hair,
        swim,
        mean: this.assets.human.meta.skinMean[this.sex],
      });
      this.skinMap.needsUpdate = true;
    }
    if (!this.anime && paint !== this.paintKey) {
      this.paintKey = paint;
      const image = paint ? await loadImage(paint).catch(() => null) : null;
      if (paint !== this.paintKey) return result; // painted over meanwhile
      this.paint = image;
    }
    this.details.update(character, this.paint);
    for (const { mesh } of this.bound.values()) {
      const second = (mesh.material as THREE.Material).userData.second as { channel: string; color: { value: THREE.Color } } | undefined;
      if (second) second.color.value.set(character.tints[second.channel] ?? '#8a7a66');
    }
    return result;
  }

  /** Meters per unit of the paint square: like on the low-poly head, the eyes are at (±21.6, 104) of 256. */
  private get paintUnit(): number {
    return this.info.eyeX / 21.6;
  }

  /** Where makeup goes on this head's texture. */
  private get faceFit(): FaceFit {
    const { eye, mouth } = this.info;
    const unit = this.paintUnit;
    return {
      cm: [unit * 100, unit * 100],
      eye: { x: 21.6, y: 104, w: 0.0148 / unit, h: 0.0058 / unit },
      mouth: { y: 104 + (eye[1] - mouth[1] + 0.008) / unit, w: 0.0245 / unit },
      lips: true,
    };
  }

  /** Drops skin triangles the outfit covers, so nothing pokes through. */
  private hideCovered({ garments, seen, lined, kept }: Outfit): void {
    const { human } = this.assets;
    const all = this.skinIndex;
    const covered = new Uint8Array(Math.ceil(all.length / 24));
    for (const name of garments) {
      const mask = `hide.${this.sex}.${this.garmentId(name)}`;
      // A garment that is partly left out doesn't cover all it could.
      if ((!seen[name] || lined.includes(name)) && !kept[name] && human.has(mask)) human.raw(mask).forEach((bits, i) => (covered[i] = covered[i]! | bits));
    }
    this.shared.cuts.covered(garments.filter((name) => !kept[name]), this.sex, seen)?.forEach((bits, i) => (covered[i] = covered[i]! | bits));
    if (this.anime) {
      const src = human.raw(`skin.${this.sex}.src`);
      const rest = this.body.skin;
      for (let i = 0; i < all.length; i++) {
        const v = src[all[i]!]! * 3;
        const t = Math.floor(i / 3);
        if (!belowHead(this.info, rest[v + 1]!, rest[v + 2]!)) covered[t >> 3] = covered[t >> 3]! | (1 << (t & 7));
      }
    }
    const out: number[] = [];
    for (let t = 0; t < all.length / 3; t++) if (!((covered[t >> 3]! >> (t & 7)) & 1)) out.push(all[t * 3]!, all[t * 3 + 1]!, all[t * 3 + 2]!);
    this.bound.get('skin')!.mesh.geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(out), 1));
  }
}

/** For each vertex, one vertex that stands for the shape it is part of. */
export function shapesOf(triangles: ArrayLike<number>, count: number): number[] {
  const up = Array.from({ length: count }, (_, i) => i);
  const top = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let t = 0; t < triangles.length; t += 3) for (const k of [1, 2]) up[top(triangles[t + k]!)] = top(triangles[t]!);
  return up.map((_, i) => top(i));
}

/** The average place of each shape. */
export function middlesOf(shape: readonly number[], at: readonly BodySpot[]): Map<number, BodySpot> {
  const sums = new Map<number, BodySpot & { n: number }>();
  shape.forEach((id, i) => {
    const sum = sums.get(id) ?? { x: 0, y: 0, z: 0, along: 0, n: 0 };
    sums.set(id, { x: sum.x + at[i]!.x, y: sum.y + at[i]!.y, z: sum.z + at[i]!.z, along: sum.along + at[i]!.along, n: sum.n + 1 });
  });
  return new Map([...sums].map(([id, { n, ...s }]) => [id, { x: s.x / n, y: s.y / n, z: s.z / n, along: s.along / n }]));
}

/** Three bytes per vertex to four: GPUs want aligned attributes. */
function pad4(a: Int8Array): Int8Array {
  const out = new Int8Array((a.length / 3) * 4);
  for (let i = 0, j = 0; i < a.length; i += 3, j += 4) out.set([a[i]!, a[i + 1]!, a[i + 2]!], j);
  return out;
}

/** Unit eyeball looking down +z, with a slight corneal bulge and a front-projected UV. */
function eyeGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 28);
  g.rotateX(Math.PI / 2);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Seen from the front; the scale puts the texture's iris at a real iris's size.
    const k = z > 0 ? 0.6 : 0.6 / Math.max(1e-3, Math.hypot(x, y));
    uv.setXY(i, 0.5 + Math.max(-0.49, Math.min(0.49, x * k)), 0.5 + Math.max(-0.49, Math.min(0.49, y * k)));
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- pack

/** The mesh is modeled with its legs apart; stand with the feet under the hips. */
const leg = (x: number) => ({ upper: { aim: [x * 0.035, -1, 0.01] as THREE.Vector3Tuple }, lower: { aim: [x * 0.02, -1, -0.025] as THREE.Vector3Tuple }, foot: { aim: [x * 0.13, -0.27, 1] as THREE.Vector3Tuple } });
const STANCE: HumanoidPose = {
  leftUpperLeg: leg(1).upper, leftLowerLeg: leg(1).lower, leftFoot: leg(1).foot,
  rightUpperLeg: leg(-1).upper, rightLowerLeg: leg(-1).lower, rightFoot: leg(-1).foot,
};

/** Accessories are modeled around a big design head; fit them onto this one. */
function fits(info: BodyInfo): { head: Fit; neck: Fit } {
  const chin = info.eye[1] - 0.118;
  const radii = new THREE.Vector3((info.headMax[0] - info.headMin[0]) / 2 + 0.009, (info.top - chin) / 2 + 0.004, (info.headMax[2] - info.headMin[2]) / 2 + 0.007);
  const center = new THREE.Vector3(0, (info.top + chin) / 2, (info.headMax[2] + info.headMin[2]) / 2);
  return {
    head: { from: v3(DESIGN_HEAD.center), to: center, scale: radii.clone().divide(v3(DESIGN_HEAD.radii)) },
    neck: { from: v3(DESIGN_HEAD.neck), to: v3(info.joints.neck!).add(new THREE.Vector3(0, -0.03, 0.005)), scale: new THREE.Vector3(0.56, 0.5, 0.56) },
  };
}

function anchorsFor(info: BodyInfo): Record<string, [number, number, number]> {
  const f = fits(info);
  return Object.fromEntries(
    Object.entries(DESIGN_HEAD.anchors).map(([name, p]) => {
      const fit = name === 'neck' ? f.neck : f.head;
      return [name, v3(p as [number, number, number]).sub(fit.from).multiply(fit.scale).add(fit.to).toArray()];
    }).concat([['back', packAnchor(info)]]),
  );
}

/** A closed loop lying on the neck: from `back` to `front` (heights from the neck joint), `lift` off the skin, `over` more in front to clear clothes. */
function neckLoop({ cage, info }: Shaped, anime: boolean, back: number, front: number, lift: number, over = 0): THREE.CatmullRomCurve3 {
  const p = Float32Array.from(cage);
  if (anime) slimBody(info, p);
  const [, ny, nz] = info.joints.neck!;
  const near: [number, number, number][] = []; // angle (0 = front), height, radius
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]! - ny, p[i + 2]! - nz];
    const r = Math.hypot(x, z);
    if (y > -0.2 && y < (z > 0.02 ? 0.03 : 0.09) && r > 0.03 && r < 0.17) near.push([Math.atan2(x, z), y, r]);
  }
  const points = 28;
  const radii = Array.from({ length: points }, (_, k) => {
    const a = (k / points) * Math.PI * 2;
    const y = heightAt(a, back, front);
    let sum = 0;
    let total = 0;
    for (const [b, h, r] of near) {
      const turn = Math.atan2(Math.sin(a - b), Math.cos(a - b)) * 0.07;
      const w = Math.exp(-(turn * turn + (h - y) * (h - y)) / (2 * 0.008 * 0.008));
      sum += w * r;
      total += w;
    }
    const skin = total > 1e-6 ? sum / total : 0.07;
    if (!anime) return skin;
    // Around the anime head's own neck, too.
    const { z, neck, size = 1 } = headFrame(info);
    const [r, ahead] = [neck.r * size * 0.0108, z + (neck.z * size) / 100 - nz];
    return Math.max(skin, ahead * Math.cos(a) + Math.sqrt(r * r - (ahead * Math.sin(a)) ** 2));
  });
  return new THREE.CatmullRomCurve3(
    radii.map((_, k) => {
      const a = (k / points) * Math.PI * 2;
      const r = (radii[(k + points - 1) % points]! + radii[k]! * 2 + radii[(k + 1) % points]!) / 4 + lift + over * (0.5 + 0.5 * Math.cos(a));
      return new THREE.Vector3(Math.sin(a) * r, ny + heightAt(a, back, front), nz + Math.cos(a) * r);
    }),
    true,
  );
}

const heightAt = (angle: number, back: number, front: number) => back + (front - back) * (0.5 + 0.5 * Math.cos(angle)) ** 1.4;

/** Neckwear shaped to each body's own neck; the design-space versions are cut for a cartoon one. */
function neckParts(human: HumanAsset, anime: boolean): Record<string, ThreeBinding> {
  const make = (build: (ctx: BuildContext, loop: (back: number, front: number, lift: number, over?: number) => THREE.CatmullRomCurve3) => THREE.Object3D[]): ThreeBinding => ({
    kind: 'procedural',
    variantKey: bodyKey,
    anchor: 'neck',
    build: (ctx) => {
      const body = shapedBody(human, ctx.character, anime);
      const group = new THREE.Group();
      const inner = new THREE.Group();
      inner.position.fromArray(anchorsFor(body.info).neck!).negate();
      inner.add(...build(ctx, (back, front, lift, over) => neckLoop(body, anime, back, front, lift, over)));
      return group.add(inner);
    },
  });
  const tube = (curve: THREE.Curve<THREE.Vector3>, radius: number, material: THREE.Material, sides = 10) =>
    new THREE.Mesh(new THREE.TubeGeometry(curve, 96, radius, sides, true), material);
  return {
    'neck.choker': make((ctx, loop) => {
      const curve = loop(0.042, 0.004, 0.002);
      const charm = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), ctx.material('accent', { shade: 0.8 }));
      charm.position.copy(curve.getPoint(0)).add(new THREE.Vector3(0, -0.008, 0.005));
      // A flat band: the tube squashed against the neck by stacking thin rings.
      return [-0.005, 0, 0.005].map((y) => {
        const ring = tube(curve, 0.0035, ctx.material('accent'), 6);
        ring.position.y = y;
        return ring as THREE.Object3D;
      }).concat(charm);
    }),
    'neck.pendant': make((ctx, loop) => {
      const curve = loop(0.035, -0.07, 0.004, 0.014);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), ctx.material('accent'));
      gem.scale.set(0.8, 1.25, 0.5);
      gem.position.y = -0.017;
      const drop = springJoint(0.03, { stiffness: 7, drag: 0.15, gravity: 0.8 });
      drop.position.copy(curve.getPoint(0)).add(new THREE.Vector3(0, 0, 0.004));
      drop.add(gem);
      return [tube(curve, 0.0013, ctx.material(null, { color: '#b9b2a0' }), 6), drop];
    }),
    'acc.scarf': make((ctx, loop) => {
      const curve = loop(0.028, -0.022, 0.012);
      const knotAt = curve.getPoint(0.03).add(new THREE.Vector3(0, -0.012, 0.014));
      const wool = ctx.material('accent');
      const knot = springJoint(0.13, { stiffness: 10, drag: 0.3, gravity: 0.6 });
      const lower = springJoint(0.13, { stiffness: 8, drag: 0.3, gravity: 0.6 });
      for (const joint of [knot, lower]) {
        const piece = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.1, 6, 16), wool);
        piece.scale.z = 0.3;
        piece.position.y = -0.065;
        joint.add(piece);
      }
      lower.position.y = -0.125;
      knot.add(lower);
      // Leans out over the chest instead of hanging through it.
      const tail = new THREE.Group();
      tail.position.copy(knotAt);
      const chest = isFemale(ctx.character.parts);
      tail.rotation.x = chest ? -0.8 : -0.42;
      if (chest) tail.scale.y = 0.75;
      tail.add(knot);
      const second = tube(curve, 0.021, wool, 14);
      second.position.set(0.002, 0.022, -0.002);
      return [tube(curve, 0.024, wool, 14), second, tail];
    }),
  };
}

/**
 * What makes a scanned face its own, for a head with other proportions: the
 * scan's offsets without its overall size and place, turned into this head's
 * local stretch, and gentle around the eyes, where the lids must still shut.
 */
function ownShape(human: HumanAsset, scan: FaceScan): { shape: Morph } {
  const index = new Uint16Array(decodeBase64(scan.shape.index));
  const raw = new Int16Array(decodeBase64(scan.shape.delta));
  const base = human.floats('pos.average');
  const at = human.meta.bodies[DEFAULT_BODY]!;
  const frames = human.floats('head.frame');
  const slot = new Map(Array.from(human.raw('head.idx'), (v, i) => [v, i * 9]));
  const mean = [0, 0, 0], center = [0, 0, 0];
  const n = Math.max(1, index.length);
  for (let i = 0; i < index.length; i++) for (let c = 0; c < 3; c++) {
    mean[c]! += (raw[i * 3 + c]! * scan.shape.scale) / n;
    center[c]! += base[index[i]! * 3 + c]! / n;
  }
  let along = 0, size = 1e-9;
  for (let i = 0; i < index.length; i++) for (let c = 0; c < 3; c++) {
    const r = base[index[i]! * 3 + c]! - center[c]!;
    along += r * (raw[i * 3 + c]! * scan.shape.scale - mean[c]!);
    size += r * r;
  }
  const grow = along / size;
  const out = new Float32Array(index.length * 3);
  for (let i = 0; i < index.length; i++) {
    const v = index[i]! * 3;
    const f = slot.get(index[i]!);
    if (f === undefined) continue;
    const d = [0, 1, 2].map((c) => raw[i * 3 + c]! * scan.shape.scale - mean[c]! - grow * (base[v + c]! - center[c]!));
    const eye = Math.hypot(Math.abs(base[v]!) - at.eyeX, base[v + 1]! - at.eye[1], base[v + 2]! - at.eye[2] - at.eyeR);
    const k = 0.2 + 0.8 * ramp(eye, 0.012, 0.034);
    // Scans measure over a beard; a jaw that grows sideways would lose its edge.
    const jaw = 1 - 0.75 * ramp(at.eye[1] - base[v + 1]!, 0.03, 0.06);
    if (d[0]! * base[v]! > 0) d[0]! *= jaw;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = k * (frames[f + c * 3]! * d[0]! + frames[f + c * 3 + 1]! * d[1]! + frames[f + c * 3 + 2]! * d[2]!);
  }
  const scale = Math.max(1e-6, out.reduce((a, b) => Math.max(a, Math.abs(b)), 0) / 32000);
  return { shape: { index, delta: Int16Array.from(out, (x) => Math.round(x / scale)), scale } };
}

/** Builds the stylized pack from loaded assets. */
export function stylizedPack(assets: StylizedAssets, options: StylizedOptions = {}): ThreePack {
  const { human } = assets;
  const { meta } = human;
  /** The body's measures with the head it wears. */
  const wearing = (info: BodyInfo) => (options.anime ? animeBody(info) : info);
  const average = meta.bodies[DEFAULT_BODY]!;
  const base = human.floats(`pos.${DEFAULT_BODY.slice(5)}`);
  const si = human.raw('skinIndex');
  const sw = human.raw('skinWeight');
  // Heights and depths in the pose the wear rules are written for.
  const [spotY, spotZ] = [human.floats('spot.y'), human.floats('spot.z')];
  const [shoulder, wrist] = [average.joints.leftUpperArm!, average.joints.leftHand!];
  const [reachX, reachY] = [wrist[0] - shoulder[0], wrist[1] - shoulder[1]];
  const spots = Array.from({ length: meta.count }, (_, v): BodySpot => {
    let arm = 0;
    for (let k = 0; k < 4; k++) if (/Arm|Hand/.test(HUMANOID_BONES[si[v * 4 + k]!]!)) arm += sw[v * 4 + k]! / 255;
    const [x, y] = [Math.abs(base[v * 3]!), base[v * 3 + 1]!];
    return { x: base[v * 3]!, y: spotY[v]!, z: spotZ[v]!, along: arm > 0.4 ? Math.max(0, ((x - shoulder[0]) * reachX + (y - shoulder[1]) * reachY) / (reachX ** 2 + reachY ** 2)) : -1 };
  });

  // Above and in front of the shoulder, with the arms held out.
  const arms = Float32Array.from({ length: meta.count * 2 }, (_, i) => base[(i >> 1) * 3 + 1 + (i & 1)]! - shoulder[1 + (i & 1)]!);
  const cuts = new CutGarments(human, spots);
  const figures = new WeakMap<THREE.Object3D, Figure>();
  const scanCache = new Map<string, Promise<ScanData | null>>();
  const scanFor = (character: CharacterData): Promise<ScanData | null> => {
    const id = character.likeness?.id;
    if (!id || !options.scans || options.anime) return Promise.resolve(null);
    const key = `${id}#${options.scans.revision}`;
    let pending = scanCache.get(key);
    if (!pending) {
      pending = options.scans.get(id).then((scan) => {
        if (!scan) {
          scanCache.delete(key); // it may be added later
          return null;
        }
        return { key, ...ownShape(human, scan) };
      });
      pending.catch(() => scanCache.delete(key));
      scanCache.set(key, pending);
    }
    return pending;
  };

  const bindOf = (info: BodyInfo): BindPose => ({
    joints: Object.fromEntries(HUMANOID_BONES.map((b) => [b, v3(info.joints[b]!)])) as Record<HumanoidBone, THREE.Vector3>,
    tips: Object.fromEntries(['head', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'].map((b) => [b, v3(info.joints[`${b}Tip`]!)])),
  });
  const rigs = recent<BodyRig>(8);
  const rig = (character: CharacterData): BodyRig => {
    const { key, info, floor } = shapedBody(human, character, !!options.anime);
    return rigs(key, () => {
      const bind = { ...bindOf(info), floor };
      const anchors = Object.fromEntries(Object.entries(anchorsFor(wearing(info))).map(([name, [x, y, z]]) => [name, [x, y - floor, z] as [number, number, number]]));
      return { anchors, animations: animationsFor(bind, STANCE), clipShoulders: clipShouldersFor(bind) };
    });
  };

  const parts: Record<string, ThreeBinding> = {};
  for (const id of Object.keys(BUILDS)) {
    parts[id] = {
      kind: 'procedural',
      variantKey: bodyKey,
      build: (ctx) => {
        const figure = new Figure(assets, { spots, arms, cuts }, ctx.character, options.anime);
        figure.group.name = 'human';
        figures.set(figure.group, figure);
        return new THREE.Group().add(figure.group); // the renderer renames what it gets
      },
    };
  }
  // Drawn by the body itself: sliders, skin texture, garments and hair.
  for (const id of [
    ...Object.keys(RACES), ...Object.keys(HERITAGE), ...WORN_PARTS, ...Object.keys(HAIR), ...Object.keys(BEARD), 'beard.stubble',
    'eyes.round', 'eyes.sharp', 'eyes.sleepy', 'eyes.wide', 'eyes.narrow',
    'brows.soft', 'brows.straight', 'brows.stern', 'brows.worried',
    'mouth.smile', 'mouth.neutral', 'mouth.open', 'mouth.smirk',
  ]) parts[id] = { kind: 'texture' };
  const f = fits(wearing(average));
  Object.assign(parts, headAccessories(f.head, options.anime ? { x: 0.145, dy: -0.005, r: 0.122, strap: 0.06 } : undefined), neckParts(human, !!options.anime), scavengerGear((character) => {
    const { info, cage } = shapedBody(human, character, !!options.anime);
    if (!options.anime) return { info, cage };
    const slim = Float32Array.from(cage);
    slimBody(info, slim);
    return { info, cage: slim };
  }, bodyKey));
  if (options.anime) {
    const { chin, z, size = 1 } = headFrame(average);
    const eyes = anchorsFor(wearing(average)).eyes!;
    Object.assign(parts, animeGlasses([(eyes[0] * 100) / size, ((eyes[1] - chin) * 100) / size, ((eyes[2] - z) * 100) / size], size));
  }

  const anchors: Record<string, AnchorDef> = Object.fromEntries(
    Object.entries(anchorsFor(wearing(average))).map(([k, position]) => [k, { position, bone: k === 'neck' ? 'neck' : k === 'back' ? 'chest' : 'head' }]),
  );

  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: {
      position: [0, 1.2, options.anime ? 4.75 : 4.5],
      target: [0, options.anime ? 0.96 : 0.92, 0],
      fov: 26,
      minDistance: 0.45,
      head: options.anime ? { position: [0.16, 1.69, 1.28], target: [0, 1.655, 0.03] } : { position: [0.16, 1.62, 1.12], target: [0, 1.585, 0.03] },
    },
    standardMaterials: true,
    slotOf: (mesh, character) => (/^(g|q)\./.test(mesh) ? (garmentSlot(mesh.replace(/^g\./, ''), character.parts) ?? 'top') : /^face/.test(mesh) ? 'head' : /^(hair|brows|beard|lashes)/.exec(mesh)?.[1]),
    icons: OPTION_SHOTS,
    anchors,
    idleAnimation: 'idle',
    tPoseAnimation: 'tPose',
    animationInfo: HUMANOID_ANIMATIONS,
    props: propsFor(HUMANOID_PROPS, bindOf(average)),
    rig,
    springColliders: [
      { position: [0, average.eye[1] + 0.02, 0.04], radius: 0.08, bone: 'head' },
      { position: [0, average.joints.neck![1] - 0.1, -0.02], radius: 0.12, bone: 'chest' },
    ],
    setup(scene, renderer) {
      const { anime } = options;
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = anime ? 1 : 0.38;
      pmrem.dispose();
      renderer.toneMapping = anime ? THREE.NoToneMapping : THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 0.92;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const key = new THREE.DirectionalLight(0xfff7ee, anime ? 1 : 2.4);
      key.position.set(1.3, 3.1, 2.6);
      key.target.position.set(0, 1, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, { left: -1.05, right: 1.05, top: 1.15, bottom: -1.15, near: 1, far: 6 });
      key.shadow.normalBias = 0.012;
      key.shadow.bias = -0.0006;
      key.shadow.radius = 4;
      const rim = new THREE.DirectionalLight(0xcfe0ff, anime ? 0.25 : 0.9);
      rim.position.set(-2, 2.4, -2.2);
      const fill = new THREE.DirectionalLight(0xdde6ff, anime ? 0 : 0.45);
      fill.position.set(-2.2, 1.4, 2.2);
      scene.add(key, key.target, rim, fill);
    },
    stature: raceStature,
    async update(root, character, state) {
      const group = root.getObjectByName('human');
      const figure = group && figures.get(group);
      if (!figure) return;
      return figure.update(character, state, await scanFor(character));
    },
    simulate(root, dt, frame, wind) {
      const group = root.getObjectByName('human');
      return (group && figures.get(group)?.simulate(dt, frame, wind)) ?? false;
    },
    ...(options.anime ? {
      look(root, at) {
        const group = root.getObjectByName('human');
        if (group) figures.get(group)?.look(at);
      },
    } satisfies Pick<ThreePack, 'look'> : {}),
    grab(root, hit) {
      const group = root.getObjectByName('human');
      return (group && figures.get(group)?.grab(hit)) ?? null;
    },
    viewOptions: ['clothPhysics', 'clothLooseness', 'bodyPhysics', 'bodySoftness', 'fabricDetail', ...(options.anime ? (['cinematic', 'lookAtPointer'] as const) : (['skinDetail'] as const)), 'shadows'],
    setOptions(root, options) {
      const group = root.getObjectByName('human');
      if (group) figures.get(group)?.setOptions(options);
    },
    parts,
  };
}

/** Loads the asset folder and builds the pack. */
export async function loadStylizedPack(baseUrl: string, options: StylizedOptions = {}): Promise<ThreePack> {
  return stylizedPack(await loadStylizedAssets(baseUrl), options);
}
