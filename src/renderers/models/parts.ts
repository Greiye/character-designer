/**
 * Sliders for the parts of any loaded model. Bones get a length, a thickness
 * and a size; shapes that are no skin of a skeleton get a size and a place.
 *
 * Nothing is scaled while it plays: every change is worked into the resting
 * shape, the places of the joints and the clips' moves, so animations stay
 * free of shear and other programs read the exported file the same way.
 */
import * as THREE from 'three';

/** 1 is how the file has it. */
export interface BoneSliders {
  length: number;
  thickness: number;
  size: number;
}
/** `size` 1 and the rest 0 is how the file has it; the rest is in heights of the model. */
export interface PieceSliders {
  size: number;
  side: number;
  up: number;
  forward: number;
}
export interface ModelSliders {
  /** By part, with `.l` and `.r` for parts that come in pairs: `head`, `arms.l`. */
  bones: Record<string, Partial<BoneSliders>>;
  pieces: Record<string, Partial<PieceSliders>>;
}

export interface BonePart {
  id: string;
  label: string;
  /** Has a left and a right one. */
  pair: boolean;
}
export interface Piece {
  id: string;
  label: string;
}

const PARTS: Record<string, string> = {
  head: 'Head', neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', waist: 'Waist', hips: 'Hips', arms: 'Arms', hands: 'Hands', legs: 'Legs', feet: 'Feet',
};
/** The first that fits a bone's name wins. Fingers, hair and the like follow what they hang on. */
const NAMES: readonly [string, RegExp][] = [
  ['feet', /foot|toe|ankle|ball(?![a-z])/],
  ['legs', /leg|thigh|calf|shin|knee/],
  ['hands', /hand|wrist|palm/],
  ['shoulders', /clavicle|collar|shoulder/],
  ['arms', /arm(?!ature|or)|elbow/],
  ['head', /head(?!phone|band|gear)|skull/],
  ['neck', /neck(?!lace|tie)/],
  ['chest', /chest|ribs|thorax/],
  ['waist', /spine|waist|belly|abdomen|stomach|torso/],
  ['hips', /hips?(?![a-z])|pelvis/],
];

/** Which part of a body a bone belongs to, by its name. */
export function partOfBone(name: string): { part: string; side: 'l' | 'r' | '' } | null {
  const part = NAMES.find(([, like]) => like.test(name.toLowerCase()))?.[0];
  if (!part) return null;
  const side = /left|(^|[^a-z])l([^a-z]|$)/i.test(name) ? 'l' : /right|(^|[^a-z])r([^a-z]|$)/i.test(name) ? 'r' : '';
  return { part, side };
}

interface Rest {
  position: THREE.Vector3;
  /** Its own turn and scale, where nothing is hidden by a scale of zero. */
  linear: THREE.Matrix3;
  world: THREE.Matrix4;
  /** The same without hiding scales. */
  open: THREE.Matrix4;
}
interface Skin {
  mesh: THREE.SkinnedMesh;
  inverses: THREE.Matrix4[];
  binds: THREE.Matrix4[];
  /** Its bones with parents before children, and each one's nearest parent among them. */
  order: number[];
  parents: number[];
}
interface Track {
  track: THREE.KeyframeTrack;
  node: THREE.Object3D;
  values: Float32Array;
}
/** What happened to a node: `position' = linear · position + offset`, for its clips too. */
export interface Moved {
  linear: THREE.Matrix3;
  offset: THREE.Vector3;
}

/** As the file writes it: three.js drops the dots of `hand.l`. */
const nameOf = (o: THREE.Object3D): string => (typeof o.userData.name === 'string' ? o.userData.name : o.name);
const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
const isSkinned = (o: THREE.Object3D): o is THREE.SkinnedMesh => (o as THREE.SkinnedMesh).isSkinnedMesh === true;
const isIdentity = (m: THREE.Matrix3) => m.elements.every((v, i) => Math.abs(v - (i % 4 ? 0 : 1)) < 1e-9);
const affine = (m: THREE.Matrix3, at = new THREE.Vector3()) => new THREE.Matrix4().setFromMatrix3(m).setPosition(at);
/** A zero scale hides a piece until a clip shows it: it still has a shape to change. */
const shown = (scale: THREE.Vector3) => new THREE.Vector3(scale.x || 1, scale.y || 1, scale.z || 1);
const copyOf = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array => {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  return out;
};

