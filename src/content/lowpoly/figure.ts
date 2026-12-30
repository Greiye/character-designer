/** One low-poly character: a skeleton and a single mesh with everything it wears, rebuilt when that changes. */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { TextureStyle } from '../../core/options';
import { Pinch, bindPoint, mainBone, type Grip } from '../../renderers/three/grab';
import type { BuildContext, ThreeBinding } from '../../renderers/three/types';
import { FACE_ROOM, features, lowPolyLayout } from './features';
import { HUMANOID_FACE_SPACE } from '../humanoid';
import { HUMANOID_ARMOR, buildArmor } from '../humanoid/armor';
import { FEMALE_SOFT_BONES, reshapeFemaleCm } from '../humanoid/female';
import { Warp } from '../humanoid/physique';
import { HUMANOID_BONES, buildHumanoidSkeleton, humanoidJoints, humanoidWeights, type SoftBone } from '../humanoid/rig';
import { SoftBodies } from '../../renderers/three/softbody';
import { HATS } from '../placeholder/accessories';
import { BUILDS, buildOf, isFemale, physiqueOf } from '../placeholder/bodies';
import { ANCHORS, DESIGN_HEAD, type Fit } from '../placeholder/design';
import { HELMETS } from '../placeholder/helmet';
import { resolveFace } from '../placeholder/face';
import type { FaceFit } from '../skin/face';
import { SkinLayer, jointsOf } from '../skin/layer';
import { COVERING_HATS, raceOf, withRaceShape } from '../placeholder/races';
import { placeholderRegistry } from '../placeholder/registry';
import { atlasMaterial, colorAtlas, type TileName } from './atlas';
import { Body, HEAD_CENTER, head, wrap, type Reshape } from './body';
import { dress, layers, neckwear } from './clothes';
import { apron } from './craft';
import { gear } from './gear';
import { beard, hairdo } from './hair';
import { raceGear } from './race';
import { lerp, Sculpt, type Vec3 } from './sculpt';

const SHAPES: Record<string, { width: number; depth: number }> = {
  'body.slim': { width: 0.88, depth: 0.9 },
  'body.average': { width: 1, depth: 1 },
  'body.broad': { width: 1.16, depth: 1.12 },
};
/** The head sits this much lower than the shared rig's joint, meters. */
const NECK_DROP = 0.013;
export const BODIES: readonly string[] = Object.keys(BUILDS);
const SHOULDER_CM = 18;

/** Reshapes a point of the average body (centimeters) for a modeled body: torso and legs widen or slim, arms move with the shoulders, the head stays. */
export function modeledCm(body: string): Reshape {
  if (body === 'body.female') return reshapeFemaleCm;
  const shape = SHAPES[body] ?? SHAPES['body.average']!;
  return (x, y, z) => {
    // Ease out over the neck, so collars don't tear.
    const k = Math.min(1, Math.max(0, (154 - y) / 6));
    const ax = Math.abs(x);
    const nx = ax <= SHOULDER_CM ? x * lerp(1, shape.width, k) : x + Math.sign(x) * SHOULDER_CM * (shape.width - 1);
    return [nx, y, ax > SHOULDER_CM && y > 97 ? z : z * lerp(1, shape.depth, k)];
  };
}

/** A character's body: where points of the average body go, its soft weight, and the floor under its feet, in centimeters. */
export interface Shaping {
  reshape: Reshape;
  /** The build's modeled body, before `warp`. */
  modeled: Reshape;
  warp: Warp;
  soft: SoftBone[];
}
export function shapingOf(character: Pick<CharacterData, 'parts' | 'shape'>): Shaping {
  const { base, blend, sex } = buildOf(character.parts.body);
  const own = modeledCm(base);
  const other = blend && modeledCm(blend[0]);
  const modeled: Reshape = other ? (...p) => { const q = other(...p); return own(...p).map((v, i) => lerp(v, q[i]!, blend[1])) as Vec3; } : own;
  const joints = Object.fromEntries(Object.entries(humanoidJoints(modeled)).map(([bone, at]) => [bone, at.multiplyScalar(100).toArray()]));
  const warp = new Warp(joints, physiqueOf(character));
  return {
    modeled,
    warp,
    reshape: warp.plain ? modeled : (x, y, z) => warp.point(modeled(x, y, z), humanoidWeights(x, y, z)),
    soft: sex === 'female' ? warp.softBones(FEMALE_SOFT_BONES, 100) : [],
  };
}

