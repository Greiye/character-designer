/**
 * Builds and proportion sliders for any body on the Humanoid's bones. Each
 * limb bone stretches along itself and thickens across itself, and the torso
 * widens by height, from hips over waist to chest. A point goes where its
 * bones take it, by its skin weights. So one set of numbers shapes the
 * low-poly surfaces, the stylized cage and the PSX models, and clothes, armor
 * and tattoos that sit on them follow.
 *
 * The head and the spine's joints stay where they are. Longer legs reach
 * further down instead: the floor is at `floor`, and whoever draws the body
 * lifts it by that much.
 */
import * as THREE from 'three';
import type { SoftBodyDef } from '../../renderers/three/softbody';
import type { BodyRig } from '../../renderers/three/types';
import type { Physique } from '../placeholder/bodies';
import { HUMANOID_CLIP_SHOULDERS } from './animations';
import { animationsFor } from './retarget';
import { HUMANOID_BIND, HUMANOID_BONES, PARENT, type BindPose, type HumanoidBone, type SoftBone } from './rig';

type Vec3 = [number, number, number];
type Joints = Record<string, readonly [number, number, number]>;

const LIMB_CHILD: Partial<Record<HumanoidBone, HumanoidBone>> = {
  leftUpperArm: 'leftLowerArm', leftLowerArm: 'leftHand', rightUpperArm: 'rightLowerArm', rightLowerArm: 'rightHand',
  leftUpperLeg: 'leftLowerLeg', leftLowerLeg: 'leftFoot', rightUpperLeg: 'rightLowerLeg', rightLowerLeg: 'rightFoot',
};

const isPlain = (p: Physique): boolean => [...p.chest, ...p.waist, ...p.hips, p.neck, p.arm, p.leg, p.armLength, p.legLength].every((v) => v === 1);

interface BoneMove {
  /** Not on the torso, which has `girth` instead. */
  m: number[];
  from: readonly number[];
  to: readonly number[];
  girth?: (y: number) => [number, number];
}

const smooth = (v: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Heights of the narrowest waist and the fullest chest, from the hip joint (0) to the shoulders (1). */
const WAIST = 0.42;
const CHEST = 0.8;

export class Warp {
  /** Where the joints go, in the units they came in. */
  readonly joints: Record<HumanoidBone, Vec3>;
  /** Height of the floor under the new feet; the old one was at 0. */
  readonly floor: number;
  /** Nothing changes: points can be left alone. */
  readonly plain: boolean;
  /** Per bone: a 3x3 matrix by rows, and the joint before and after. */
  private readonly bones: BoneMove[];

  constructor(joints: Joints, p: Physique) {
    this.plain = isPlain(p);
    const matrix = (bone: HumanoidBone): number[] => {
      const flat = ([w, d]: readonly [number, number]) => [w, 0, 0, 0, 1, 0, 0, 0, d];
      if (bone === 'neck') return flat([p.neck, p.neck]);
      const child = LIMB_CHILD[bone];
      if (!child) return flat([1, 1]);
      const [along, across] = bone.includes('Arm') ? [p.armLength, p.arm] : [p.legLength, p.leg];
      const a = joints[child]!.map((v, i) => v - joints[bone]![i]!);
      const l = Math.hypot(...a);
      return [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (r === c ? across : 0) + ((along - across) * a[r]! * a[c]!) / (l * l)));
    };
    const [low, high] = [joints.hips![1], joints.leftUpperArm![1]];
    const girth = (y: number): [number, number] => {
      const at = (y - low) / (high - low);
      const [up, on] = [smooth(at, 0, WAIST), smooth(at, WAIST, CHEST)];
      return [0, 1].map((i) => p.hips[i]! + (p.waist[i]! - p.hips[i]!) * up + (p.chest[i]! - p.waist[i]!) * on) as [number, number];
    };
    const made = new Map<HumanoidBone, BoneMove>();
    for (const bone of HUMANOID_BONES) {
      const from = joints[bone]!;
      const parent = PARENT[bone];
      const to = parent && /Arm|Hand|Leg|Foot/.test(bone) ? Warp.move(made.get(parent)!, from) : [...from];
      made.set(bone, { m: matrix(bone), from, to, ...(bone === 'hips' || bone === 'spine' || bone === 'chest' ? { girth } : {}) });
    }
    this.bones = HUMANOID_BONES.map((b) => made.get(b)!);
    this.joints = Object.fromEntries(HUMANOID_BONES.map((b) => [b, [...made.get(b)!.to]])) as Record<HumanoidBone, Vec3>;
    this.floor = this.joints.leftFoot[1] - joints.leftFoot![1];
  }

  private static move({ m, from, to, girth }: BoneMove, q: readonly number[]): Vec3 {
    const [x, y, z] = [q[0]! - from[0]!, q[1]! - from[1]!, q[2]! - from[2]!];
    if (girth) {
      const [w, d] = girth(q[1]!);
      return [to[0]! + w * x, to[1]! + y, to[2]! + d * z];
    }
    return [to[0]! + m[0]! * x + m[1]! * y + m[2]! * z, to[1]! + m[3]! * x + m[4]! * y + m[5]! * z, to[2]! + m[6]! * x + m[7]! * y + m[8]! * z];
  }

  /** Where one bone alone takes a point. */
  byBone(bone: HumanoidBone, p: readonly number[]): Vec3 {
    return Warp.move(this.bones[HUMANOID_BONES.indexOf(bone)]!, p);
  }

  point(p: readonly number[], weights: readonly (readonly [HumanoidBone, number])[]): Vec3 {
    const out: Vec3 = [0, 0, 0];
    let total = 0;
    for (const [bone, w] of weights) {
      if (!w) continue;
      const q = this.byBone(bone, p);
      for (let c = 0; c < 3; c++) out[c]! += q[c]! * w;
      total += w;
    }
    for (let c = 0; c < 3; c++) out[c]! /= total || 1;
    return this.keepSide(p[0]!, out);
  }

  /** Thick legs meet in the middle instead of passing through each other. */
  private keepSide(x: number, out: Vec3): Vec3 {
    if (x * out[0] < 0) out[0] = 0;
    return out;
  }

  /** The same for a whole mesh, with four bones (as indices into `HUMANOID_BONES`) and weights per point. */
  points(p: ArrayLike<number>, index: ArrayLike<number>, weight: ArrayLike<number>): Float32Array {
    const out = Float32Array.from(p);
    if (this.plain) return out;
    const q: Vec3 = [0, 0, 0];
    for (let i = 0; i < out.length / 3; i++) {
      const at = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
      q.fill(0);
      let total = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight[i * 4 + k]!;
        const bone = this.bones[index[i * 4 + k]!];
        if (!w || !bone) continue;
        const to = Warp.move(bone, at);
        for (let c = 0; c < 3; c++) q[c]! += to[c]! * w;
        total += w;
      }
      if (!total) continue;
      for (let c = 0; c < 3; c++) q[c]! /= total;
      out.set(this.keepSide(at[0]!, q), i * 3);
    }
    return out;
  }

  /** A soft body of the unshaped body, on this one. `unit` is how many of the warp's units make a metre. */
  soft(def: SoftBodyDef, unit = 1): SoftBodyDef {
    if (this.plain) return def;
    const bone = this.bones[HUMANOID_BONES.indexOf(def.bone as HumanoidBone)]!;
    const [w, d] = bone.girth?.(def.center[1] * unit) ?? [1, 1];
    return {
      ...def,
      center: Warp.move(bone, def.center.map((v) => v * unit)).map((v) => v / unit) as Vec3,
      radii: [def.radii[0] * w, def.radii[1], def.radii[2]],
      depth: def.depth * d,
    };
  }

  softBones(bones: readonly SoftBone[], unit = 1): SoftBone[] {
    return bones.map((b) => ({ ...b, body: this.soft(b.body, unit) }));
  }
}

