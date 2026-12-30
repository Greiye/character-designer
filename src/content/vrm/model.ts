/**
 * Turns a VRM file into a body the maker can move: every mesh is baked onto a
 * new skeleton that stands in a T-pose facing +z, with the maker's bone names
 * and no rotation in any bone at rest. That is what its clips, props, springs
 * and attach points expect, whatever program the avatar came from.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AnimationClip, Object3D } from 'three';
import type { BodyRig } from '../../renderers/three/types';
import { springData, type SpringCollider, type SpringJointData } from '../../renderers/three/springs';
import { animationsFor, clipShouldersFor } from '../humanoid/retarget';
import { HUMANOID_BIND, HUMANOID_BONES, bindDir, type BindPose, type HumanoidBone } from '../humanoid/rig';
import { LEAF_LENGTH, readVrm, type Preset, type VrmInfo } from './file';
import { outlineMaterial, toonMaterial, type GetTexture } from './materials';

export interface BoneDef {
  name: string;
  /** Index of the parent; -1 for one on the character's root. */
  parent: number;
  /** Place of the joint in the T-pose, in meters. */
  at: THREE.Vector3;
  spring?: SpringJointData & { groups: string[] };
}

export interface MeshDef {
  name: string;
  /** Skinned to `VrmModel.bones`, with only the morph targets its expressions use. */
  geometry: THREE.BufferGeometry;
  material(): THREE.Material;
  outline?(): THREE.Material | null;
  /** Place among see-through materials. */
  order: number;
  morphs: { preset: Preset; influence: number; weight: number; part?: 'eyes' | 'mouth' }[];
}

/** An avatar without anything of the renderer's: what gets drawn, and what an exporter would write. */
export interface VrmModel {
  info: VrmInfo;
  bones: BoneDef[];
  meshes: MeshDef[];
  presets: ReadonlySet<Preset>;
  bind: BindPose;
  rig: BodyRig;
  dispose(): void;
}

const nodeIndex = (parser: GltfParser, object: Object3D): number | undefined => parser.associations.get(object)?.nodes;
type GltfParser = Awaited<ReturnType<GLTFLoader['parseAsync']>>['parser'];

export async function loadVrm(data: ArrayBuffer): Promise<VrmModel> {
  const info = readVrm(data);
  const { scene, parser } = await new GLTFLoader().parseAsync(data, '');
  scene.updateMatrixWorld(true);

  const byNode = new Map<number, Object3D>();
  scene.traverse((o) => {
    const index = nodeIndex(parser, o);
    if (index !== undefined) byNode.set(index, o);
  });
  const place = (node: number) => new THREE.Vector3().setFromMatrixPosition(byNode.get(node)!.matrixWorld);
  for (const [bone, node] of Object.entries(info.bones)) if (!byNode.has(node)) throw new Error(`This VRM's ${bone} bone is not in its scene`);

  // VRM 0.x avatars look the other way than 1.0 ones. The character's left is +x here.
  const turned = place(info.bones.leftUpperArm!).x < place(info.bones.rightUpperArm!).x;
  const turn = turned ? new THREE.Matrix4().makeRotationY(Math.PI) : new THREE.Matrix4();

  const { bones, indexOf } = buildBones(info, scene, byNode, turn);
  const meshes: MeshDef[] = [];
  const materials = await readMaterials(info, parser);
  const found: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh);
  });
  for (const mesh of found) {
    const at = parser.associations.get(mesh);
    const material = materials(mesh, (mesh.material as THREE.Material));
    meshes.push({ name: mesh.name, ...bake(mesh, at?.meshes, info, turn, indexOf), ...material });
  }
  addSprings(info, bones, meshes, byNode, indexOf);

  const bind = bindPose(bones, info);
  const rig: BodyRig = { ...rigFor(bind, bones, meshes), springColliders: colliders(info, bones, byNode, turn, indexOf) };
  return {
    info, bones, meshes, bind, rig,
    presets: new Set((Object.keys(info.presets) as Preset[]).filter((p) => info.presets[p]!.length)),
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      materials.dispose();
    },
  };
}

// ---------------------------------------------------------------- skeleton

