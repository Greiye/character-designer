/**
 * Realistic look: the same registry and character file as the low-poly pack,
 * drawn as a real human. One skinned skeleton with the low-poly rig's bone
 * names, so its clips, attach points and `FaceAnimator` work unchanged.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CharacterData } from '../../core';
import type { ViewOptions } from '../../core/options';
import { springJoint } from '../../renderers/three/springs';
import type { AnchorDef, BodyRig, BuildContext, LiveState, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { HUMANOID_BONES, humanoidClips, type HumanoidBone, type HumanoidPose } from '../humanoid/rig';
import { DESIGN_HEAD, type Fit } from '../placeholder/three';
import { headAccessories } from './accessories';
import { ClothSheet, fastNormals, type LegCapsule, type SheetPoint } from './cloth';
import {
  HumanAsset,
  PART_SHAPE,
  addMorph,
  addNormals,
  drape,
  faceUnits,
  meshEdges,
  normalize,
  type BodyInfo,
  type GearMeta,
  type HumanMeta,
} from './human';
import { decodeBase64, type FaceScan, type FaceScanStore } from './likeness';
import { eyeTexture, fabricMaterial, lashTexture, setDetail, skinMaterial, swayingHair, swayingShadow, type Fabric } from './materials';
import { paintSkin, type SkinImages } from './skin';
import { WORN_PARTS, WORN_SLOTS, dress, ramp, type BodySpot, type Outfit } from './wear';

/** Hairstyles the human asset has no strands for yet, and the closest one it has. */
const HAIR_STAND_IN: Record<string, string> = { 'hair.swept': 'hair.bob' };

export interface RealisticAssets {
  human: HumanAsset;
  images: SkinImages;
  detail: HTMLImageElement;
  hair: HTMLImageElement;
}

export interface RealisticOptions {
  /** Where personal face scans are kept. Without it, characters with a scan show their slider face. */
  scans?: FaceScanStore;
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

/** Loads the realistic asset folder (`human`, `gear` and the textures). */
export async function loadRealisticAssets(baseUrl: string): Promise<RealisticAssets> {
  const at = (file: string) => `${baseUrl.replace(/\/?$/, '/')}${file}`;
  const [meta, buffer, gearMeta, gear, skin, detail, mask, brow, brow4, hair] = await Promise.all([
    fetchOk(at('human.json')).then((r) => r.json() as Promise<HumanMeta>),
    fetchOk(at('human.bin')).then((r) => r.arrayBuffer()),
    fetchOk(at('gear.json')).then((r) => r.json() as Promise<GearMeta>),
    fetchOk(at('gear.bin')).then((r) => r.arrayBuffer()),
    ...['skin', 'detail', 'mask', 'brow', 'brow4', 'hair'].map((f) => loadImage(at(`${f}.webp`))),
  ] as [Promise<HumanMeta>, Promise<ArrayBuffer>, Promise<GearMeta>, Promise<ArrayBuffer>, ...Promise<HTMLImageElement>[]]);
  return { human: new HumanAsset(meta, buffer, { meta: gearMeta, buffer: gear }), images: { skin: skin!, mask: mask!, brow: brow!, brow4: brow4! }, detail: detail!, hair: hair! };
}

const DEFAULT_BODY = 'body.average';
const bodyInfo = (asset: HumanAsset, id: string | null | undefined): [string, BodyInfo] => {
  const key = id && asset.meta.bodies[id] ? id : DEFAULT_BODY;
  return [key, asset.meta.bodies[key]!];
};
const v3 = (p: [number, number, number]) => new THREE.Vector3(...p);

interface BoundMesh {
  mesh: THREE.SkinnedMesh;
  /** Writes positions (and normals, where bound to the skin) from the base vertices. */
  update(): void;
  /** Moves with expressions, so it updates while talking and blinking. */
  face: boolean;
}

/** Soft clothes, which give way under armor. */
const PRESSED = new Set(['tee', 'teeRib', 'teeS', 'under', 'fieldCollar', 'jacket', 'jacketTrim', 'jacketCuff', 'jacketHem', 'robeTop', 'robeTrim', 'robeCuff', 'pants', 'field', 'fieldTrim', 'fieldCuff', 'fieldPocket', 'fieldFlap', 'cargo', 'cargoPocket', 'cargoFlap', 'cargoKnee']);

interface ScanData {
  /** Changes when the stored scan does. */
  key: string;
  scan: FaceScan;
  index: Uint16Array;
  delta: Int16Array;
  skin: HTMLImageElement;
  hair: HTMLImageElement | null;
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

class HumanFigure {
  readonly group = new THREE.Group();
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly skeleton: THREE.Skeleton;
  private readonly rootBone: THREE.Bone;
  private readonly bound = new Map<string, BoundMesh>();
  private readonly eyes: { mesh: THREE.Mesh; verts: Uint16Array }[] = [];
  private readonly info: BodyInfo;
  private readonly bodyId: string;
  private readonly skinCanvas: HTMLCanvasElement;
  private readonly skinMap: THREE.CanvasTexture;
  private readonly eyeMaterial = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0 });
  private readonly hairMaterial: THREE.MeshStandardMaterial;
  private scanHairMap: THREE.Texture | null = null;
  private readonly keepIndex: Uint16Array;
  private shapeKey = '';
  private faceKey = '';
  private skinKey = '';
  private eyeKey = '';
  private outfitKey = '';
  private hairKey = '';
  private beardKey = '';
  private hat = false;
  private readonly garments = new Map<string, { ref: Uint16Array; w: Uint8Array; move(delta: Float32Array | null): void }>();
  private readonly sheets: { sheet: ClothSheet; parts: { move(delta: Float32Array | null): void }[] }[] = [];
  private clothFrame: THREE.Object3D | undefined;
  private readonly toFrame = new THREE.Matrix4();
  /** Stands in for all the strands: they lean the way this one spring bone does. */
  private readonly hairSpring = springJoint(0.2, { stiffness: 6, drag: 0.16, gravity: 0, maxAngle: 0.55, collide: false });
  private readonly hairSway = { value: new THREE.Vector3() };