/** Keeps the latest few results: sliders ask for many bodies, but only briefly. */
export function recent<T>(size: number): (key: string, make: () => T) => T {
  const kept = new Map<string, T>();
  return (key, make) => {
    let value = kept.get(key);
    if (value === undefined) value = make();
    else kept.delete(key);
    kept.set(key, value);
    if (kept.size > size) kept.delete(kept.keys().next().value!);
    return value;
  };
}

const rigs = recent<{ floor: number; rig: BodyRig }>(8);
const plain: Physique = { chest: [1, 1], waist: [1, 1], hips: [1, 1], neck: 1, arm: 1, leg: 1, armLength: 1, legLength: 1 };

/** Clips and attach points for bodies in the Humanoid's own bind pose: only longer or shorter limbs need any. */
export function humanoidRig({ armLength, legLength }: Physique, anchors: Record<string, { position: Vec3 }>): BodyRig {
  const { floor, rig } = rigs(`${armLength} ${legLength}`, () => {
    const joints = Object.fromEntries(Object.entries(HUMANOID_BIND.joints).map(([b, v]) => [b, v.toArray()])) as Joints;
    const warp = new Warp(joints, { ...plain, armLength, legLength });
    const length = (a: HumanoidBone, b: HumanoidBone) => HUMANOID_BIND.joints[a].distanceTo(HUMANOID_BIND.joints[b]);
    const bind: BindPose = {
      joints: Object.fromEntries(Object.entries(warp.joints).map(([b, v]) => [b, new THREE.Vector3(...v)])) as BindPose['joints'],
      tips: Object.fromEntries(Object.entries(HUMANOID_BIND.tips).map(([b, v]) => [b, new THREE.Vector3(...warp.byBone(b as HumanoidBone, v.toArray()))])),
      floor: warp.floor,
    };
    return {
      floor: warp.floor,
      rig: {
        ...(legLength === 1 ? {} : { animations: animationsFor(bind) }),
        ...(armLength === 1 ? {} : { clipShoulders: { ...HUMANOID_CLIP_SHOULDERS, arm: [length('leftUpperArm', 'leftLowerArm'), length('leftLowerArm', 'leftHand')] as [number, number] } }),
      },
    };
  });
  return { ...rig, anchors: Object.fromEntries(Object.entries(anchors).map(([name, { position: [x, y, z] }]) => [name, [x, y - floor, z] as Vec3])) };
}