function buildBones(info: VrmInfo, scene: Object3D, byNode: Map<number, Object3D>, turn: THREE.Matrix4) {
  const human = new Map(Object.entries(info.bones).map(([bone, node]) => [byNode.get(node)!, bone]));
  const needed = new Set<Object3D>(human.keys());
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) mesh.skeleton.bones.forEach((b) => needed.add(b));
    else if (mesh.isMesh && mesh.parent) needed.add(mesh.parent);
  });
  for (const s of info.springs) for (const n of [s.joint, s.tail]) if (n !== null && byNode.has(n)) needed.add(byNode.get(n)!);
  for (const c of info.colliders) if (byNode.has(c.node)) needed.add(byNode.get(c.node)!);

  const bones: BoneDef[] = [];
  const index = new Map<Object3D, number>();
  const names = new Set<string>(['', ...HUMANOID_BONES, ...human.values()]);
  scene.traverse((o) => {
    if (!needed.has(o)) return;
    let parent = -1;
    // The hips hang on the character itself: clips move them from its origin.
    if (human.get(o) !== 'hips') for (let p = o.parent; p && parent < 0; p = p.parent) parent = index.get(p) ?? -1;
    let name = human.get(o);
    if (!name) {
      name = o.name || 'node';
      for (let n = 2; names.has(name); n++) name = `${o.name || 'node'}_${n}`;
      names.add(name);
    }
    index.set(o, bones.length);
    bones.push({ name, parent, at: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(turn) });
  });

  /** VRM 1.0 avatars may lack these two, but clips turn them. */
  const insert = (name: string, below: string, between: string, share: number) => {
    if (bones.some((b) => b.name === name)) return;
    const parent = bones.findIndex((b) => b.name === below);
    const at = bones[parent]!.at.clone().lerp(bones.find((b) => b.name === between)!.at, share);
    const self = bones.length;
    const lower = below === 'spine' ? bones.filter((b) => b.parent === parent) : bones.filter((b) => b.name === between);
    for (const b of lower) b.parent = self;
    bones.push({ name, parent, at });
  };
  insert('chest', 'spine', bones.some((b) => b.name === 'neck') ? 'neck' : 'head', 0.4);
  insert('neck', 'chest', 'head', 0.8);

  /** The bone a node became, or the closest one above it. */
  const indexOf = (o: Object3D | null | undefined): number => {
    for (let p = o; p; p = p.parent) if (index.has(p)) return index.get(p)!;
    return 0;
  };
  return { bones, indexOf };
}

function bindPose(bones: BoneDef[], info: VrmInfo): BindPose {
  const at = new Map(bones.map((b) => [b.name, b.at]));
  const joints = Object.fromEntries(HUMANOID_BONES.map((b) => [b, at.get(b)!])) as Record<HumanoidBone, THREE.Vector3>;
  const tips: BindPose['tips'] = { head: joints.head.clone().add(new THREE.Vector3(0, 0.19, 0)) };
  for (const side of ['left', 'right'] as const) {
    const [arm, hand, foot] = [joints[`${side}LowerArm`], joints[`${side}Hand`], joints[`${side}Foot`]];
    const finger = info.bones[`${side}MiddleProximal`] === undefined ? undefined : at.get(`${side}MiddleProximal`);
    tips[`${side}Hand`] = finger?.clone() ?? hand.clone().multiplyScalar(2).sub(arm);
    // Soles are flat on the floor in both bodies, however high the heel: only turn the foot the way its toes point.
    const flat = bindDir(`${side}Foot`, HUMANOID_BIND);
    const toes = at.get(`${side}Toes`)?.clone().sub(foot) ?? new THREE.Vector3(0, 0, 1);
    const ahead = Math.hypot(flat.x, flat.z);
    const heading = new THREE.Vector3(toes.x, 0, toes.z);
    if (heading.lengthSq() < 1e-8) heading.set(0, 0, 1);
    tips[`${side}Foot`] = foot.clone().add(heading.setLength(ahead * 0.15).setY(flat.y * 0.15));
  }
  return { joints, tips };
}

/** Avatars are often much smaller than the maker's bodies: hands go where a Humanoid of their size would have them, not over the head. */
function ownSize({ left, right, arm }: NonNullable<BodyRig['clipShoulders']>, { joints }: BindPose): NonNullable<BodyRig['clipShoulders']> {
  const size = joints.leftUpperArm.distanceTo(joints.leftLowerArm) + joints.leftLowerArm.distanceTo(joints.leftHand);
  const k = Math.min(1, size / (arm![0] + arm![1]));
  return { left: [left[0] * k, left[1], left[2]], right: [right[0] * k, right[1], right[2]], arm: [arm![0] * k, arm![1] * k] };
}