  constructor(
    private readonly assets: RealisticAssets,
    private readonly shared: { edges: ReturnType<typeof meshEdges>; headWeight: Float32Array; spots: BodySpot[] },
    character: CharacterData,
  ) {
    const { human } = assets;
    [this.bodyId, this.info] = bodyInfo(human, character.parts.body);
    this.positions = new Float32Array(human.meta.count * 3);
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

    this.skinCanvas = document.createElement('canvas');
    this.skinCanvas.width = this.skinCanvas.height = assets.images.skin.naturalWidth;
    this.skinMap = new THREE.CanvasTexture(this.skinCanvas);
    this.skinMap.colorSpace = THREE.SRGBColorSpace;
    this.skinMap.anisotropy = 8;
    const detail = new THREE.Texture(assets.detail);
    detail.needsUpdate = true;
    detail.anisotropy = 4;
    const hairMap = new THREE.Texture(assets.hair);
    hairMap.colorSpace = THREE.SRGBColorSpace;
    hairMap.anisotropy = 8;
    hairMap.needsUpdate = true;
    this.hairMaterial = swayingHair(new THREE.MeshStandardMaterial({
      map: hairMap, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, vertexColors: true, alphaToCoverage: true,
    }), this.hairSway);
    this.hairMaterial.userData = { tintChannel: 'hair', shade: 2.1, shared: true };
    this.bones.head!.add(this.hairSpring);

    this.keepIndex = human.raw('skin.idx') as Uint16Array;
    const skin = this.addSurface('skin', skinMaterial(this.skinMap, detail), true);
    // Baked ambient light: folds and the inside of the mouth go dark and warm.
    const ao = human.raw('skin.ao');
    const shade = new Float32Array(ao.length * 3);
    for (let i = 0; i < ao.length; i++) {
      const a = ao[i]! / 255;
      shade.set([a ** 0.75, a ** 1.15, a ** 1.25], i * 3);
    }
    skin.geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    const lash = this.addSurface('lashes', new THREE.MeshStandardMaterial({ map: lashTexture(), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1, alphaToCoverage: true }), true);
    lash.castShadow = false;
    this.addSurface('teeth', new THREE.MeshStandardMaterial({ color: '#d9cfbd', roughness: 0.3, side: THREE.DoubleSide }), true).castShadow = false;
    this.addSurface('tongue', new THREE.MeshStandardMaterial({ color: '#8e3f3e', roughness: 0.45, side: THREE.DoubleSide }), true).castShadow = false;
    const ball = eyeGeometry();
    for (const side of ['l', 'r']) {
      const mesh = new THREE.Mesh(ball, this.eyeMaterial);
      mesh.name = `eye.${side}`;
      mesh.receiveShadow = true;
      this.bones.head!.add(mesh);
      this.eyes.push({ mesh, verts: human.raw(`eye.${side}`) as Uint16Array });
    }
  }

  // ---- meshes bound to the base vertices

