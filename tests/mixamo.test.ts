import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HUMANOID_ANIMATIONS, addAnimation, humanoidAnimations } from '../src/content/humanoid/animations';
import { mixamoClip } from '../src/content/humanoid/mixamo';
import { animationsFor } from '../src/content/humanoid/retarget';
import { HUMANOID_BIND, HUMANOID_BONES, buildHumanoidSkeleton, bindDir, type HumanoidBone } from '../src/content/humanoid/rig';

/** A Mixamo skeleton in its T-pose, in centimeters: [name, parent, offset]. */
function mixamo(prefix = 'mixamorig') {
  const bones: [string, string | null, THREE.Vector3Tuple][] = [
    ['Hips', null, [0, 100, 0]], ['Spine', 'Hips', [0, 10, 0]], ['Spine1', 'Spine', [0, 12, 0]], ['Spine2', 'Spine1', [0, 13, 0]],
    ['Neck', 'Spine2', [0, 15, 0]], ['Head', 'Neck', [0, 10, 0]],
  ];
  for (const [side, x] of [['Left', 1], ['Right', -1]] as const) {
    bones.push(
      [`${side}Shoulder`, 'Spine2', [6 * x, 10, 0]], [`${side}Arm`, `${side}Shoulder`, [12 * x, 0, 0]], [`${side}ForeArm`, `${side}Arm`, [28 * x, 0, 0]],
      [`${side}Hand`, `${side}ForeArm`, [26 * x, 0, 0]], [`${side}HandMiddle1`, `${side}Hand`, [9 * x, 0, 0]],
      [`${side}UpLeg`, 'Hips', [9 * x, -5, 0]], [`${side}Leg`, `${side}UpLeg`, [0, -42, 0]], [`${side}Foot`, `${side}Leg`, [0, -42, 0]], [`${side}ToeBase`, `${side}Foot`, [0, -8, 14]],
    );
  }
  const root = new THREE.Group();
  const made = new Map<string, THREE.Bone>();
  for (const [name, parent, offset] of bones) {
    const bone = new THREE.Bone();
    bone.name = prefix + name;
    bone.position.set(...offset);
    (parent ? made.get(parent)! : root).add(bone);
    made.set(name, bone);
  }
  return root;
}
const turn = (z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, z)).toArray();
/** The Humanoid's skeleton at a moment of the clip. */
function at(clip: THREE.AnimationClip, seconds: number): THREE.Object3D {
  const root = new THREE.Group();
  root.add(buildHumanoidSkeleton((x, y, z) => [x, y, z]).root);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
  mixer.setTime(seconds);
  root.updateMatrixWorld(true);
  return root;
}
const direction = (root: THREE.Object3D, bone: HumanoidBone) =>
  bindDir(bone, HUMANOID_BIND).applyQuaternion(root.getObjectByName(bone)!.getWorldQuaternion(new THREE.Quaternion()));

describe('mixamoClip', () => {
  it('stands the Humanoid in the T-pose and follows a bone it does not have', () => {
    const model = mixamo();
    // The shoulder lifts the whole arm by 45 degrees; the Humanoid has no shoulder bone.
    model.animations = [new THREE.AnimationClip('mixamo.com', 1, [new THREE.QuaternionKeyframeTrack('mixamorigLeftShoulder.quaternion', [0, 1], [...turn(0), ...turn(Math.PI / 4)])])];
    const { clip, loop } = mixamoClip(model, 'lift');
    expect(loop).toBe(false);
    expect(direction(at(clip, 0), 'leftUpperArm').toArray()).toEqual([1, 0, 0].map((v) => expect.closeTo(v, 2)));
    const lifted = at(clip, 0.999);
    for (const bone of ['leftUpperArm', 'leftLowerArm', 'leftHand'] as const) {
      expect(direction(lifted, bone).toArray()).toEqual([Math.SQRT1_2, Math.SQRT1_2, 0].map((v) => expect.closeTo(v, 1)));
    }
    expect(direction(lifted, 'rightUpperArm').x).toBeCloseTo(-1, 2);
  });

  it('scales the hips to our legs and keeps a walk on the spot', () => {
    const model = mixamo('mixamorig1');
    model.animations = [new THREE.AnimationClip('mixamo.com', 1, [new THREE.VectorKeyframeTrack('mixamorig1Hips.position', [0, 0.5, 1], [0, 100, 0, 0, 90, 60, 0, 100, 120])])];
    const { clip, loop } = mixamoClip(model, 'walk');
    expect(loop).toBe(true);
    const hips = (t: number) => at(clip, t).getObjectByName('hips')!.position;
    const rest = HUMANOID_BIND.joints.hips;
    expect(hips(0).distanceTo(rest)).toBeLessThan(0.01);
    expect(hips(0.999).distanceTo(rest)).toBeLessThan(0.01);
    expect(hips(0.5).y - rest.y).toBeCloseTo(-0.097, 2);
  });

  it('says what is wrong with other files', () => {
    expect(() => mixamoClip(new THREE.Group(), 'x')).toThrow('no Mixamo skeleton');
    expect(() => mixamoClip(mixamo(), 'x')).toThrow('no animation');
  });
});

describe('addAnimation', () => {
  it('reaches bodies made before and after, and never replaces a clip that ships', () => {
    const model = mixamo();
    model.animations = [new THREE.AnimationClip('mixamo.com', 1, [new THREE.QuaternionKeyframeTrack('mixamorigHead.quaternion', [0, 1], [...turn(0), ...turn(0.5)])])];
    const { clip } = mixamoClip(model, 'file:nod');
    const before = [humanoidAnimations(), animationsFor(HUMANOID_BIND)];
    addAnimation('file:nod', clip, { label: 'Nod', group: 'Imported' });
    for (const set of [...before, humanoidAnimations(), animationsFor(HUMANOID_BIND)]) {
      expect(set['file:nod']!.tracks).toHaveLength(HUMANOID_BONES.length + 1);
      expect(set['file:nod']).toBe(set['file:nod']); // fitted once
    }
    expect(HUMANOID_ANIMATIONS['file:nod']!.label).toBe('Nod');
    expect(() => addAnimation('walk', clip, { label: 'Walk', group: 'Imported' })).toThrow('already');
    delete HUMANOID_ANIMATIONS['file:nod'];
  });
});