/** Attach points and the maker's clips for this body. */
function rigFor(bind: BindPose, bones: BoneDef[], meshes: MeshDef[]): BodyRig {
  const at = (name: string) => bones.find((b) => b.name === name)?.at;
  const { head, neck } = bind.joints;
  const [l, r] = [at('leftEye'), at('rightEye')];
  const eyes = l && r ? l.clone().add(r).multiplyScalar(0.5) : head.clone().add(new THREE.Vector3(0, 0.07, 0.06));
  // The skull ends about as far over the eyes as the chin is under them; hair goes past it.
  let top = eyes.y;
  const index = bones.findIndex((b) => b.name === 'head');
  for (const { geometry } of meshes) {
    const { position, skinIndex, skinWeight } = geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < position!.count; i++) if (skinIndex!.getX(i) === index && skinWeight!.getX(i) > 0.9) top = Math.max(top, position!.getY(i));
  }
  const crown = Math.min(top, eyes.y + 0.16);
  const point = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  return {
    anchors: {
      head: point(0, eyes.y, head.z),
      crown: point(0, crown, head.z),
      eyes: point(0, eyes.y, eyes.z + 0.03),
      earL: point(0.075, eyes.y - 0.02, head.z),
      earR: point(-0.075, eyes.y - 0.02, head.z),
      neck: point(0, neck.y, neck.z),
    },
    animations: animationsFor(bind) as Record<string, AnimationClip>,
    clipShoulders: ownSize(clipShouldersFor(bind), bind),
  };
}

// ---------------------------------------------------------------- meshes

const EPSILON = 1e-6;