/** `reshape` of a body type without sliders. */
export const reshapeCm = (body: string): Reshape => shapingOf({ parts: { body } }).reshape;

/** Puts design-space accessories onto this head, over the hair. */
export const FIT_HEAD: Fit = {
  from: new THREE.Vector3(...DESIGN_HEAD.center),
  to: new THREE.Vector3(...HEAD_CENTER).multiplyScalar(0.01),
  scale: new THREE.Vector3(0.0885, 0.118, 0.106).divide(new THREE.Vector3(...DESIGN_HEAD.radii)),
};
/** Hats sit over the hair, so they are roomier than the head. */
const FIT_HAT: Fit = { ...FIT_HEAD, scale: FIT_HEAD.scale.clone().multiply(new THREE.Vector3(1.2, 1.13, 1.2)) };

interface Accessory {
  binding: ThreeBinding;
  fit: Fit;
  tile?: TileName;
}
const each = (set: Record<string, ThreeBinding>, fit: Fit, tile?: TileName): Record<string, Accessory> => Object.fromEntries(Object.entries(set).map(([id, binding]) => [id, { binding, fit, tile }]));
const { 'acc.headband': _own, ...COVERS } = HATS;
/** Hats and the helmet: solid objects baked into the mesh. */
export const ACCESSORIES: Record<string, Accessory> = {
  ...each(COVERS, FIT_HAT, 'leather'),
  ...each(HELMETS, FIT_HEAD, 'metal'),
};
ACCESSORIES['hat.beanie']!.tile = 'knit';

/** Accessories tag their materials like any pack's; the sculptor reads the tags. */
const tagging = (character: CharacterData): BuildContext => ({
  character,
  faceMaterial: () => new THREE.MeshBasicMaterial(),
  textureMaterial: () => new THREE.MeshBasicMaterial(),
  material: (channel, options = {}) => {
    const material = new THREE.MeshBasicMaterial({ color: options.color ?? '#ffffff' });
    if (channel) Object.assign(material.userData, { tintChannel: channel, shade: options.shade ?? 1 });
    return material;
  },
});

/** Bakes a hat or helmet into the character's mesh. */
export function accessory(s: Sculpt, id: string, character: CharacterData): void {
  const def = ACCESSORIES[id];
  if (!def || def.binding.kind !== 'procedural') return;
  const { fit, binding } = def;
  // Built around its attach point, in design space.
  const anchor = new THREE.Vector3(...ANCHORS[binding.anchor as keyof typeof ANCHORS]);
  const place = new THREE.Matrix4().compose(anchor.sub(fit.from).multiply(fit.scale).add(fit.to), new THREE.Quaternion(), fit.scale);
  s.bake(binding.build(tagging(character)), 'head', place, id.replace(/\W/g, '_'), def.tile);
}

/** Tints of soft clothes, which can be pulled. Armor, leather and skin stay put. */
const CLOTH = ['outfitPrimary', 'outfitSecondary', 'pants'];
/** Metres of cloth that come along around a pulled spot, and how far it can go. */
const PINCH_RADIUS = 0.15;
const PINCH_REACH = 0.12;

const DEFAULT_TINTS: Record<string, string> = Object.fromEntries(placeholderRegistry.tintChannels.map((c) => [c.id, c.default]));

let bare: Float32Array | null = null;
/** The skin of the average body from the neck down, for armor to be cut from. */
export function skinTriangles(): Float32Array {
  if (bare) return bare;
  const s = new Sculpt();
  const body = new Body((x, y, z) => [x, y, z]);
  const paint = { tint: 'skin' };
  wrap(s, body, 'torso', { from: 86.5, to: 150.5, grow: 0, paint, caps: true, sides: 14 });
  s.both(() => {
    wrap(s, body, 'arm', { from: -6, to: 54, grow: 0, paint, sides: 8 });
    wrap(s, body, 'leg', { from: 7, to: 95, grow: 0, paint, sides: 10 });
  });
  return (bare = Float32Array.from(s.position));
}

