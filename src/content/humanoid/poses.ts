/**
 * Held poses, as clips that only breathe. Some are a moment of another clip,
 * the rest are posed by hand. `PLACEHOLDER_POSES` lists them, and the looping
 * clips that make good poses too, for the designer.
 */
import * as THREE from 'three';
import { framesToClip, sampler } from './actions';
import { HUMANOID_POSES, poseClip, type HumanoidPose } from './rig';

const { idle } = HUMANOID_POSES;

/** Weight on the right leg, left knee loose. */
const LEANING: HumanoidPose = {
  ...idle,
  offset: [-0.035, -0.012, 0],
  hips: { turn: [0, 0, 0.07] },
  spine: { turn: [0, 0, -0.1] },
  rightUpperLeg: { aim: [0.03, -1, 0] },
  rightLowerLeg: { aim: [0.02, -1, -0.03] },
  leftUpperLeg: { aim: [0.16, -1, 0.2] },
  leftLowerLeg: { aim: [0.06, -1, -0.16] },
};

const HELD = {
  poseHips: {
    ...LEANING,
    head: { turn: [0, 0.12, 0.05] },
    leftUpperArm: { aim: [0.75, -0.75, -0.25] },
    leftLowerArm: { aim: [-0.75, -0.5, 0.35] },
    leftHand: { aim: [-0.6, -0.65, 0.35] },
  },
  poseHero: {
    ...idle,
    chest: { turn: [-0.08, 0, 0] },
    head: { turn: [-0.06, 0, 0] },
    leftUpperArm: { aim: [0.8, -0.75, -0.25] },
    leftLowerArm: { aim: [-0.8, -0.5, 0.35] },
    leftHand: { aim: [-0.6, -0.65, 0.35] },
    rightUpperArm: { aim: [-0.8, -0.75, -0.25] },
    rightLowerArm: { aim: [0.8, -0.5, 0.35] },
    rightHand: { aim: [0.6, -0.65, 0.35] },
    leftUpperLeg: { aim: [0.24, -1, 0] },
    leftLowerLeg: { aim: [0.18, -1, -0.02] },
    rightUpperLeg: { aim: [-0.24, -1, 0] },
    rightLowerLeg: { aim: [-0.18, -1, -0.02] },
    offset: [0, -0.025, 0],
  },
  poseThink: {
    ...LEANING,
    head: { turn: [0.08, -0.12, 0.06] },
    leftUpperArm: { aim: [0.12, -0.95, 0.35] },
    leftLowerArm: { aim: [-0.95, 0.05, 0.4] },
    leftHand: { aim: [-1, 0.05, 0.1] },
    rightUpperArm: { aim: [-0.1, -0.9, 0.5] },
    rightLowerArm: { aim: [0.3, 1, 0.22] },
    rightHand: { aim: [0.25, 1, 0.05] },
  },
  poseRelax: {
    ...LEANING,
    head: { turn: [-0.05, -0.1, -0.06] },
    leftUpperArm: { aim: [0.9, 0.5, -0.1] },
    leftLowerArm: { aim: [-0.85, 0.35, -0.5] },
    leftHand: { aim: [-0.9, 0, -0.4] },
    rightUpperArm: { aim: [-0.9, 0.5, -0.1] },
    rightLowerArm: { aim: [0.85, 0.35, -0.5] },
    rightHand: { aim: [0.9, 0, -0.4] },
  },
  poseKneel: {
    offset: [0, -0.43, 0],
    spine: { turn: [0.06, 0, 0] },
    leftUpperLeg: { aim: [0.18, -0.02, 1] },
    leftLowerLeg: { aim: [0, -1, -0.02] },
    rightUpperLeg: { aim: [-0.1, -1, 0.05] },
    rightLowerLeg: { aim: [0, -0.12, -1] },
    rightFoot: { aim: [0, -1, -0.15] },
    leftUpperArm: { aim: [0.25, -0.8, 0.6] },
    leftLowerArm: { aim: [-0.15, -0.35, 0.9] },
    rightUpperArm: { aim: [-0.3, -1, 0] },
    rightLowerArm: { aim: [-0.1, -1, 0.25] },
  },
  poseGround: {
    offset: [0, -0.84, 0],
    hips: { turn: [-0.28, 0, 0] },
    head: { turn: [0.16, 0, 0] },
    leftUpperLeg: { aim: [0.14, 0.62, 0.8] },
    leftLowerLeg: { aim: [0.02, -0.95, 0.4] },
    rightUpperLeg: { aim: [-0.14, 0.02, 1] },
    rightLowerLeg: { aim: [-0.02, -0.05, 1] },
    leftUpperArm: { aim: [0.35, -0.85, -0.6] },
    leftLowerArm: { aim: [0.12, -0.95, -0.35] },
    leftHand: { aim: [0.4, -0.3, -0.8] },
    rightUpperArm: { aim: [-0.35, -0.85, -0.6] },
    rightLowerArm: { aim: [-0.12, -0.95, -0.35] },
    rightHand: { aim: [-0.4, -0.3, -0.8] },
  },
  poseLeap: {
    offset: [0, 0.28, 0],
    spine: { turn: [0.08, 0, 0] },
    head: { turn: [-0.15, 0, 0] },
    leftUpperArm: { aim: [0.8, 0.9, 0.1] },
    leftLowerArm: { aim: [0.45, 1, 0.1] },
    rightUpperArm: { aim: [-0.8, 0.9, 0.1] },
    rightLowerArm: { aim: [-0.45, 1, 0.1] },
    leftUpperLeg: { aim: [0.15, -0.25, 1] },
    leftLowerLeg: { aim: [0.05, -1, -0.45] },
    rightUpperLeg: { aim: [-0.12, -1, -0.35] },
    rightLowerLeg: { aim: [-0.05, -0.65, -1] },
  },
} satisfies Record<string, HumanoidPose>;