export class ModelParts {
  readonly bones: readonly BonePart[];
  readonly pieces: readonly Piece[];
  /** Nodes whose place changed. */
  readonly moved = new Map<THREE.Object3D, Moved>();
  /** Meshes whose shape changed. */
  readonly reshaped = new Set<THREE.Mesh>();

  private readonly rest = new Map<THREE.Object3D, Rest>();
  private readonly shapes = new Map<THREE.Mesh, { position: Float32Array; morphs: Float32Array[] }>();
  private readonly skins: Skin[] = [];
  private readonly tracks: Track[] = [];
  /** The part key and long axis of every bone that has sliders. */
  private readonly boneOf = new Map<THREE.Object3D, { key: string; axis: THREE.Vector3 }>();
  private readonly joints = new Set<THREE.Object3D>();
  private readonly order: THREE.Object3D[] = [];
  private readonly height: number;
  private readonly ground: number;

  /** `root` stands as its file has it: no clip has moved it yet. */
  constructor(private readonly root: THREE.Object3D, clips: readonly THREE.AnimationClip[] = []) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      this.order.push(o);
      const parent = this.rest.get(o.parent!);
      const linear = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(), o.quaternion, shown(o.scale)));
      const open = affine(linear, o.position);
      if (o.parent) open.premultiply(parent?.open ?? o.parent.matrixWorld);
      this.rest.set(o, { position: o.position.clone(), linear, world: o.matrixWorld.clone(), open });
      if (isMesh(o)) {
        o.geometry = o.geometry.clone(); // nodes can share one
        this.shapes.set(o, { position: copyOf(o.geometry.getAttribute('position')), morphs: (o.geometry.morphAttributes.position ?? []).map(copyOf) });
      }
    });
    for (const mesh of this.shapes.keys()) {
      if (!isSkinned(mesh)) continue;
      const { bones, boneInverses } = mesh.skeleton;
      bones.forEach((b) => this.joints.add(b));
      const index = new Map(bones.map((b, i) => [b as THREE.Object3D, i]));
      const parents = bones.map((bone) => {
        for (let p = bone.parent; p; p = p.parent) if (index.has(p)) return index.get(p)!;
        return -1;
      });
      this.skins.push({
        mesh,
        inverses: boneInverses.map((m) => m.clone()),
        binds: boneInverses.map((m) => m.clone().invert()),
        order: this.order.flatMap((o) => index.get(o) ?? []),
        parents,
      });
    }
    this.bones = this.nameBones();
    this.pieces = [...this.shapes.keys()].filter((m) => !isSkinned(m)).map((m, i) => ({ id: this.pieceId(m), label: nameOf(m) || `Piece ${i + 1}` }));
    for (const clip of clips) {
      for (const track of clip.tracks) {
        const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
        const node = propertyName === 'position' ? THREE.PropertyBinding.findNode(root, nodeName) as THREE.Object3D | null : null;
        if (node && this.rest.has(node)) this.tracks.push({ track, node, values: Float32Array.from(track.values) });
      }
    }
    const box = new THREE.Box3();
    this.eachCorner((o) => this.rest.get(o)!.world, null, (p) => box.expandByPoint(p));
    for (const mesh of this.shapes.keys()) {
      if (isSkinned(mesh)) continue;
      const { position } = this.shapes.get(mesh)!;
      const at = new THREE.Vector3();
      for (let i = 0; i < position.length; i += 3) box.expandByPoint(at.fromArray(position, i).applyMatrix4(this.rest.get(mesh)!.open));
    }
    this.height = box.isEmpty() ? 1 : Math.max(box.max.y - box.min.y, 1e-6);
    this.ground = this.lowest((o) => this.rest.get(o)!.world, null);
  }

  /** Names stay the same however often a file is opened. */
  private pieceId(mesh: THREE.Mesh): string {
    return String([...this.shapes.keys()].indexOf(mesh));
  }

  /** Reshapes the model. The root must stand still: stop its clips first. */
  apply({ bones, pieces }: ModelSliders): void {
    const value = (key: string): BoneSliders => ({ length: 1, thickness: 1, size: 1, ...bones[key] });
    const own = new Map<THREE.Object3D, THREE.Matrix3>();
    const world = new Map<THREE.Object3D, THREE.Matrix4>();
    const none = new THREE.Matrix3();
    this.moved.clear();
    this.reshaped.clear();

    for (const o of this.order) {
      const { linear, position } = this.rest.get(o)!;
      const from = own.get(o.parent!) ?? none;
      const bone = this.boneOf.get(o);
      let matrix: THREE.Matrix3;
      if (bone) {
        const { length, thickness, size } = value(bone.key);
        // A wider chest carries the arms further out.
        const chest = bone.key.startsWith('shoulders') ? value('chest') : null;
        matrix = stretch(bone.axis, size * length * (chest ? chest.thickness * chest.size : 1), size * thickness);
      } else {
        // The same change, seen from this node.
        matrix = isIdentity(from) ? none : linear.clone().invert().multiply(from).multiply(linear);
      }
      own.set(o, matrix);
      o.position.copy(position).applyMatrix3(from);
      if (!isIdentity(from)) this.moved.set(o, { linear: from, offset: new THREE.Vector3() });
      const { quaternion, scale } = o;
      const place = new THREE.Matrix4().compose(o.position, quaternion, scale);
      world.set(o, o.parent ? place.premultiply(world.get(o.parent) ?? o.parent.matrixWorld) : place);
    }

    for (const skin of this.skins) this.applySkin(skin, own);
    for (const [mesh, shape] of this.shapes) {
      if (isSkinned(mesh)) continue;
      const change = affine(own.get(mesh)!).multiply(this.pieceChange(mesh, { size: 1, side: 0, up: 0, forward: 0, ...pieces[this.pieceId(mesh)] }));
      const linear = new THREE.Matrix3().setFromMatrix4(change);
      this.write(mesh, shape, !isIdentity(linear) || change.elements.slice(12, 15).some((v) => Math.abs(v) > 1e-9), () => change);
    }

    // Longer legs lift the body instead of sinking into the floor.
    const lift = this.ground - this.lowest((o) => world.get(o)!, own);
    if (Number.isFinite(lift) && Math.abs(lift) > this.height * 1e-6) {
      for (const o of this.joints) {
        if (this.hasJointAbove(o)) continue;
        const offset = new THREE.Vector3(0, lift, 0);
        if (o.parent) offset.applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.rest.get(o.parent)?.open ?? o.parent.matrixWorld).invert());
        o.position.add(offset);
        const known = this.moved.get(o);
        if (known) known.offset.copy(offset);
        else this.moved.set(o, { linear: none, offset });
      }
    }
    for (const { track, node, values } of this.tracks) movePlaces(values, track.times.length, this.moved.get(node), track.values as Float32Array);
    this.root.updateMatrixWorld(true);
  }

  /** Where a node rests now, whatever a clip does with it. */
  placeOf(o: THREE.Object3D): THREE.Vector3 {
    const at = this.rest.get(o)!.position.clone();
    const moved = this.moved.get(o);
    return moved ? at.applyMatrix3(moved.linear).add(moved.offset) : at;
  }

  private hasJointAbove(o: THREE.Object3D): boolean {
    for (let p = o.parent; p; p = p.parent) if (this.joints.has(p)) return true;
    return false;
  }

  private applySkin({ mesh, inverses, binds, order, parents }: Skin, own: Map<THREE.Object3D, THREE.Matrix3>): void {
    const { bones, boneInverses } = mesh.skeleton;
    const placed: THREE.Matrix4[] = [];
    for (const i of order) {
      const p = parents[i]!;
      if (p < 0) placed[i] = binds[i]!.clone();
      else {
        const local = inverses[p]!.clone().multiply(binds[i]!);
        local.setPosition(new THREE.Vector3().setFromMatrixPosition(local).applyMatrix3(own.get(bones[p]!)!));
        placed[i] = placed[p]!.clone().multiply(local);
      }
    }
    const changed = bones.some((b) => !isIdentity(own.get(b)!));
    const change = bones.map((b, i) => placed[i]!.clone().multiply(affine(own.get(b)!)).multiply(inverses[i]!));
    boneInverses.forEach((m, i) => (changed ? m.copy(placed[i]!).invert() : m.copy(inverses[i]!)));
    const { skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const blend = new THREE.Matrix4();
    this.write(mesh, this.shapes.get(mesh)!, changed, (v) => {
      const e = blend.elements.fill(0);
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = skinWeight!.getComponent(v, k);
        if (!w) continue;
        sum += w;
        const m = change[skinIndex!.getComponent(v, k)]!.elements;
        for (let i = 0; i < 16; i++) e[i]! += m[i]! * w;
      }
      return sum ? blend.multiplyScalar(1 / sum) : blend.identity();
    });
  }

  /** Normals stay as they are: the sliders are too gentle for the light to show it. */
  private write(mesh: THREE.Mesh, shape: { position: Float32Array; morphs: Float32Array[] }, changed: boolean, by: (vertex: number) => THREE.Matrix4): void {
    if (changed) this.reshaped.add(mesh);
    const position = shape.position.slice();
    const morphs = shape.morphs.map((m) => m.slice());
    const at = new THREE.Vector3();
    if (changed) {
      for (let v = 0; v < position.length / 3; v++) {
        const m = by(v);
        at.fromArray(position, v * 3).applyMatrix4(m).toArray(position, v * 3);
        const e = m.elements;
        for (const d of morphs) {
          const [x, y, z] = [d[v * 3]!, d[v * 3 + 1]!, d[v * 3 + 2]!];
          for (let r = 0; r < 3; r++) d[v * 3 + r] = e[r]! * x + e[r + 4]! * y + e[r + 8]! * z;
        }
      }
    }
    if (morphs.length) {
      mesh.geometry.dispose(); // expressions are only sent to the graphics card once
      mesh.geometry.morphAttributes.position = morphs.map((m) => new THREE.BufferAttribute(m, 3));
    }
    mesh.geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    mesh.geometry.boundingBox = mesh.geometry.boundingSphere = null;
    if (isSkinned(mesh)) Object.assign(mesh, { boundingBox: null, boundingSphere: null }); // both are worked out again when asked for
  }

  private pieceChange(mesh: THREE.Mesh, { size, side, up, forward }: PieceSliders): THREE.Matrix4 {
    const { position } = this.shapes.get(mesh)!;
    const center = new THREE.Box3().setFromArray(position).getCenter(new THREE.Vector3());
    const toLocal = new THREE.Matrix3().setFromMatrix4(this.rest.get(mesh)!.open).invert();
    const move = new THREE.Vector3(side, up, forward).multiplyScalar(this.height).applyMatrix3(toLocal);
    return new THREE.Matrix4().makeScale(size, size, size).setPosition(center.clone().multiplyScalar(1 - size).add(move));
  }

  /** Every corner of the skins, where the given bones hold it. */
  private eachCorner(world: (bone: THREE.Object3D) => THREE.Matrix4, own: Map<THREE.Object3D, THREE.Matrix3> | null, visit: (p: THREE.Vector3) => void): void {
    const at = new THREE.Vector3();
    const p = new THREE.Vector3();
    const sum = new THREE.Vector3();
    for (const { mesh, inverses } of this.skins) {
      const { position } = this.shapes.get(mesh)!;
      const { skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
      const hold = mesh.skeleton.bones.map((b, i) => {
        const m = world(b).clone();
        if (own) m.multiply(affine(own.get(b)!));
        return m.multiply(inverses[i]!);
      });
      for (let v = 0; v < position.length / 3; v++) {
        at.fromArray(position, v * 3);
        sum.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = skinWeight!.getComponent(v, k);
          if (w) sum.addScaledVector(p.copy(at).applyMatrix4(hold[skinIndex!.getComponent(v, k)]!), w);
        }
        visit(sum);
      }
    }
  }
  private lowest(world: (bone: THREE.Object3D) => THREE.Matrix4, own: Map<THREE.Object3D, THREE.Matrix3> | null): number {
    let y = Infinity;
    this.eachCorner(world, own, (p) => (y = Math.min(y, p.y)));
    return y;
  }

  /** Sorts the bones into parts. A skeleton without known names gets a part for every bone. */
  private nameBones(): BonePart[] {
    const joints = this.order.filter((o) => this.joints.has(o));
    const found = new Map(joints.map((o) => [o, partOfBone(nameOf(o))]));
    // The top of the back is the chest: it is what the shoulders and the neck hang on.
    if (![...found.values()].some((f) => f?.part === 'chest')) {
      for (const [o, f] of found) {
        if (f?.part !== 'shoulders' && f?.part !== 'neck') continue;
        const above = o.parent && found.get(o.parent);
        if (above?.part === 'waist') above.part = 'chest';
      }
    }
    const known = new Set([...found.values()].flatMap((f) => f?.part ?? []));
    const body = known.size >= 4;
    const parts = new Map<string, BonePart>();
    const keys = new Map<THREE.Object3D, { part: string; side: string }>();
    for (const o of joints) {
      const f = body ? found.get(o) ?? null : { part: `bone:${nameOf(o) || joints.indexOf(o)}`, side: '' };
      const own = f ? { part: f.part, side: ['shoulders', 'arms', 'hands', 'legs', 'feet'].includes(f.part) ? f.side : '' } : keys.get(o.parent!);
      if (!own) continue;
      keys.set(o, own);
      const part = parts.get(own.part);
      if (part) part.pair ||= !!own.side;
      else parts.set(own.part, { id: own.part, label: PARTS[own.part] ?? own.part.slice(5), pair: !!own.side });
    }
    for (const [o, { part, side }] of keys) this.boneOf.set(o, { key: side ? `${part}.${side}` : part, axis: this.axisOf(o, part, keys) });
    const listed = Object.keys(PARTS);
    return body ? [...parts.values()].sort((a, b) => listed.indexOf(a.id) - listed.indexOf(b.id)) : [...parts.values()];
  }

  /** Where a bone's length runs, seen from the bone. */
  private axisOf(o: THREE.Object3D, part: string, keys: Map<THREE.Object3D, { part: string }>): THREE.Vector3 {
    const toLocal = new THREE.Matrix3().setFromMatrix4(this.rest.get(o)!.open).invert();
    if (['head', 'neck', 'chest', 'waist', 'hips'].includes(part)) return new THREE.Vector3(0, 1, 0).applyMatrix3(toLocal).normalize();
    const children = o.children.filter((c) => keys.has(c) && this.rest.get(c)!.position.lengthSq() > 1e-12);
    const same = children.filter((c) => keys.get(c)!.part === part);
    const axis = new THREE.Vector3();
    for (const c of same.length ? same : children) axis.add(this.rest.get(c)!.position);
    if (axis.lengthSq() < 1e-12) axis.copy(this.reach(o));
    if (part === 'feet') {
      const flat = axis.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.rest.get(o)!.open)).setY(0);
      if (flat.lengthSq() > 1e-12) axis.copy(flat).applyMatrix3(toLocal);
    }
    return axis.lengthSq() < 1e-12 ? new THREE.Vector3(0, 1, 0) : axis.normalize();
  }

  /** For the last bone of a chain: the middle of the shape it moves. */
  private reach(o: THREE.Object3D): THREE.Vector3 {
    const sum = new THREE.Vector3();
    const at = new THREE.Vector3();
    for (const { mesh, inverses } of this.skins) {
      const bone = mesh.skeleton.bones.indexOf(o as THREE.Bone);
      if (bone < 0) continue;
      const { position } = this.shapes.get(mesh)!;
      const { skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
      for (let v = 0; v < position.length / 3; v++) {
        for (let k = 0; k < 4; k++) if (skinIndex!.getComponent(v, k) === bone) sum.addScaledVector(at.fromArray(position, v * 3).applyMatrix4(inverses[bone]!), skinWeight!.getComponent(v, k));
      }
    }
    return sum;
  }
}

/** Scales by `along` in one direction and by `across` in the others. */
function stretch({ x, y, z }: THREE.Vector3, along: number, across: number): THREE.Matrix3 {
  const d = along - across;
  return new THREE.Matrix3(across + d * x * x, d * x * y, d * x * z, d * x * y, across + d * y * y, d * y * z, d * x * z, d * y * z, across + d * z * z);
}

/** Moves a clip's places. Smooth curves store a slope before and after each place: those only turn and stretch. */
export function movePlaces(from: ArrayLike<number>, keys: number, moved: Moved | undefined, to: Float32Array): void {
  const smooth = from.length === keys * 9;
  const at = new THREE.Vector3();
  for (let i = 0; i < from.length; i += 3) {
    at.fromArray(from, i);
    if (moved) {
      at.applyMatrix3(moved.linear);
      if (!smooth || (i / 3) % 3 === 1) at.add(moved.offset);
    }
    at.toArray(to, i);
  }
}
