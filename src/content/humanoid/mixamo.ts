/**
 * Mixamo animations (FBX) for every body in the maker.
 *
 * Adapted from CharacterStudio's `loadMixamoAnimation.js` and
 * `VRMRigMapMixamo.js` (https://github.com/M3-org/CharacterStudio), Copyright
 * (c) 2022 Atlas Foundation, MIT; see THIRD_PARTY_LICENSES.md. From there: the
 * bone names, and turning each bone relative to its rest pose. Changed: the
 * Humanoid has fewer bones than a VRM avatar, so turns are read in world space
 * (an upper chest's or a shoulder's is passed on to the next bone), and legs,
 * not hips height, set the scale.
 */
import * as THREE from 'three';
import { HUMANOID_BIND, HUMANOID_BONES, PARENT, bindDir, type HumanoidBone } from './rig';

/** Our bone -> Mixamo's, and for limbs the one it points at. */
const MIXAMO: Record<HumanoidBone, [string, string?]> = {
  hips: ['Hips'],
  spine: ['Spine'],
  chest: ['Spine2'],
  neck: ['Neck'],
  head: ['Head'],
  leftUpperArm: ['LeftArm', 'LeftForeArm'],
  leftLowerArm: ['LeftForeArm', 'LeftHand'],
  leftHand: ['LeftHand', 'LeftHandMiddle1'],
  rightUpperArm: ['RightArm', 'RightForeArm'],
  rightLowerArm: ['RightForeArm', 'RightHand'],
  rightHand: ['RightHand', 'RightHandMiddle1'],
  leftUpperLeg: ['LeftUpLeg', 'LeftLeg'],
  leftLowerLeg: ['LeftLeg', 'LeftFoot'],
  leftFoot: ['LeftFoot', 'LeftToeBase'],
  rightUpperLeg: ['RightUpLeg', 'RightLeg'],
  rightLowerLeg: ['RightLeg', 'RightFoot'],
  rightFoot: ['RightFoot', 'RightToeBase'],
};

const FPS = 30;
/** Meters the hips may end away from where they started; clips that travel further are kept on the spot. */
const TRAVEL = 0.3;
/** A clip that ends this close to its first pose repeats (radians, every bone). */
const SAME_POSE = 0.35;

export interface MixamoClip {
  /** For the Humanoid; `addAnimation` fits it to the other bodies. */
  clip: THREE.AnimationClip;
  /** It ends in the pose it starts in. */
  loop: boolean;
}

/** Reads a Mixamo download ("FBX Binary", with or without skin). */
export async function readMixamo(data: ArrayBuffer, name: string): Promise<MixamoClip> {
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  let model: THREE.Group;
  try {
    model = new FBXLoader().parse(data, '');
  } catch {
    throw new Error('this is not an FBX file it can read');
  }
  return mixamoClip(model, name);
}

/** The Humanoid's version of the animation on a loaded Mixamo model, which has to be in its rest pose. */
export function mixamoClip(model: THREE.Object3D, name: string): MixamoClip {
  const source = [...model.animations].sort((a, b) => b.tracks.length - a.tracks.length)[0];
  const nodes = new Map<string, THREE.Object3D>();
  model.traverse((node) => {
    const found = /^mixamorig\d*:?(.+)$/.exec(node.name);
    if (found && !nodes.has(found[1]!)) nodes.set(found[1]!, node);
  });
  if (HUMANOID_BONES.some((bone) => !nodes.has(MIXAMO[bone][0]))) throw new Error('it has no Mixamo skeleton');
  if (!source?.tracks.length || source.duration <= 0) throw new Error('it has no animation');

  model.updateMatrixWorld(true);
  const at = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3());
  const node = (bone: HumanoidBone) => nodes.get(MIXAMO[bone][0])!;
  /** From the Mixamo bone's rest pose to the Humanoid's: limbs are first turned onto Mixamo's T-pose. */
  const rest = {} as Record<HumanoidBone, THREE.Quaternion>;
  let limb = new THREE.Quaternion();
  for (const bone of HUMANOID_BONES) {
    const [, tipName] = MIXAMO[bone];
    const tip = tipName ? nodes.get(tipName) : undefined;
    if (!tipName) limb = new THREE.Quaternion();
    // Without fingers, a hand goes on in the direction of its arm.
    else if (tip) limb = new THREE.Quaternion().setFromUnitVectors(bindDir(bone, HUMANOID_BIND), at(tip).sub(at(node(bone))).normalize());
    rest[bone] = node(bone).getWorldQuaternion(new THREE.Quaternion()).invert().multiply(limb);
  }
  const legs = (points: THREE.Vector3[]) => points[0]!.distanceTo(points[1]!) + points[1]!.distanceTo(points[2]!);
  const leg = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot'] as const;
  const scale = legs(leg.map((b) => HUMANOID_BIND.joints[b])) / legs(leg.map((b) => at(node(b))));
  const hipsAt = at(node('hips'));

  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(source).setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const count = Math.max(1, Math.round(source.duration * FPS));
  const times = Array.from({ length: count + 1 }, (_, i) => (i / count) * source.duration);
  const hips: THREE.Vector3[] = [];
  const turns = Object.fromEntries(HUMANOID_BONES.map((b) => [b, []])) as unknown as Record<HumanoidBone, THREE.Quaternion[]>;
  for (const time of times) {
    mixer.setTime(time);
    model.updateMatrixWorld(true);
    const world = {} as Record<HumanoidBone, THREE.Quaternion>;
    for (const bone of HUMANOID_BONES) {
      world[bone] = node(bone).getWorldQuaternion(new THREE.Quaternion()).multiply(rest[bone]);
      const parent = PARENT[bone];
      const local = parent ? world[parent].clone().invert().multiply(world[bone]) : world[bone].clone();
      const before = turns[bone].at(-1);
      if (before && before.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      turns[bone].push(local.normalize());
    }
    hips.push(at(node('hips')).sub(hipsAt).multiplyScalar(scale).add(HUMANOID_BIND.joints.hips));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(model);

  // A walk recorded across the room walks on the spot, as the maker's own do.
  const travel = hips.at(-1)!.clone().sub(hips[0]!).setY(0);
  if (travel.length() > TRAVEL) hips.forEach((p, i) => p.addScaledVector(travel, -i / count));
  const loop = HUMANOID_BONES.every((b) => turns[b][0]!.angleTo(turns[b].at(-1)!) < SAME_POSE);

  const clip = new THREE.AnimationClip(name, source.duration, [
    new THREE.VectorKeyframeTrack('hips.position', times, hips.flatMap((p) => p.toArray())),
    ...HUMANOID_BONES.map((b) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, turns[b].flatMap((q) => q.toArray()))),
  ]);
  return { clip: clip.optimize(), loop };
}