  private skinned(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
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

  /** Part of the body itself: each vertex is one base vertex with its own UV. */
  private addSurface(name: string, material: THREE.Material, face: boolean): THREE.SkinnedMesh {
    const { human } = this.assets;
    const src = human.raw(`${name}.src`) as Uint16Array;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(src.length * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(src.length * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.raw(`${name}.uv`) as Uint16Array, 2, true));
    geometry.setIndex(new THREE.BufferAttribute(human.raw(`${name}.idx`) as Uint16Array, 1));
    HumanFigure.setSkin(geometry, this.weightsFor(src, null, 1, src.length));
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
    this.bound.set(name, { mesh, update, face });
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

  private addGarment(name: string, outfit: Outfit): void {
    const { human } = this.assets;
    const id = `g.${name}`;
    const info = human.garment(name)!;
    const seen = outfit.seen[name];
    const inset = outfit.inset[name];
    const cap = outfit.cap[name];
    const back = outfit.back[name] ?? 0;
    const ref = human.raw(`${id}.ref`);
    const w = human.raw(`${id}.w`);
    const h = human.floats(`${id}.h`);
    const off = human.floats(`${id}.off`);
    const count = h.length;
    const pressed = PRESSED.has(name);
    if (inset || cap || pressed) {
      const { spots } = this.shared;
      for (let i = 0; i < count; i++) {
        // Where this vertex is: between the base vertices it hangs on.
        const at = { y: 0, z: 0, along: spots[ref[i * 4]!]!.along };
        for (let r = 0; r < 4; r++) {
          const spot = spots[ref[i * 4 + r]!]!;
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
    if (back) for (let i = 2; i < off.length; i += 3) off[i] = off[i]! - back;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', new THREE.BufferAttribute(human.floats(`${id}.uv`), 2));
    // Baked in the builder: fold shading, and distances to the hem and seams for stitching.
    geometry.setAttribute('shade', new THREE.BufferAttribute(human.raw(`${id}.ao`) as Uint8Array, 1, true));
    geometry.setAttribute('stitch', new THREE.BufferAttribute(pad4(human.raw(`${id}.st`) as Int8Array), 4, true));
    let triangles = human.raw(`${id}.idx`) as Uint16Array;
    if (seen) {
      triangles = triangles.filter((_, i, all) => seen(this.shared.spots[ref[all[i - (i % 3)]! * 4]!]!));
    }
    geometry.setIndex(new THREE.BufferAttribute(triangles, 1));
    HumanFigure.setSkin(geometry, this.weightsFor(ref, w, 4, count));
    const mesh = this.skinned(id, geometry, fabricMaterial(info.mat as Fabric, info.tint, info.shade));
    const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('normal', normal);
    const index = geometry.getIndex()!.array;
    /** The garment at rest; cloth motion is added on top. */
    const still = new Float32Array(count * 3);
    const move = (delta: Float32Array | null) => {
      const p = position.array as Float32Array;
      p.set(still);
      if (delta) {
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
        p[i * 3 + 1] = Math.max(0.001, y + ny * l + off[i * 3 + 1]!); // soles rest on the floor
        p[i * 3 + 2] = z + nz * l + off[i * 3 + 2]!;
      }
      move(null);
    };
    this.bound.set(id, { mesh, update, face: false });
    this.garments.set(name, { ref: ref as Uint16Array, w: w as Uint8Array, move });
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
    const base = human.floats(`pos.${this.bodyId.slice(5)}`);
    const index = human.raw('skinIndex');
    const weight = human.raw('skinWeight');
    const isArm = HUMANOID_BONES.map((b) => /Arm|Hand/.test(b));
    for (const def of CLOTH) {
      const parts = def.parts.filter((n) => names.includes(n)).map((n) => this.garments.get(n)!);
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
        return { slack: slack * free, inward: inward * free };
      });
      const triangles = human.raw(def.net) as Uint16Array;
      const legs = def.legs ? LEGS : [];
      const sheet = new ClothSheet(verts, triangles, points, { index, weight }, this.skeleton, human.meta.count, legs);
      this.sheets.push({ sheet, parts });
    }
  }

  private clothOn = true;
  private clothFlat = false;

  setOptions(options: ViewOptions): void {
    if (options.clothPhysics !== this.clothOn) this.clothFlat = false;
    this.clothOn = options.clothPhysics;
    for (const { sheet } of this.sheets) sheet.looseness = options.clothLooseness;
    for (const { mesh } of this.bound.values()) {
      setDetail(mesh.material as THREE.Material, { fabric: options.fabricDetail, skin: options.skinDetail });
    }
  }

  /** Leans the hair and runs the cloth. Inertia is measured in `frame`'s space, or in the world. */
  simulate(dt: number, frame?: THREE.Object3D, wind?: THREE.Vector3): boolean {
    this.hairSway.value.copy(HANG).applyQuaternion(this.hairSpring.quaternion).sub(HANG);
    if (!this.sheets.length || (!this.clothOn && this.clothFlat)) return false;
    this.group.updateWorldMatrix(true, true);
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
      if (sheet.update(dt, toFrame) < 0.0002) continue; // too little to see
      moving = true;
      for (const part of parts) part.move(sheet.delta);
      sheet.markShown();
    }
    return moving;
  }

  /** Hair and beard: strips of strands, each rooted on a skin triangle. */
  private addHair(id: string, name: string, face: boolean): void {
    const { human } = this.assets;
    const info = human.meta.hair[id];
    if (!info) return;
    const ref = human.raw(`h.${id}.ref`);
    const bary = human.raw(`h.${id}.b`);
    const off = human.floats(`h.${id}.off`);
    const n8 = human.raw(`h.${id}.n`) as Int8Array;
    const col = human.raw(`h.${id}.col`);
    const tone = human.raw(`h.${id}.tone`);
    const count = info.verts;
    const card = new Uint16Array(count);
    const uv = new Float32Array(count * 2);
    const color = new Float32Array(count * 3);
    const index = new Uint32Array(info.tris * 3);
    let v = 0, c = 0, t = 0;
    for (const [cards, seg] of info.groups) {
      for (let i = 0; i < cards; i++, c++) {
        const flip = col[c]! & 1;
        const lane = col[c]! >> 1;
        for (let s = 0; s <= seg; s++) {
          for (let e = 0; e < 2; e++) {
            card[v] = c;
            uv[v * 2] = (lane + (e ^ flip)) / 8;
            uv[v * 2 + 1] = 1 - s / seg;
            const k = tone[v]! / 160;
            color.set([k, k, k], v * 3);
            if (s < seg && e === 0) {
              index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], t);
              t += 6;
            }
            v++;
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    const flex = new THREE.BufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute('flex', flex);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    // The head carries hair; what hangs below the neck goes partly with the chest.
    const HEAD = HUMANOID_BONES.indexOf('head');
    const CHEST = HUMANOID_BONES.indexOf('chest');
    const si = new Uint8Array(count * 4);
    const sw = new Uint8Array(count * 4);
    const root = new Float32Array(3);
    const average = human.meta.bodies[DEFAULT_BODY]!;
    const base = human.floats(`pos.${DEFAULT_BODY.slice(5)}`);
    for (let i = 0; i < count; i++) {
      const r = card[i]! * 3;
      root[1] = 0;
      for (let k = 0; k < 3; k++) root[1] += (base[ref[r + k]! * 3 + 1]! * bary[r + k]!) / 255;
      const below = Math.min(1, Math.max(0, (average.joints.neck![1] + 0.03 - (root[1] + off[i * 3 + 1]!)) / 0.12));
      si[i * 4] = HEAD;
      si[i * 4 + 1] = CHEST;
      sw[i * 4 + 1] = face ? 0 : Math.round(190 * below * below * (3 - 2 * below));
      sw[i * 4] = 255 - sw[i * 4 + 1]!;
    }
    HumanFigure.setSkin(geometry, { index: si, weight: sw });
    const mesh = this.skinned(name, geometry, this.hairMaterial);
    swayingShadow(mesh);
    // Hair modeled on the average head stretches with a wider or longer one.
    const update = () => {
      const p = position.array as Float32Array;
      const k = (this.info.top - this.info.eye[1]) / (average.top - average.eye[1]);
      for (let i = 0; i < count; i++) {
        const r = card[i]! * 3;
        for (let a = 0; a < 3; a++) {
          root[a] = (this.positions[ref[r]! * 3 + a]! * bary[r]! + this.positions[ref[r + 1]! * 3 + a]! * bary[r + 1]! + this.positions[ref[r + 2]! * 3 + a]! * bary[r + 2]!) / 255;
        }
        const flat = face ? 1 : this.underHat(root[1]! + off[i * 3 + 1]! * k);
        for (let a = 0; a < 3; a++) p[i * 3 + a] = root[a]! + off[i * 3 + a]! * k * flat;
        if (!face) flex.setX(i, strandFlex(off, i, k * flat));
      }
      position.needsUpdate = flex.needsUpdate = true;
    };
    this.bound.set(name, { mesh, update, face });
  }

  private addScanHair(data: ScanData, part: NonNullable<FaceScan['hair']>['parts'][number]): void {
    if (!this.scanHairMap && data.hair) {
      this.scanHairMap = new THREE.Texture(data.hair);
      this.scanHairMap.colorSpace = THREE.SRGBColorSpace;
      this.scanHairMap.flipY = false;
      this.scanHairMap.needsUpdate = true;
    }
    const raw = new Int16Array(decodeBase64(part.position));
    const rest = Float32Array.from(raw, (x) => x * part.scale);
    const count = rest.length / 3;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(decodeBase64(part.normal)), 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(decodeBase64(part.uv)), 2, true));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(decodeBase64(part.index)), 1));
    const HEAD = HUMANOID_BONES.indexOf('head');
    const si = new Uint8Array(count * 4);
    const sw = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      si[i * 4] = HEAD;
      sw[i * 4] = 255;
    }
    HumanFigure.setSkin(geometry, { index: si, weight: sw });
    // Offsets from the skin each strand grows on; the file gives them relative to that skin.
    const ref = part.ref ? new Uint16Array(decodeBase64(part.ref)) : null;
    const bary = part.weight ? new Uint8Array(decodeBase64(part.weight)) : null;
    const material = swayingHair(new THREE.MeshStandardMaterial({ map: this.scanHairMap, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.75, alphaToCoverage: true }), this.hairSway);
    const flex = new THREE.BufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute('flex', flex);
    const root = new Float32Array(3);
    const mesh = this.skinned(`${part.name}:scan`, geometry, material);
    swayingShadow(mesh);
    const update = () => {
      const p = position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        root.fill(0);
        if (ref && bary) for (let r = 0; r < 3; r++) for (let a = 0; a < 3; a++) root[a] = root[a]! + (this.positions[ref[i * 3 + r]! * 3 + a]! * bary[i * 3 + r]!) / 255;
        const flat = ref && part.name === 'hair' ? this.underHat(root[1]! + rest[i * 3 + 1]!) : 1;
        for (let a = 0; a < 3; a++) p[i * 3 + a] = root[a]! + rest[i * 3 + a]! * flat;
        if (ref && part.name === 'hair') flex.setX(i, strandFlex(rest, i, flat));
      }
      position.needsUpdate = flex.needsUpdate = true;
    };
    this.bound.set(`${part.name}:scan`, { mesh, update, face: part.name === 'beard' });
  }

  /** Hair above a hat's rim lies flat on the scalp: how much of a strand's height is left at `y`. */
  private underHat(y: number): number {
    if (!this.hat) return 1;
    const t = Math.min(1, Math.max(0, (y - this.info.eye[1] - 0.028) / 0.02));
    return 1 - 0.9 * t;
  }

  // ---- shape

  /** Mixes body, sliders, scan and expression into the base vertices. */
  private solve(character: CharacterData, state: LiveState, data: ScanData | null): void {
    const { human } = this.assets;
    const p = this.positions;
    const raw = human.raw(`pos.${this.bodyId.slice(5)}`);
    const k = human.scale(`pos.${this.bodyId.slice(5)}`);
    for (let i = 0; i < p.length; i++) p[i] = raw[i]! * k;
    if (data) {
      // The scan was fitted to one body's head: bring that head over, then add the offsets.
      const from = human.meta.bodies[data.scan.body] ? data.scan.body : DEFAULT_BODY;
      if (from !== this.bodyId) {
        const other = human.raw(`pos.${from.slice(5)}`);
        const a = human.meta.bodies[from]!.joints.head!;
        const b = this.info.joints.head!;
        const w = this.shared.headWeight;
        for (let v = 0; v < w.length; v++) {
          if (!w[v]) continue;
          for (let c = 0; c < 3; c++) p[v * 3 + c] = p[v * 3 + c]! * (1 - w[v]!) + (other[v * 3 + c]! * k - a[c]! + b[c]!) * w[v]!;
        }
      }
      addMorph(p, { index: data.index, delta: data.delta, scale: data.scan.shape.scale }, 1);
    }
    const shape: Record<string, number> = { ...(character.shape ?? {}) };
    if (!data) for (const part of Object.values(character.parts)) for (const [id, v] of Object.entries(PART_SHAPE[part ?? ''] ?? {})) shape[id] = (shape[id] ?? 0) + v;
    for (const [id, value] of Object.entries(shape)) addMorph(p, human.morph(`${id}${value < 0 ? '-' : '+'}`), Math.abs(value));
    for (const [unit, value] of Object.entries(faceUnits(character.parts, state))) addMorph(p, human.morph(`x.${unit}`), value);
  }

  private solveNormals(): void {
    const { human } = this.assets;
    this.normals.fill(0);
    const src = human.raw('skin.src');
    const idx = this.keepIndex;
    const tris = this.baseTris ??= Uint16Array.from(idx, (i) => src[i]!);
    addNormals(this.normals, this.positions, tris);
    for (const part of ['lashes', 'teeth', 'tongue']) {
      const s = human.raw(`${part}.src`);
      addNormals(this.normals, this.positions, (this.extraTris[part] ??= Uint16Array.from(human.raw(`${part}.idx`), (i) => s[i]!)));
    }
    for (const part of ['drape.idx', 'skirt.idx']) addNormals(this.normals, this.positions, human.raw(part));
    normalize(this.normals);
  }
  private baseTris: Uint16Array | null = null;
  private readonly extraTris: Record<string, Uint16Array> = {};

  private placeEyes(): void {
    const head = v3(this.info.joints.head!);
    const lo = new THREE.Vector3();
    const hi = new THREE.Vector3();
    const q = new THREE.Vector3();
    for (const { mesh, verts } of this.eyes) {
      lo.setScalar(Infinity);
      hi.setScalar(-Infinity);
      for (const v of verts) {
        q.fromArray(this.positions, v * 3);
        lo.min(q);
        hi.max(q);
      }
      mesh.position.copy(lo).add(hi).multiplyScalar(0.5).sub(head);
      mesh.scale.setScalar(Math.max(hi.x - lo.x, hi.y - lo.y) / 2);
    }
  }

  // ---- update

  async update(character: CharacterData, state: LiveState, data: ScanData | null): Promise<void> {
    const { human } = this.assets;
    const parts = character.parts;
    const ownHair = !!data?.hair && character.likeness?.hair !== false;
    let added = false;

    const outfitKey = WORN_SLOTS.map((slot) => parts[slot] ?? '').join();
    if (outfitKey !== this.outfitKey) {
      this.outfitKey = outfitKey;
      this.remove('g.');
      this.garments.clear();
      const outfit = dress(parts);
      for (const name of outfit.garments) this.addGarment(name, outfit);
      this.addCloth(outfit);
      this.hideCovered(outfit.skin);
      added = true;
    }
    const hair = ownHair ? `scan:${data!.key}` : HAIR_STAND_IN[parts.hair ?? ''] ?? parts.hair ?? '';
    if (hair !== this.hairKey) {
      this.hairKey = hair;
      this.remove('hair');
      this.scanHairMap?.dispose();
      this.scanHairMap = null;
      const own = ownHair ? data!.scan.hair!.parts.find((p) => p.name === 'hair') : undefined;
      if (own) this.addScanHair(data!, own);
      else this.addHair(hair, 'hair', false);
      added = true;
    }
    const beard = ownHair ? `scan:${data!.key}` : (parts.beard ?? '');
    if (beard !== this.beardKey) {
      this.beardKey = beard;
      this.remove('beard');
      const own = ownHair ? data!.scan.hair!.parts.find((p) => p.name === 'beard') : undefined;
      if (own) this.addScanHair(data!, own);
      else this.addHair(beard, 'beard', true);
      added = true;
    }

    const shapeKey = JSON.stringify([character.shape ?? null, data?.key ?? null, data ? null : [parts.eyes]]);
    const faceKey = JSON.stringify([parts.eyes, parts.mouth, state]);
    const hat = !!parts.hat && parts.hat !== 'acc.headband';
    if (hat !== this.hat) {
      this.hat = hat;
      added = true;
    }
    const reshaped = shapeKey !== this.shapeKey || added;
    if (reshaped || faceKey !== this.faceKey) {
      this.shapeKey = shapeKey;
      this.faceKey = faceKey;
      this.solve(character, state, data);
      this.solveNormals();
      if (reshaped) {
        drape(this.positions, this.normals, this.shared.edges);
        this.solveNormals();
      }
      for (const b of this.bound.values()) if (reshaped || b.face) b.update();
      if (reshaped) for (const { sheet } of this.sheets) sheet.setRest(this.positions, this.normals);
      this.placeEyes();
    }

    const eyeColor = character.tints.eyes ?? '#5a7fb0';
    if (eyeColor !== this.eyeKey) {
      this.eyeKey = eyeColor;
      this.eyeMaterial.map?.dispose();
      this.eyeMaterial.map = eyeTexture(eyeColor);
      this.eyeMaterial.needsUpdate = true;
    }

    const skinTint = character.tints.skin ?? '#e0b08f';
    const hairTint = character.tints.hair ?? '#3b2a2a';
    const paint = character.face?.paint ?? null;
    const skinKey = JSON.stringify([skinTint, hairTint, parts.brows, ownHair ? 'own' : [parts.beard, !!parts.hair], data?.key ?? null, paint?.length ?? 0, paint?.slice(-48) ?? '']);
    if (skinKey !== this.skinKey) {
      this.skinKey = skinKey;
      paintSkin(this.skinCanvas, this.assets.images, {
        skin: skinTint,
        hair: hairTint,
        brows: parts.brows ?? null,
        beard: ownHair ? null : (parts.beard ?? null),
        scalp: !ownHair && !!parts.hair,
        mean: human.meta.skinMeanSrgb,
        scan: data ? { image: data.skin, mean: data.scan.skin.mean } : null,
      });
      this.skinMap.needsUpdate = true;
      if (paint) await this.addPaint(paint, skinKey);
    }
  }

  /** Face paint: projected from the front onto the head's texture. */
  private async addPaint(src: string, key: string): Promise<void> {
    const image = await loadImage(src).catch(() => null);
    if (!image || key !== this.skinKey) return;
    const { human } = this.assets;
    const g = this.skinCanvas.getContext('2d')!;
    const size = this.skinCanvas.width;
    const S = human.raw('skin.src');
    const uv = human.raw('skin.uv');
    const base = human.floats(`pos.${this.bodyId.slice(5)}`);
    const eye = this.info.eye;
    // Paint space matches the low-poly head's: eyes at (±21.6, 104), mouth line at 163, of 256.
    const unit = this.info.eyeX / 21.6;
    const px = image.naturalWidth / 256;
    const at = (i: number): [number, number] => {
      const v = S[i]! * 3;
      return [((base[v]! / unit) + 128) * px, ((eye[1] - base[v + 1]!) / unit + 104) * px];
    };
    const to = (i: number): [number, number] => [(uv[i * 2]! / 65535) * size, (1 - uv[i * 2 + 1]! / 65535) * size];
    const headW = this.shared.headWeight;
    for (let t = 0; t < this.keepIndex.length; t += 3) {
      const [a, b, c] = [this.keepIndex[t]!, this.keepIndex[t + 1]!, this.keepIndex[t + 2]!];
      if (headW[S[a]!]! < 0.9 || base[S[a]! * 3 + 2]! < eye[2] - 0.06) continue;
      const [s0, s1, s2, d0, d1, d2] = [at(a), at(b), at(c), to(a), to(b), to(c)];
      if ((s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]) >= -1e-6) continue; // faces away
      drawTriangle(g, image, [s0, s1, s2], [d0, d1, d2]);
    }
    this.skinMap.needsUpdate = true;
  }

  /** Drops skin triangles the outfit covers, so nothing pokes through. */
  private hideCovered(bit: number): void {
    const { human } = this.assets;
    const keep = human.raw('skin.keep');
    const geometry = this.bound.get('skin')!.mesh.geometry;
    const out: number[] = [];
    for (let t = 0; t < keep.length; t++) if (keep[t]! & bit) out.push(this.keepIndex[t * 3]!, this.keepIndex[t * 3 + 1]!, this.keepIndex[t * 3 + 2]!);
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(out), 1));
  }
}

