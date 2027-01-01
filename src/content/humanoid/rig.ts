/**
 * A skeleton for the Humanoid mesh: VRM-style bone names, joints measured
 * from the mesh, and skin weights computed from vertex positions (so the
 * flat-shaded, non-indexed mesh never cracks where triangles meet: equal
 * positions always get equal weights).
 *
 * Poses are written as directions ("left upper arm points down and a little
 * forward") and turned into bone rotations, so clips stay readable. Clips
 * are plain THREE.AnimationClips that any AnimationMixer can play.
 */
import * as THREE from 'three';
import type { SoftBodyDef } from '../../renderers/three/softbody';

export const HUMANOID_BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
] as const;
export type HumanoidBone = (typeof HUMANOID_BONES)[number];

export const PARENT: Partial<Record<HumanoidBone, HumanoidBone>> = {
  spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  leftUpperArm: 'chest', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightUpperArm: 'chest', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg',
};

/** Joints in mesh centimeters, character's left (+x); measured from the vertex rings of the mesh. */
const JOINTS_CM: Record<HumanoidBone, THREE.Vector3Tuple> = {
  hips: [0, 92, 0.5],
  spine: [0, 104, 0.5],
  chest: [0, 122, 0],
  neck: [0, 149, -0.5],
  head: [0, 156, 0],
  leftUpperArm: [17.5, 141, -1.1],
  leftLowerArm: [41.8, 128.4, -1.6],
  leftHand: [64.1, 114.2, -1.2],
  rightUpperArm: [-17.5, 141, -1.1],
  rightLowerArm: [-41.8, 128.4, -1.6],
  rightHand: [-64.1, 114.2, -1.2],
  leftUpperLeg: [9.5, 90, 0.8],
  leftLowerLeg: [12.7, 50.8, 0.6],
  leftFoot: [16.3, 8.3, 0.1],
  rightUpperLeg: [-9.5, 90, 0.8],
  rightLowerLeg: [-12.7, 50.8, 0.6],
  rightFoot: [-16.3, 8.3, 0.1],
};

/** Where each bone points in the bind pose (its child joint, or a tip). */
const TIPS_CM: Partial<Record<HumanoidBone, THREE.Vector3Tuple>> = {
  head: [0, 175, 0],
  leftHand: [78.4, 102.9, -2],
  rightHand: [-78.4, 102.9, -2],
  leftFoot: [15.9, 1.1, 16.2],
  rightFoot: [-15.9, 1.1, 16.2],
};
const CHILD: Partial<Record<HumanoidBone, HumanoidBone>> = {
  hips: 'spine', spine: 'chest', chest: 'neck', neck: 'head',
  leftUpperArm: 'leftLowerArm', leftLowerArm: 'leftHand', rightUpperArm: 'rightLowerArm', rightLowerArm: 'rightHand',
  leftUpperLeg: 'leftLowerLeg', leftLowerLeg: 'leftFoot', rightUpperLeg: 'rightLowerLeg', rightLowerLeg: 'rightFoot',
};

/**
 * An extra bone for secondary motion, e.g. on the female body. Clips leave it
 * alone; the figure sets its matrix from a soft body, which can also stretch
 * and squash it. Meshes without soft bones keep exactly the skeleton above.
 */
export interface SoftBone {
  name: string;
  parent: HumanoidBone;
  /** The cage that moves it, on the reshaped body, in metres. */
  body: SoftBodyDef;
  /** Share (0..1) of a vertex of the original mesh (centimeters) that follows this bone. */
  weight(x: number, y: number, z: number): number;
}

type Reshape = (x: number, y: number, z: number) => THREE.Vector3Tuple;

/** Joint positions in meters for a reshaped body (the same reshape as the mesh). */
export function humanoidJoints(reshape: Reshape): Record<HumanoidBone, THREE.Vector3> {
  const out = {} as Record<HumanoidBone, THREE.Vector3>;
  for (const bone of HUMANOID_BONES) out[bone] = new THREE.Vector3(...reshape(...JOINTS_CM[bone])).multiplyScalar(0.01);
  return out;
}

