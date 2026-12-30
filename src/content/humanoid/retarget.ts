/**
 * Plays the Humanoid's clips and holds its props on another body with the
 * same bone names but its own proportions and bind pose (the stylized look
 * stands in a T-pose with longer legs).
 *
 * In both bodies a bone at rest has no rotation, so a clip says how far each
 * bone turns from the bind pose. Limbs rest in different directions, so each
 * is first turned onto the Humanoid's; torso and head rest the same way.
 */
import * as THREE from 'three';
import type { BodyRig, PropDef } from '../../renderers/three/types';
import { HUMANOID_ANIMATIONS, followAdded, humanoidAnimations } from './animations';
import { HUMANOID_BIND, HUMANOID_BONES, PARENT, bindDir, humanoidClips, type BindPose, type HumanoidBone, type HumanoidPose } from './rig';

/** Per bone: turns the body's own bind direction onto the Humanoid's. */
function alignment(bind: BindPose): Record<HumanoidBone, THREE.Quaternion> {
  const out = {} as Record<HumanoidBone, THREE.Quaternion>;
  for (const bone of HUMANOID_BONES) {
    out[bone] = new THREE.Quaternion();
    if (/Arm|Hand|Leg|Foot/.test(bone)) out[bone].setFromUnitVectors(bindDir(bone, bind), bindDir(bone, HUMANOID_BIND));
  }
  return out;
}

const length = (bind: BindPose, a: HumanoidBone, b: HumanoidBone) => bind.joints[a].distanceTo(bind.joints[b]);
const legLength = (bind: BindPose) => length(bind, 'leftUpperLeg', 'leftLowerLeg') + length(bind, 'leftLowerLeg', 'leftFoot');

/** Clips that sit on a prop: the hips stay at the prop's height, whatever the legs. */
const MOUNTED = new Set(Object.entries(HUMANOID_ANIMATIONS).filter(([, i]) => i.props?.some((p) => p === 'horse' || p === 'motorbike')).map(([name]) => name));

/** A Humanoid clip for another body. */
export function retargetClip(clip: THREE.AnimationClip, bind: BindPose): THREE.AnimationClip {
  const align = alignment(bind);
  const scale = MOUNTED.has(clip.name) ? 1 : legLength(bind) / legLength(HUMANOID_BIND);
  const from = HUMANOID_BIND.joints.hips;
  const to = MOUNTED.has(clip.name) ? from.clone().setY(from.y + (bind.floor ?? 0)) : bind.joints.hips;
  const q = new THREE.Quaternion();
  const tracks = clip.tracks.map((track) => {
    const values = Float32Array.from(track.values);
    if (track.name === 'hips.position') {
      for (let i = 0; i < values.length; i += 3) {
        values[i] = (values[i]! - from.x) * scale + to.x;
        values[i + 1] = (values[i + 1]! - from.y) * scale + to.y;
        values[i + 2] = (values[i + 2]! - from.z) * scale + to.z;
      }
      return new THREE.VectorKeyframeTrack(track.name, track.times, values);
    }
    const bone = track.name.split('.')[0] as HumanoidBone;
    const parent = PARENT[bone];
    const before = parent ? align[parent].clone().invert() : new THREE.Quaternion();
    for (let i = 0; i < values.length; i += 4) q.fromArray(values, i).premultiply(before).multiply(align[bone]).toArray(values, i);
    return new THREE.QuaternionKeyframeTrack(track.name, track.times, values);
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

let source: Record<string, THREE.AnimationClip> | null = null;

/**
 * Every Humanoid clip for this body, each made the first time it is asked
 * for. The basic ones are posed on the body itself; `stance` as for `humanoidClips`.
 */
export function animationsFor(bind: BindPose, stance: HumanoidPose = {}): Record<string, THREE.AnimationClip> {
  const out: Record<string, THREE.AnimationClip> = humanoidClips(bind, stance);
  const all = (source ??= humanoidAnimations());
  const made = new Map<string, THREE.AnimationClip>();
  for (const name of Object.keys(all)) {
    if (name in out) continue;
    Object.defineProperty(out, name, {
      enumerable: true,
      configurable: true,
      get: () => {
        let clip = made.get(name);
        if (!clip) made.set(name, (clip = retargetClip(all[name]!, bind)));
        return clip;
      },
    });
  }
  followAdded(out, (clip) => retargetClip(clip, bind));
  return out;
}

/**
 * `clipShoulders` for this body: hands that hold one thing together go where
 * the Humanoid's would be, measured from the middle of this body's shoulders.
 */
export function clipShouldersFor(bind: BindPose): NonNullable<BodyRig['clipShoulders']> {
  const own = bind.joints.leftUpperArm.clone().sub(bind.joints.chest);
  const width = HUMANOID_BIND.joints.leftUpperArm.x;
  return {
    left: [width, own.y, own.z],
    right: [-width, own.y, own.z],
    arm: [length(HUMANOID_BIND, 'leftUpperArm', 'leftLowerArm'), length(HUMANOID_BIND, 'leftLowerArm', 'leftHand')],
  };
}

/** Props gripped the way the Humanoid does, in this body's hands. */
export function propsFor(props: Record<string, PropDef>, bind: BindPose): Record<string, PropDef> {
  const align = alignment(bind);
  return Object.fromEntries(
    Object.entries(props).map(([name, def]) => {
      if (!def.bone) return [name, def];
      const back = align[def.bone as HumanoidBone].clone().invert();
      const position = new THREE.Vector3(...(def.position ?? [0, 0, 0])).applyQuaternion(back).toArray();
      const quaternion = back.multiply(new THREE.Quaternion(...(def.quaternion ?? [0, 0, 0, 1]))).toArray() as [number, number, number, number];
      return [name, { ...def, position, quaternion }];
    }),
  );
}