/** How far a vertex may sway: the strand between it and the skin, less where that is short and stiff. */
function strandFlex(off: ArrayLike<number>, i: number, scale: number): number {
  const length = Math.hypot(off[i * 3]!, off[i * 3 + 1]!, off[i * 3 + 2]!) * scale;
  return length * ramp(length, 0.02, 0.14);
}

/** Three bytes per vertex to four: GPUs want aligned attributes. */
function pad4(a: Int8Array): Int8Array {
  const out = new Int8Array((a.length / 3) * 4);
  for (let i = 0, j = 0; i < a.length; i += 3, j += 4) out.set([a[i]!, a[i + 1]!, a[i + 2]!], j);
  return out;
}

function drawTriangle(g: CanvasRenderingContext2D, image: CanvasImageSource, s: [number, number][], d: [number, number][]): void {
  const [s0, s1, s2] = s as [[number, number], [number, number], [number, number]];
  const [d0, d1, d2] = d as [[number, number], [number, number], [number, number]];
  const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
  if (Math.abs(den) < 1e-9) return;
  const m = (i: 0 | 1): [number, number] => [
    ((d1[i] - d0[i]) * (s2[1] - s0[1]) - (d2[i] - d0[i]) * (s1[1] - s0[1])) / den,
    ((d2[i] - d0[i]) * (s1[0] - s0[0]) - (d1[i] - d0[i]) * (s2[0] - s0[0])) / den,
  ];
  const [a, c] = m(0);
  const [b, e] = m(1);
  const cx = (d0[0] + d1[0] + d2[0]) / 3;
  const cy = (d0[1] + d1[1] + d2[1]) / 3;
  g.save();
  g.beginPath();
  for (const p of [d0, d1, d2]) {
    const l = Math.hypot(p[0] - cx, p[1] - cy) || 1;
    g.lineTo(p[0] + ((p[0] - cx) / l) * 0.8, p[1] + ((p[1] - cy) / l) * 0.8);
  }
  g.clip();
  g.setTransform(a, b, c, e, d0[0] - a * s0[0] - c * s0[1], d0[1] - b * s0[0] - e * s0[1]);
  g.drawImage(image, 0, 0);
  g.restore();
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
    }),
  );
}