/** Sizes for the proportions slider: -1 is lifelike, 0 the look's own, 1 cartoonish. */
export function proportions(value = 0): { head: number; hands: number; feet: number } {
  const at = (low: number, own: number, high: number) => (value < 0 ? lerp(own, low, -value) : lerp(own, high, value));
  return { head: at(1, 1.24, 1.55), hands: at(0.95, 1.14, 1.4), feet: at(0.97, 1.1, 1.32) };
}

/** Where the look's eyes and mouth are, for makeup. The mouth's shapes lie over painted lips. */
function faceFit(character: CharacterData): FaceFit {
  const { cmPerUnit: cm } = HUMANOID_FACE_SPACE;
  const { layout, eyeStyle, mouthWidth } = resolveFace(character, { layout: lowPolyLayout(isFemale(character.parts)) });
  return {
    cm: [cm, cm],
    eye: { x: layout.eyeX, y: layout.eyeY, w: (eyeStyle.rx * 0.115) / cm, h: (eyeStyle.ry * 0.086) / cm },
    mouth: { y: layout.mouthY, w: (1.75 * mouthWidth) / cm },
    lips: false, // geometry, colored by `features`
  };
}

interface FaceNow {
  expression?: string | null;
  mouth?: string | null;
  blink?: number;
}

export class Figure {
  readonly mesh: THREE.SkinnedMesh;
  private readonly material = atlasMaterial();
  private readonly skin: SkinLayer;
  private readonly paint: THREE.SkinnedMesh;
  private readonly bones: THREE.Bone[];
  private readonly softBodies: SoftBodies | null;
  private jointBones: THREE.Bone[] = [];
  private solid = new Sculpt();
  private face = new Sculpt();
  private body: Body;
  /** The latest pull on the clothes. */
  private pinch: Grip | null = null;
  private shapeKey = '';
  private faceKey = '';
  private tintKey = '';
  /** Colors this character holds in the atlas. */
  private held: string[] = [];

  private readonly reshape: Reshape;
  private readonly neckLength: number;
  private readonly soft: SoftBone[];