/** Bakes one mesh into the new skeleton's T-pose, keeping only the vertices and morph targets it uses. */
function bake(mesh: THREE.Mesh, meshIndex: number | undefined, info: VrmInfo, turn: THREE.Matrix4, indexOf: (o: Object3D | null | undefined) => number): Pick<MeshDef, 'geometry' | 'morphs'> {
  const source = mesh.geometry;
  const attribute = (name: string) => source.getAttribute(name) as THREE.BufferAttribute | undefined;
  const position = attribute('position')!;
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  const [skinIndex, skinWeight] = [attribute('skinIndex'), attribute('skinWeight')];

  // Vertices in use, renumbered.
  const corners = source.index ? Array.from(source.index.array) : Array.from({ length: position.count }, (_, i) => i);
  const renumbered = new Map<number, number>();
  const index = corners.map((v) => {
    let n = renumbered.get(v);
    if (n === undefined) renumbered.set(v, (n = renumbered.size));
    return n;
  });
  const used = [...renumbered.keys()];
  const count = used.length;

  // Bone matrices that take a vertex from the file to its place in the scene.
  const onBone = skinned
    ? skinned.skeleton.bones.map((b, i) => turn.clone().multiply(b.matrixWorld).multiply(skinned.skeleton.boneInverses[i]!).multiply(skinned.bindMatrix))
    : [turn.clone().multiply(mesh.matrixWorld)];
  const newIndex = skinned ? skinned.skeleton.bones.map(indexOf) : [indexOf(mesh)];

  const geometry = new THREE.BufferGeometry();
  const joints = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  /** Per vertex, the 3x4 part of its blended matrix. */
  const blend = new Float64Array(count * 12);
  used.forEach((v, i) => {
    const shares: [number, number][] = [];
    if (skinned && skinIndex && skinWeight) {
      for (let k = 0; k < 4; k++) if (skinWeight.getComponent(v, k) > 0) shares.push([skinIndex.getComponent(v, k), skinWeight.getComponent(v, k)]);
    }
    if (!shares.length) shares.push([0, 1]);
    shares.sort((a, b) => b[1] - a[1]); // the main bone first
    const total = shares.reduce((sum, [, w]) => sum + w, 0);
    shares.forEach(([b, w], k) => {
      joints[i * 4 + k] = newIndex[b]!;
      weights[i * 4 + k] = w / total;
      const e = onBone[b]!.elements;
      for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) blend[i * 12 + c * 3 + r]! += (e[c * 4 + r]! * w) / total;
    });
  });
  const moved = (from: THREE.BufferAttribute, kind: 'point' | 'offset' | 'normal') => {
    const out = new Float32Array(count * 3);
    used.forEach((v, i) => {
      const [x, y, z] = [from.getX(v), from.getY(v), from.getZ(v)];
      for (let r = 0; r < 3; r++) {
        out[i * 3 + r] = blend[i * 12 + r]! * x + blend[i * 12 + 3 + r]! * y + blend[i * 12 + 6 + r]! * z + (kind === 'point' ? blend[i * 12 + 9 + r]! : 0);
      }
      if (kind === 'normal') {
        const l = Math.hypot(out[i * 3]!, out[i * 3 + 1]!, out[i * 3 + 2]!) || 1;
        for (let r = 0; r < 3; r++) out[i * 3 + r]! /= l;
      }
    });
    return new THREE.BufferAttribute(out, 3);
  };
  const copied = (from: THREE.BufferAttribute) => {
    const out = new Float32Array(count * from.itemSize);
    used.forEach((v, i) => {
      for (let k = 0; k < from.itemSize; k++) out[i * from.itemSize + k] = from.getComponent(v, k);
    });
    return new THREE.BufferAttribute(out, from.itemSize);
  };

  geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  geometry.setAttribute('position', moved(position, 'point'));
  const normal = attribute('normal');
  if (normal) geometry.setAttribute('normal', moved(normal, 'normal'));
  else geometry.computeVertexNormals();
  for (const name of ['uv', 'uv1', 'color']) if (attribute(name)) geometry.setAttribute(name, copied(attribute(name)!));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));

  // Morph targets that some expression moves here.
  const morphs: MeshDef['morphs'] = [];
  const { position: offsets, normal: tilts } = source.morphAttributes as Record<string, THREE.BufferAttribute[] | undefined>;
  const kept = new Map<number, number>();
  const [keptOffsets, keptTilts]: [THREE.BufferAttribute[], THREE.BufferAttribute[]] = [[], []];
  for (const [preset, binds] of Object.entries(info.presets) as [Preset, VrmInfo['presets'][Preset] & object][]) {
    for (const bind of binds) {
      if (bind.mesh !== meshIndex || !offsets?.[bind.target]) continue;
      if (!kept.has(bind.target)) {
        const offset = moved(offsets[bind.target]!, 'offset');
        if (!offset.array.some((n) => Math.abs(n) > EPSILON)) continue;
        kept.set(bind.target, keptOffsets.length);
        keptOffsets.push(offset);
        if (tilts?.[bind.target]) keptTilts.push(moved(tilts[bind.target]!, 'offset'));
      }
      morphs.push({ preset, influence: kept.get(bind.target)!, weight: bind.weight, ...(bind.part ? { part: bind.part } : {}) });
    }
  }
  if (keptOffsets.length) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = keptOffsets;
    if (keptTilts.length === keptOffsets.length) geometry.morphAttributes.normal = keptTilts;
  }
  return { geometry, morphs };
}

type Look = Pick<MeshDef, 'material' | 'outline' | 'order'>;

async function readMaterials(info: VrmInfo, parser: GltfParser): Promise<((mesh: THREE.Mesh, own: THREE.Material) => Look) & { dispose(): void }> {
  const textures = new Map<string, THREE.Texture>();
  const key = (index: number, color: boolean) => `${index}|${color}`;
  const wanted = new Map<string, [number, boolean]>();
  const want: GetTexture = (index, color = false) => {
    if (index !== undefined && index >= 0) wanted.set(key(index, color), [index, color]);
    return null;
  };
  // The first pass only notes which textures are used.
  for (const def of info.toons) {
    if (!def) continue;
    toonMaterial(def, want);
    outlineMaterial(def, want);
  }
  await Promise.all(
    [...wanted].map(async ([id, [index, color]]) => {
      const texture = ((await parser.getDependency('texture', index)) as THREE.Texture | null)?.clone();
      if (!texture) return;
      texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.anisotropy = 8;
      textures.set(id, texture);
    }),
  );
  const texture: GetTexture = (index, color = false) => (index === undefined ? null : (textures.get(key(index, color)) ?? null));

  const look = (mesh: THREE.Mesh, own: THREE.Material): Look => {
    const index = parser.associations.get(own)?.materials ?? materialOf(parser, mesh);
    const def = index === undefined ? undefined : info.toons[index];
    if (!def) return { order: 0, material: () => own.clone() };
    // In VRM 1.0 the glTF material is the one that counts, with its texture transform.
    const base = info.version === 1 ? ((own as THREE.MeshStandardMaterial).map ?? null) : null;
    return { order: def.order, material: () => toonMaterial(def, texture, base), ...(def.outline ? { outline: () => outlineMaterial(def, texture) } : {}) };
  };
  return Object.assign(look, {
    dispose() {
      for (const t of textures.values()) t.dispose();
    },
  });
}