/** Bones (named, parented, in bind pose) and the skeleton for them. */
export function buildHumanoidSkeleton(
  reshape: Reshape,
  soft: SoftBone[] = [],
): { root: THREE.Bone; bones: Record<HumanoidBone, THREE.Bone>; skeleton: THREE.Skeleton } {
  const joints = humanoidJoints(reshape);
  const bones = {} as Record<HumanoidBone, THREE.Bone>;
  for (const name of HUMANOID_BONES) {
    const bone = new THREE.Bone();
    bone.name = name;
    bones[name] = bone;
  }
  for (const name of HUMANOID_BONES) {
    const parent = PARENT[name];
    const bone = bones[name];
    if (parent) {
      bone.position.subVectors(joints[name], joints[parent]);
      bones[parent].add(bone);
    } else bone.position.copy(joints[name]);
  }
  const extra = soft.map((def) => {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.userData.soft = [0, 0, def.body.facing * def.body.depth * 0.8]; // the middle of the points that move: game exports write its movement into the clips
    bone.userData.grab = false; // part of the body, not something to pull on
    bone.position.subVectors(new THREE.Vector3(...def.body.center), joints[def.parent]);
    bone.updateMatrix();
    bone.matrixAutoUpdate = false; // the soft body writes the matrix
    bones[def.parent].add(bone);
    return bone;
  });
  return { root: bones.hips, bones, skeleton: new THREE.Skeleton([...HUMANOID_BONES.map((b) => bones[b]), ...extra]) };
}

// Skin weights.