/** A closed loop lying on the neck: from `back` to `front` (heights from the neck joint), `lift` off the skin, `over` more in front to clear clothes. */
function neckLoop(human: HumanAsset, info: BodyInfo, name: string, back: number, front: number, lift: number, over = 0): THREE.CatmullRomCurve3 {
  const p = human.floats(`pos.${name}`);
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
    return total > 1e-6 ? sum / total : 0.07;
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
function neckParts(human: HumanAsset): Record<string, ThreeBinding> {
  const make = (build: (ctx: BuildContext, loop: (back: number, front: number, lift: number, over?: number) => THREE.CatmullRomCurve3) => THREE.Object3D[]): ThreeBinding => ({
    kind: 'procedural',
    variantsBy: 'body',
    anchor: 'neck',
    build: (ctx) => {
      const name = (ctx.character.parts.body ?? 'body.average').slice(5);
      const info = human.meta.bodies[`body.${name}`] ?? human.meta.bodies['body.average']!;
      const group = new THREE.Group();
      const inner = new THREE.Group();
      inner.position.fromArray(anchorsFor(info).neck!).negate();
      inner.add(...build(ctx, (back, front, lift, over) => neckLoop(human, info, name, back, front, lift, over)));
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
      const chest = ctx.character.parts.body === 'body.female';
      tail.rotation.x = chest ? -0.8 : -0.42;
      if (chest) tail.scale.y = 0.75;
      tail.add(knot);
      const second = tube(curve, 0.021, wool, 14);
      second.position.set(0.002, 0.022, -0.002);
      return [tube(curve, 0.024, wool, 14), second, tail];
    }),
  };
}

/** Builds the realistic pack from loaded assets. */
export function realisticPack(assets: RealisticAssets, options: RealisticOptions = {}): ThreePack {
  const { human } = assets;
  const { meta } = human;
  const edges = meshEdges(human.raw('drape.idx'), meta.count);
  const average = meta.bodies[DEFAULT_BODY]!;
  // How much each base vertex belongs to the head: 0 at the collar, 1 from the jaw up.
  const base = human.floats(`pos.${DEFAULT_BODY.slice(5)}`);
  const si = human.raw('skinIndex');
  const sw = human.raw('skinWeight');
  const headWeight = new Float32Array(meta.count);
  const NECK = HUMANOID_BONES.indexOf('neck');
  const clothing = new Set<number>([...human.raw('drape.idx'), ...human.raw('skirt.idx')]);
  for (let v = 0; v < meta.count; v++) {
    if (clothing.has(v)) continue;
    let near = 0;
    for (let k = 0; k < 4; k++) if (si[v * 4 + k] === NECK || si[v * 4 + k] === NECK + 1) near += sw[v * 4 + k]! / 255;
    const t = Math.min(1, Math.max(0, (base[v * 3 + 1]! - (average.joints.neck![1] - 0.005)) / 0.06));
    headWeight[v] = near > 0.3 ? t * t * (3 - 2 * t) : 0;
  }

  const [shoulder, wrist] = [average.joints.leftUpperArm!, average.joints.leftHand!];
  const [reachX, reachY] = [wrist[0] - shoulder[0], wrist[1] - shoulder[1]];
  const spots = Array.from({ length: meta.count }, (_, v): BodySpot => {
    let arm = 0;
    for (let k = 0; k < 4; k++) if (/Arm|Hand/.test(HUMANOID_BONES[si[v * 4 + k]!]!)) arm += sw[v * 4 + k]! / 255;
    const [x, y, z] = [Math.abs(base[v * 3]!), base[v * 3 + 1]!, base[v * 3 + 2]!];
    return { y, z, along: arm > 0.4 ? Math.max(0, ((x - shoulder[0]) * reachX + (y - shoulder[1]) * reachY) / (reachX ** 2 + reachY ** 2)) : -1 };
  });

  const figures = new WeakMap<THREE.Object3D, HumanFigure>();
  const scanCache = new Map<string, Promise<ScanData | null>>();
  const scanFor = (character: CharacterData): Promise<ScanData | null> => {
    const id = character.likeness?.id;
    if (!id || !options.scans) return Promise.resolve(null);
    const key = `${id}#${options.scans.revision}`;
    let pending = scanCache.get(key);
    if (!pending) {
      pending = options.scans.get(id).then(async (scan) => {
        if (!scan) {
          scanCache.delete(key); // it may be added later
          return null;
        }
        const [skin, hair] = await Promise.all([loadImage(scan.skin.image), scan.hair ? loadImage(scan.hair.image) : null]);
        return { key, scan, index: new Uint16Array(decodeBase64(scan.shape.index)), delta: new Int16Array(decodeBase64(scan.shape.delta)), skin, hair };
      });
      pending.catch(() => scanCache.delete(key));
      scanCache.set(key, pending);
    }
    return pending;
  };

  const rigs = new Map<string, BodyRig>();
  const rig = (character: CharacterData): BodyRig => {
    const [id, info] = bodyInfo(human, character.parts.body);
    let r = rigs.get(id);
    if (!r) {
      const joints = Object.fromEntries(HUMANOID_BONES.map((b) => [b, v3(info.joints[b]!)])) as Record<HumanoidBone, THREE.Vector3>;
      const tips = Object.fromEntries(['head', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot'].map((b) => [b, v3(info.joints[`${b}Tip`]!)]));
      r = { anchors: anchorsFor(info), animations: humanoidClips({ joints, tips }, STANCE) };
      rigs.set(id, r);
    }
    return r;
  };

  const parts: Record<string, ThreeBinding> = {};
  for (const id of Object.keys(meta.bodies)) {
    parts[id] = {
      kind: 'procedural',
      build: (ctx) => {
        const figure = new HumanFigure(assets, { edges, headWeight, spots }, ctx.character);
        figure.group.name = 'human';
        figures.set(figure.group, figure);
        return new THREE.Group().add(figure.group); // the renderer renames what it gets
      },
    };
  }
  // Drawn by the body itself: sliders, skin texture, garments and hair.
  for (const id of [
    ...WORN_PARTS, ...Object.keys(meta.hair), ...Object.keys(HAIR_STAND_IN), 'beard.stubble',
    'eyes.round', 'eyes.sharp', 'eyes.sleepy', 'eyes.wide', 'eyes.narrow',
    'brows.soft', 'brows.straight', 'brows.stern', 'brows.worried',
    'mouth.smile', 'mouth.neutral', 'mouth.open', 'mouth.smirk',
  ]) parts[id] = { kind: 'texture' };
  const f = fits(average);
  Object.assign(parts, headAccessories(f.head), neckParts(human));

  const anchors: Record<string, AnchorDef> = Object.fromEntries(
    Object.entries(anchorsFor(average)).map(([k, position]) => [k, { position, bone: k === 'neck' ? 'neck' : 'head' }]),
  );

  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: {
      position: [0, 1.12, 4.5],
      target: [0, 0.84, 0],
      fov: 26,
      minDistance: 0.45,
      head: { position: [0.16, 1.62, 1.12], target: [0, 1.585, 0.03] },
    },
    standardMaterials: true,
    anchors,
    idleAnimation: 'idle',
    rig,
    springColliders: [
      { position: [0, average.eye[1] + 0.02, 0.04], radius: 0.08, bone: 'head' },
      { position: [0, average.joints.neck![1] - 0.1, -0.02], radius: 0.12, bone: 'chest' },
    ],
    setup(scene, renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.38;
      pmrem.dispose();
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 0.92;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const key = new THREE.DirectionalLight(0xfff7ee, 2.4);
      key.position.set(1.3, 3.1, 2.6);
      key.target.position.set(0, 1, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, { left: -1.05, right: 1.05, top: 1.15, bottom: -1.15, near: 1, far: 6 });
      key.shadow.normalBias = 0.012;
      key.shadow.bias = -0.0006;
      key.shadow.radius = 4;
      const rim = new THREE.DirectionalLight(0xcfe0ff, 0.9);
      rim.position.set(-2, 2.4, -2.2);
      const fill = new THREE.DirectionalLight(0xdde6ff, 0.45);
      fill.position.set(-2.2, 1.4, 2.2);
      scene.add(key, key.target, rim, fill);
    },
    async update(root, character, state) {
      const group = root.getObjectByName('human');
      const figure = group && figures.get(group);
      if (!figure) return;
      await figure.update(character, state, await scanFor(character));
    },
    simulate(root, dt, frame, wind) {
      const group = root.getObjectByName('human');
      return (group && figures.get(group)?.simulate(dt, frame, wind)) ?? false;
    },
    viewOptions: ['clothPhysics', 'clothLooseness', 'fabricDetail', 'skinDetail', 'shadows'],
    setOptions(root, options) {
      const group = root.getObjectByName('human');
      if (group) figures.get(group)?.setOptions(options);
    },
    parts,
  };
}

/** Loads the asset folder and builds the pack. */
export async function loadRealisticPack(baseUrl: string, options: RealisticOptions = {}): Promise<ThreePack> {
  return realisticPack(await loadRealisticAssets(baseUrl), options);
}