/** The loader swaps in variants of a material for some meshes, which it doesn't list. */
function materialOf(parser: GltfParser, mesh: THREE.Mesh): number | undefined {
  const at = parser.associations.get(mesh);
  const json = parser.json as { meshes?: { primitives: { material?: number }[] }[] };
  return at?.meshes === undefined ? undefined : json.meshes?.[at.meshes]?.primitives[at.primitives ?? 0]?.material;
}

// ---------------------------------------------------------------- springs

const STEP = 1 / 60;

/**
 * VRM pushes a tail toward its rest direction by a fixed distance per step and
 * then sets it back to the bone's length; the maker's springs close a share of
 * the gap. These are the numbers that move alike for small swings.
 */
export function springParams(length: number, stiffness: number, drag: number, gravity: number) {
  const push = Math.max(0, stiffness) * STEP;
  const kept = length / (length + push);
  return { stiffness: (1 - kept) / STEP, drag: THREE.MathUtils.clamp(drag, 0, 1), gravity: (gravity * STEP * kept) / (9.8 * STEP * STEP) };
}

function addSprings(info: VrmInfo, bones: BoneDef[], meshes: MeshDef[], byNode: Map<number, Object3D>, indexOf: (o: Object3D | null | undefined) => number): void {
  // Only joints that carry something: files list many bones of clothes the avatar doesn't wear.
  const carries = new Set<number>();
  for (const { geometry } of meshes) {
    const { skinIndex, skinWeight } = geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < skinIndex!.array.length; i++) if (skinWeight!.array[i]! > 0) carries.add(skinIndex!.array[i]!);
  }
  for (const b of [...carries]) for (let p = bones[b]!.parent; p >= 0; p = bones[p]!.parent) carries.add(p);

  const human = new Set(Object.keys(info.bones));
  for (const spring of info.springs) {
    if (!byNode.has(spring.joint)) continue;
    const index = indexOf(byNode.get(spring.joint));
    const bone = bones[index]!;
    if (!carries.has(index) || human.has(bone.name)) continue;
    const axis = new THREE.Vector3();
    if (spring.tail !== null && byNode.has(spring.tail)) axis.copy(bones[indexOf(byNode.get(spring.tail))]!.at).sub(bone.at);
    else if (bone.parent >= 0) axis.copy(bone.at).sub(bones[bone.parent]!.at).setLength(LEAF_LENGTH);
    const length = axis.length();
    if (!(length > 1e-5)) continue;
    bone.spring = {
      ...springData(length, {
        ...springParams(length, spring.stiffness, spring.drag, spring.gravity),
        hitRadius: spring.radius,
        collide: spring.colliders.length > 0,
        axis: axis.normalize().toArray(),
      }),
      groups: spring.colliders,
    };
  }
}

function colliders(info: VrmInfo, bones: BoneDef[], byNode: Map<number, Object3D>, turn: THREE.Matrix4, indexOf: (o: Object3D | null | undefined) => number): SpringCollider[] {
  const used = new Set(bones.flatMap((b) => b.spring?.groups ?? []));
  return info.colliders.flatMap(({ group, node, offset, radius }) => {
    const on = byNode.get(node);
    if (!on || !used.has(group) || !(radius > 0)) return [];
    const position = new THREE.Vector3(...offset).applyMatrix4(on.matrixWorld).applyMatrix4(turn).toArray();
    return [{ position, radius, bone: bones[indexOf(on)]!.name, group }];
  });
}