const smooth = (v: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** Weights along a chain of bones, blending at each transition (`at` ± `half`), coordinate ascending. */
function chain(v: number, bones: HumanoidBone[], at: number[], half: number[]): [HumanoidBone, number][] {
  for (let i = 0; i < at.length; i++) {
    if (v < at[i]! - half[i]!) return [[bones[i]!, 1]];
    if (v <= at[i]! + half[i]!) {
      const k = smooth(v, at[i]! - half[i]!, at[i]! + half[i]!);
      return [
        [bones[i]!, 1 - k],
        [bones[i + 1]!, k],
      ];
    }
  }
  return [[bones[bones.length - 1]!, 1]];
}

/** Bone weights for a vertex of the original mesh (centimeters). */
export function humanoidWeights(x: number, y: number, _z: number): [HumanoidBone, number][] {
  const s = Math.abs(x);
  const side = x >= 0 ? 'left' : 'right';
  const torso = (): [HumanoidBone, number][] => chain(y, ['hips', 'spine', 'chest', 'neck', 'head'], [99, 121, 149, 156], [5, 6, 2.5, 2.5]);
  // Arms: past the shoulder, or high on the shoulder where the torso hands over to the arm.
  if (y > 97 && (s > 21 || (s > 13 && y > 128))) {
    return chain(s, ['chest', `${side}UpperArm`, `${side}LowerArm`, `${side}Hand`] as HumanoidBone[], [17.5, 41.8, 64.1], [4, 5, 3]);
  }
  if (y < 97) {
    const leg = (sd: 'left' | 'right') => chain(-y, ['hips', `${sd}UpperLeg`, `${sd}LowerLeg`, `${sd}Foot`] as HumanoidBone[], [-90, -50.8, -9], [5, 6, 3]);
    if (s < 1.5) {
      // The crotch line belongs to both legs.
      const half = (w: [HumanoidBone, number][]) => w.map(([b, v]) => [b, v / 2] as [HumanoidBone, number]);
      return [...half(leg('left')), ...half(leg('right'))];
    }
    return leg(side);
  }
  return torso();
}

/** Adds skinIndex/skinWeight to a Humanoid geometry, from the original (cm) positions. `soft` as given to the skeleton. */
export function skinHumanoid(geometry: THREE.BufferGeometry, originalCm: ArrayLike<number>, soft: SoftBone[] = []): void {
  const count = originalCm.length / 3;
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const at = [originalCm[i * 3]!, originalCm[i * 3 + 1]!, originalCm[i * 3 + 2]!] as const;
    // Bone index -> weight. Soft bones come after the skeleton's own and take their share first.
    const merged = new Map<number, number>();
    let left = 1;
    soft.forEach((def, k) => {
      const w = Math.min(left, def.weight(...at));
      merged.set(HUMANOID_BONES.length + k, w);
      left -= w;
    });
    for (const [b, w] of humanoidWeights(...at)) {
      const bone = HUMANOID_BONES.indexOf(b);
      merged.set(bone, (merged.get(bone) ?? 0) + w * left);
    }
    const top = [...merged].filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = top.reduce((a, [, w]) => a + w, 0) || 1;
    top.forEach(([b, w], k) => {
      index[i * 4 + k] = b;
      weight[i * 4 + k] = w / total;
    });
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
}

// Poses and clips.

/**
 * Per bone: a direction to point along (character space), and/or an extra
 * local twist/tilt (Euler radians), or `world`: the exact rotation from the
 * bind pose in character space (hands holding something).
 */
export type HumanoidPose = Partial<Record<HumanoidBone, { aim?: THREE.Vector3Tuple; turn?: THREE.Vector3Tuple; world?: THREE.Quaternion }>> & {
  /** Hips offset in meters from the bind position (jumps, crouches, lunges). */
  offset?: THREE.Vector3Tuple;
};

const BIND = humanoidJoints((x, y, z) => [x, y, z]);
/** Where the joints are before posing. Another body with the same bone names can bring its own (e.g. an A-pose). */
export interface BindPose {
  joints: Record<HumanoidBone, THREE.Vector3>;
  /** Ends of the bones without a child joint. */
  tips: Partial<Record<HumanoidBone, THREE.Vector3>>;
  /** Height of the floor (default 0). A body with longer legs reaches below it, and is lifted when drawn. */
  floor?: number;
}
export const HUMANOID_BIND: BindPose = {
  joints: BIND,
  tips: Object.fromEntries(Object.entries(TIPS_CM).map(([b, p]) => [b, new THREE.Vector3(...p).multiplyScalar(0.01)])),
};
/** Which way a bone points at rest. */
export const bindDir = (bone: HumanoidBone, bind: BindPose): THREE.Vector3 => {
  const child = CHILD[bone];
  const tip = child ? bind.joints[child] : bind.tips[bone]!;
  return tip.clone().sub(bind.joints[bone]).normalize();
};

/** Local bone rotations for a pose (bones not named stay as their parent carries them). */
export function poseRotations(pose: HumanoidPose, bind: BindPose = HUMANOID_BIND): Record<HumanoidBone, THREE.Quaternion> {
  const world = {} as Record<HumanoidBone, THREE.Quaternion>;
  const local = {} as Record<HumanoidBone, THREE.Quaternion>;
  for (const bone of HUMANOID_BONES) {
    const parent = PARENT[bone];
    const wp = parent ? world[parent] : new THREE.Quaternion();
    let w = wp.clone();
    const spec = pose[bone];
    if (spec?.aim) {
      const current = bindDir(bone, bind).applyQuaternion(wp);
      const target = new THREE.Vector3(...spec.aim).normalize();
      w = new THREE.Quaternion().setFromUnitVectors(current, target).multiply(wp);
    }
    if (spec?.world) w = spec.world.clone();
    if (spec?.turn) w.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.turn)));
    world[bone] = w;
    local[bone] = wp.clone().invert().multiply(w);
  }
  return local;
}

const ARMS_DOWN: HumanoidPose = {
  leftUpperArm: { aim: [0.28, -1, 0.02] },
  leftLowerArm: { aim: [0.12, -1, 0.18] },
  rightUpperArm: { aim: [-0.28, -1, 0.02] },
  rightLowerArm: { aim: [-0.12, -1, 0.18] },
};