interface PoseSource {
  label: string;
  /** A moment (seconds) of another clip. Without it, the pose is in `HELD`. */
  from?: [clip: string, at: number];
  props?: string[];
}

export const POSE_CLIPS: Record<string, PoseSource> = {
  poseHips: { label: 'Hand on hip' },
  poseHero: { label: 'Heroic' },
  poseThink: { label: 'Thinking' },
  poseRelax: { label: 'Hands behind head' },
  poseKneel: { label: 'Kneeling' },
  poseGround: { label: 'Sitting on the ground' },
  poseWave: { label: 'Waving', from: ['wave', 0.5] },
  poseSalute: { label: 'Saluting', from: ['salute', 0.6] },
  posePoint: { label: 'Pointing', from: ['point', 0.6] },
  poseCheer: { label: 'Arms up', from: ['cheer', 0.2] },
  poseLeap: { label: 'Leaping' },
  posePunch: { label: 'Punching', from: ['attack', 0.4] },
};

const BREATH = 3.2;
const IN = { chest: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.03, 0, 0)), head: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.03, 0, 0)) };

/** Builders for the held poses. `get` looks up the clips they are taken from. */
export function poseClips(get: (name: string) => THREE.AnimationClip): Record<string, () => THREE.AnimationClip> {
  return Object.fromEntries(
    Object.entries(POSE_CLIPS).map(([name, { from }]) => [
      name,
      () => {
        const [clip, at] = from ? [get(from[0]), from[1]] : [poseClip(name, [[0, HELD[name as keyof typeof HELD]], [1, HELD[name as keyof typeof HELD]]]), 0];
        const pose = sampler(clip);
        const [out, breath] = [pose(at), pose(at)];
        breath.rotations.chest.multiply(IN.chest);
        breath.rotations.head.multiply(IN.head);
        return framesToClip(name, BREATH, [out, breath, out]);
      },
    ]),
  );
}