  /** `shape`: the character's sliders. Other proportions need a new figure. */
  constructor(
    readonly id: string,
    faceMaterial: THREE.Material,
    shape?: CharacterData['shape'],
  ) {
    const { reshape, soft, warp } = shapingOf({ parts: { body: id }, shape });
    this.reshape = reshape;
    this.soft = soft;
    const { root, skeleton } = buildHumanoidSkeleton(reshape, soft);
    this.bones = skeleton.bones;
    root.updateWorldMatrix(true, true);
    this.neckLength = this.bones.find((b) => b.name === 'head')!.position.y;
    skeleton.calculateInverses();
    this.softBodies = this.soft.length ? new SoftBodies(this.soft.map((b) => b.body), skeleton) : null;
    this.body = new Body(reshape, soft);
    const { cmPerUnit, centerY } = HUMANOID_FACE_SPACE;
    this.skin = new SkinLayer(jointsOf(humanoidJoints(reshape)), {
      face: { unit: [cmPerUnit / 100, cmPerUnit / 100], at: [centerY / 100, 128] },
      drawFace: { fit: faceFit, from: 0.015 },
    });
    this.skin.patch(this.material);
    this.mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.material);
    this.mesh.userData.skin = this.skin;
    this.mesh.frustumCulled = false; // bones move it past its bind-pose bounds
    this.mesh.add(root);
    this.mesh.position.y = -warp.floor / 100; // stands on the floor
    this.mesh.userData.figure = this;
    this.mesh.userData.redrawnFace = true; // new triangles for every expression
    this.mesh.userData.plainUv = (geometry: THREE.BufferGeometry) => (this.skin.active ? null : this.material.plainUv(geometry));
    // What people paint on the face lies over it, and is only drawn when there is some.
    this.paint = new THREE.SkinnedMesh(new THREE.BufferGeometry(), faceMaterial);
    this.paint.name = 'face';
    this.paint.frustumCulled = false;
    this.paint.visible = false;
    this.mesh.add(this.paint);
    this.material.addEventListener('dispose', () => {
      this.hold([]);
      this.skin.dispose();
    });
  }

  /** The character under a renderer's root. */
  static of(root: THREE.Object3D): Figure | undefined {
    let found: Figure | undefined;
    root.traverse((o) => (found ??= o.userData.figure as Figure | undefined));
    return found;
  }

  setStyle(style: TextureStyle): void {
    this.material.setStyle(style);
  }

  /** Redraws what changed. True when the spring bones are new. */
  update(character: CharacterData, state: FaceNow = {}): boolean {
    character = withRaceShape(character);
    const { eyes, brows, mouth, ...worn } = character.parts;
    const shape = character.shape ?? {};
    const key = JSON.stringify([worn, character.piecesOff, shape.faceWidth, shape.jaw, shape.proportions]);
    const rebuilt = key !== this.shapeKey;
    if (rebuilt) {
      this.shapeKey = key;
      this.sculpt(character);
    }
    const expression = state.expression ?? character.face?.expression ?? null;
    const faceKey = JSON.stringify([key, eyes, brows, mouth, shape, expression, state.mouth, state.blink, character.tints.skin, character.tints.eyes, character.tints.hair, character.skin?.makeup?.lipstick]);
    if (faceKey !== this.faceKey) {
      this.faceKey = faceKey;
      this.face = new Sculpt();
      features(this.face, this.body, character, { ...state, expression });
      this.write(this.face, this.solid.corners);
      this.mesh.geometry.setDrawRange(0, this.solid.corners + this.face.corners);
      this.tintKey = '';
    }
    const tintKey = JSON.stringify(character.tints);
    if (rebuilt || tintKey !== this.tintKey) {
      this.tintKey = tintKey;
      this.color(character.tints);
    }
    this.paint.visible = !!character.face?.paint;
    this.skin.update(character);
    const size = proportions(shape.proportions).head;
    const [wide, high] = raceOf(character).head;
    const skull = this.bones.find((b) => b.name === 'head')!;
    skull.scale.set(size * wide, size * high, size * wide);
    skull.position.y = this.neckLength - NECK_DROP;
    this.holdUnderArmor(HUMANOID_ARMOR.includes(character.parts.chest ?? '') || character.parts.top === 'top.plates');
    return rebuilt;
  }

  private sculpt(character: CharacterData): void {
    const { parts, shape = {} } = character;
    const size = proportions(shape.proportions);
    const body = (this.body = new Body(this.reshape, this.soft, size, { width: 0.09 * (shape.faceWidth ?? 0), jaw: 0.17 * (shape.jaw ?? 0) }, isFemale(parts)));
    const s = (this.solid = new Sculpt());
    head(s, body, raceOf(character).ears);
    dress(s, body, parts);
    const under = layers(parts);
    for (const slot of ['chest', 'shoulders', 'arms', 'belt', 'legs', 'back']) {
      const id = parts[slot];
      if (id && HUMANOID_ARMOR.includes(id)) buildArmor(id, { positions: skinTriangles(), reshape: this.reshape, lift: under }, s, character);
    }
    const plated = HUMANOID_ARMOR.includes(parts.chest ?? '');
    if (parts.chest === 'chest.apron') apron(s, body, parts, under.torso);
    if (parts.neck) neckwear(s, body, parts.neck, under.torso + (!plated ? 0 : character.piecesOff?.includes('chest.front') ? 1 : 2.6));
    if (parts.hair) hairdo(s, body, parts.hair, COVERING_HATS.includes(parts.hat ?? ''));
    if (parts.beard) beard(s, body, parts.beard);
    raceGear(s, body, character);
    for (const slot of ['hat', 'glasses', 'earrings']) {
      const id = parts[slot];
      if (!id) continue;
      gear(s, body, id);
      accessory(s, id, character);
    }

    s.occlude();

    this.rig();
    // The solid parts, then room for any expression's face.
    const from = s.geometry(this.mesh.skeleton.bones.map((b) => b.name));
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(from.attributes) as [string, THREE.BufferAttribute][]) {
      const array = new (attribute.array.constructor as Float32ArrayConstructor)((s.corners + FACE_ROOM) * attribute.itemSize);
      array.set(attribute.array);
      geometry.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize));
    }
    this.skin.prepare(geometry, this.mesh.skeleton.bones.map((b) => b.name), { skin: (i) => i < s.corners && s.swatches[s.swatch[i]!]!.tint === 'skin' });
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
    this.canvas();
  }

  /** Hangs new spring joints on the bones and binds the mesh to all of them. */
  private rig(): void {
    for (const bone of this.jointBones) bone.removeFromParent();
    const joints = this.solid.joints;
    /** Joints in the bind pose, meters. Bind rotations are all identity. */
    const at = new Map<string, THREE.Vector3>();
    for (const bone of this.bones) at.set(bone.name, (bone.userData.bind ??= this.bindOf(bone)) as THREE.Vector3);
    const byName = new Map(this.bones.map((b) => [b.name, b]));
    this.jointBones = joints.map(({ name, parent, at: point, spring }) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.userData.spring = spring;
      const position = new THREE.Vector3(...point).multiplyScalar(0.01);
      bone.position.subVectors(position, at.get(parent)!);
      byName.get(parent)!.add(bone);
      byName.set(name, bone);
      at.set(name, position);
      return bone;
    });
    const all = [...this.bones, ...this.jointBones];
    const inverses = all.map((b) => new THREE.Matrix4().makeTranslation(at.get(b.name)!.clone().negate()));
    (this.mesh.skeleton as THREE.Skeleton | undefined)?.dispose();
    const skeleton = new THREE.Skeleton(all, inverses);
    this.mesh.bind(skeleton, new THREE.Matrix4());
    this.paint.bind(skeleton, new THREE.Matrix4());
  }

  /** Where a bone's joint is before any pose: only right the first time, before clips play. */
  private bindOf(bone: THREE.Bone): THREE.Vector3 {
    const at = new THREE.Vector3();
    for (let b: THREE.Object3D | null = bone; b && b !== this.mesh; b = b.parent) at.add(b.position);
    return at;
  }

  /** A pinch of the clothes that were hit: bends the corners around it, and puts them back. */
  grab(hit: THREE.Intersection): Grip | null {
    const { solid, mesh } = this;
    const soft = (corner: number) => corner < solid.corners && CLOTH.includes(solid.swatches[solid.swatch[corner]!]!.tint ?? '');
    if (hit.object !== mesh || !hit.face || !soft(hit.face.a)) return null;
    const { bone, inverse } = mainBone(mesh, hit.face);
    if (bone.name === 'head') return null; // hats
    const at = bindPoint(mesh, hit);
    const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    // Every triangle has its own corners; ones in the same place share a direction, or the cloth would tear.
    const out = new Map<string, THREE.Vector3>();
    const near: { corner: number; rest: THREE.Vector3; share: number; out: THREE.Vector3 }[] = [];
    for (let corner = 0; corner < solid.corners; corner++) {
      if (!soft(corner)) continue;
      const rest = new THREE.Vector3().fromArray(solid.position, corner * 3).multiplyScalar(0.01); // an earlier pull may still show in the mesh
      const far = rest.distanceToSquared(at) / PINCH_RADIUS ** 2;
      if (far >= 1) continue;
      const key = rest.toArray().map((v) => Math.round(v * 1e4)).join();
      const direction = out.get(key) ?? new THREE.Vector3();
      out.set(key, direction.add(new THREE.Vector3().fromBufferAttribute(normal, corner)));
      near.push({ corner, rest, share: (1 - far) ** 2, out: direction });
    }
    for (const direction of out.values()) direction.normalize();
    const to = new THREE.Vector3();
    let started = false;
    const grip: Grip = new Pinch({ bone, inverse, at, reach: PINCH_REACH }, (offset) => {
      if (!started) {
        started = true;
        this.pinch?.end(); // only one at a time
        this.pinch = grip;
      }
      for (const { corner, rest, share, out: direction } of near) {
        to.copy(offset).multiplyScalar(share);
        to.addScaledVector(direction, -Math.min(0, to.dot(direction))); // not into the body
        position.setXYZ(corner, rest.x + to.x, rest.y + to.y, rest.z + to.z);
      }
      position.needsUpdate = true;
    });
    return grip;
  }

  /** Copies a sculpted piece into the mesh's buffers. */
  private write(piece: Sculpt, first: number): void {
    if (piece.corners > FACE_ROOM) throw new Error('The face has too many triangles');
    const from = piece.geometry(this.mesh.skeleton.bones.map((b) => b.name));
    for (const [name, attribute] of Object.entries(from.attributes) as [string, THREE.BufferAttribute][]) {
      const to = this.mesh.geometry.getAttribute(name) as THREE.BufferAttribute;
      to.array.set(attribute.array, first * attribute.itemSize);
      to.needsUpdate = true;
    }
  }

  /** Points every corner at its color in the atlas. */
  private color(tints: CharacterData['tints']): void {
    const hexes = [this.solid, this.face].map((s) => s.swatches.map(({ tint, color }) => color ?? tints[tint!] ?? DEFAULT_TINTS[tint!] ?? '#888888'));
    const cells = this.hold(hexes.flat());
    let first = 0;
    let offset = 0;
    for (const s of [this.solid, this.face]) {
      s.paintSwatches(this.mesh.geometry, cells.slice(offset, offset + s.swatches.length), first);
      first += s.corners;
      offset += s.swatches.length;
    }
  }

  /** Takes swatches for these colors, then lets go of the ones held before. */
  private hold(hexes: string[]): number[] {
    const cells = hexes.map((hex) => colorAtlas().acquire(hex));
    for (const hex of this.held) colorAtlas().release(hex);
    this.held = hexes;
    return cells;
  }

  /** The sheet over the face that carries face paint, seen straight from the front like the paint editor. */
  private canvas(): void {
    const { cmPerUnit, centerY } = HUMANOID_FACE_SPACE;
    const [columns, rows] = [12, 16];
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= columns; c++) {
        const [x, y] = [lerp(-6.2, 6.2, c / columns), lerp(157.4, 176, r / rows)];
        const p: Vec3 = this.body.onHead([x, y, this.body.faceZ(x, y) + 0.32]).p;
        position.push(p[0] / 100, p[1] / 100, p[2] / 100);
        uv.push(x / cmPerUnit / 256 + 0.5, (y - centerY) / cmPerUnit / 256 + 0.5);
        const i = r * (columns + 1) + c;
        if (r < rows && c < columns) index.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
      }
    }
    const n = position.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : HUMANOID_BONES.indexOf('head'))), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
    g.setIndex(index);
    g.computeVertexNormals();
    this.paint.geometry.dispose();
    this.paint.geometry = g;
  }

  /** Moves the soft bones. Inertia is measured in `frame`'s space, or in the world. */
  simulate(dt: number, frame?: THREE.Object3D): boolean {
    if (!this.softBodies) return false;
    this.mesh.updateWorldMatrix(true, true);
    const moving = this.softBodies.update(dt, frame);
    if (!moving) return false;
    const { bodies } = this.softBodies;
    for (const body of bodies) {
      const bone = this.bones.find((b) => b.name === body.def.name)!;
      // The movement is in the bind pose; the bone's own matrix is around its joint.
      const at = new THREE.Vector3(...body.def.center);
      const { x, y, z } = at;
      body.affine(bone.matrix).multiply(new THREE.Matrix4().makeTranslation(x, y, z));
      bone.matrix.premultiply(new THREE.Matrix4().makeTranslation(bone.position.x - x, bone.position.y - y, bone.position.z - z));
      bone.matrixWorldNeedsUpdate = true;
    }
    return true;
  }

  /** 0 holds the soft parts still, 1 is as designed. */
  setSoftness(value: number): void {
    if (this.softBodies) this.softBodies.softness = value;
  }

  /** A chest plate holds what is under it. */
  private holdUnderArmor(plated: boolean): void {
    for (const body of this.softBodies?.bodies ?? []) if (body.def.bone === 'chest') body.give = plated ? 0 : 1;
  }
}