/** Named poses the clips are built from. */
export const HUMANOID_POSES = {
  bind: {},
  /** Straight out and straight down, for checking clothes and for rigging tools. */
  tPose: {
    leftUpperArm: { aim: [1, 0, 0] }, leftLowerArm: { aim: [1, 0, 0] }, leftHand: { aim: [1, 0, 0] },
    rightUpperArm: { aim: [-1, 0, 0] }, rightLowerArm: { aim: [-1, 0, 0] }, rightHand: { aim: [-1, 0, 0] },
  },
  aPose: {
    leftUpperArm: { aim: [1, -1, 0] }, leftLowerArm: { aim: [1, -1, 0] }, leftHand: { aim: [1, -1, 0] },
    rightUpperArm: { aim: [-1, -1, 0] }, rightLowerArm: { aim: [-1, -1, 0] }, rightHand: { aim: [-1, -1, 0] },
  },
  idle: { ...ARMS_DOWN },
  breathe: { ...ARMS_DOWN, chest: { turn: [-0.03, 0, 0] }, head: { turn: [0.03, 0, 0] } },
  crouch: {
    offset: [0, -0.14, 0],
    spine: { turn: [0.2, 0, 0] },
    head: { turn: [-0.2, 0, 0] },
    leftUpperArm: { aim: [0.5, -0.6, -0.5] },
    rightUpperArm: { aim: [-0.5, -0.6, -0.5] },
    leftUpperLeg: { aim: [0.15, -0.75, 0.8] },
    rightUpperLeg: { aim: [-0.15, -0.75, 0.8] },
    leftLowerLeg: { aim: [0.05, -1, -0.55] },
    rightLowerLeg: { aim: [-0.05, -1, -0.55] },
  },
  leap: {
    offset: [0, 0.3, 0],
    leftUpperArm: { aim: [0.45, 1, 0.1] },
    leftLowerArm: { aim: [0.2, 1, 0.1] },
    rightUpperArm: { aim: [-0.45, 1, 0.1] },
    rightLowerArm: { aim: [-0.2, 1, 0.1] },
    leftUpperLeg: { aim: [0.1, -1, 0.35] },
    rightUpperLeg: { aim: [-0.1, -1, -0.2] },
    leftLowerLeg: { aim: [0.05, -1, -0.45] },
    rightLowerLeg: { aim: [-0.05, -1, -0.2] },
  },
  windup: {
    ...ARMS_DOWN,
    spine: { turn: [0, 0.35, 0] },
    rightUpperArm: { aim: [-0.6, -0.2, -0.6] },
    rightLowerArm: { aim: [0.2, 0.2, 0.9] },
    leftUpperArm: { aim: [0.4, -0.5, 0.6] },
    leftLowerArm: { aim: [0, 0.3, 1] },
  },
  punch: {
    offset: [0, -0.03, 0.08],
    spine: { turn: [0.1, -0.45, 0] },
    head: { turn: [0, 0.3, 0] },
    rightUpperArm: { aim: [0.05, 0.05, 1] },
    rightLowerArm: { aim: [0.05, 0.05, 1] },
    leftUpperArm: { aim: [0.4, -0.6, -0.2] },
    leftLowerArm: { aim: [0, 0.4, 0.9] },
    leftUpperLeg: { aim: [0.1, -1, 0.3] },
    rightUpperLeg: { aim: [-0.1, -1, -0.2] },
  },
  flinch: {
    offset: [0, -0.02, -0.06],
    spine: { turn: [-0.25, 0.15, 0.05] },
    neck: { turn: [-0.15, 0, 0] },
    head: { turn: [-0.2, -0.2, 0.1] },
    leftUpperArm: { aim: [0.7, -0.4, 0.6] },
    leftLowerArm: { aim: [-0.3, 0.6, 0.6] },
    rightUpperArm: { aim: [-0.7, -0.4, 0.6] },
    rightLowerArm: { aim: [0.3, 0.6, 0.6] },
  },
  cheer: {
    leftUpperArm: { aim: [0.55, 1, 0] },
    leftLowerArm: { aim: [0.25, 1, 0] },
    rightUpperArm: { aim: [-0.55, 1, 0] },
    rightLowerArm: { aim: [-0.25, 1, 0] },
    head: { turn: [-0.15, 0, 0] },
  },
  cheerWave: {
    leftUpperArm: { aim: [0.75, 1, 0] },
    leftLowerArm: { aim: [0.6, 1, 0] },
    rightUpperArm: { aim: [-0.75, 1, 0] },
    rightLowerArm: { aim: [-0.6, 1, 0] },
    head: { turn: [-0.15, 0.1, 0] },
    offset: [0, 0.08, 0],
  },
  explain: {
    ...ARMS_DOWN,
    rightUpperArm: { aim: [-0.35, -0.8, 0.35] },
    rightLowerArm: { aim: [-0.25, 0.1, 1] },
    head: { turn: [0.04, 0.08, 0.04] },
  },
  explain2: {
    ...ARMS_DOWN,
    leftUpperArm: { aim: [0.35, -0.8, 0.35] },
    leftLowerArm: { aim: [0.3, 0.15, 1] },
    head: { turn: [0, -0.08, -0.03] },
  },
} satisfies Record<string, HumanoidPose>;
export type HumanoidPoseName = keyof typeof HUMANOID_POSES;

/** A clip through poses at times (seconds). Rotations interpolate as quaternions. */
export function poseClip(name: string, keys: [number, HumanoidPose][], bind: BindPose = HUMANOID_BIND): THREE.AnimationClip {
  const times = keys.map(([t]) => t);
  const rotations = keys.map(([, pose]) => poseRotations(pose, bind));
  const tracks: THREE.KeyframeTrack[] = HUMANOID_BONES.map(
    (bone) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, rotations.flatMap((r) => r[bone].toArray())),
  );
  tracks.push(
    new THREE.VectorKeyframeTrack(
      'hips.position',
      times,
      keys.flatMap(([, pose]) => bind.joints.hips.clone().add(new THREE.Vector3(...(pose.offset ?? [0, 0, 0]))).toArray()),
    ),
  );
  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

const P = HUMANOID_POSES;

/**
 * Ready-made clips: `idle` (a held relaxed pose), T-pose and A-pose, actions, and a talking gesture loop.
 * `stance` fills in bones a pose leaves alone, for bodies whose bind pose isn't a standing pose.
 */
export function humanoidClips(bind: BindPose = HUMANOID_BIND, stance: HumanoidPose = {}): Record<string, THREE.AnimationClip> {
  const clip = (name: string, keys: [number, HumanoidPose][]) =>
    poseClip(name, keys.map(([t, pose]) => [t, { ...stance, ...pose }]), bind);
  return {
    idle: clip('idle', [[0, P.idle], [1.6, P.breathe], [3.2, P.idle]]),
    jump: clip('jump', [[0, P.idle], [0.14, P.crouch], [0.36, P.leap], [0.56, P.leap], [0.72, P.crouch], [0.95, P.idle]]),
    attack: clip('attack', [[0, P.idle], [0.18, P.windup], [0.3, P.punch], [0.5, P.punch], [0.8, P.idle]]),
    hit: clip('hit', [[0, P.idle], [0.08, P.flinch], [0.35, P.flinch], [0.75, P.idle]]),
    cheer: clip('cheer', [[0, P.idle], [0.2, P.cheer], [0.4, P.cheerWave], [0.6, P.cheer], [0.8, P.cheerWave], [1.0, P.cheer], [1.3, P.idle]]),
    tPose: clip('tPose', [[0, P.tPose], [1, P.tPose]]),
    aPose: clip('aPose', [[0, P.aPose], [1, P.aPose]]),
    talk: clip('talk', [[0, P.idle], [0.35, P.explain], [0.9, P.explain], [1.3, P.explain2], [1.8, P.explain2], [2.2, P.idle]]),
  };
}
