/**
 * How the Humanoid's hands hold things. Every prop is modeled with its grip
 * at the origin, pointing along +Z (barrel, blade, bow's target) with +Y up;
 * a grip says how that sits in the hand, relative to the bind pose
 * (T-pose, palms down, thumbs forward).
 */
import * as THREE from 'three';
import type { HumanoidBone } from './rig';

type Side = 'left' | 'right';
type Axes = [forward: THREE.Vector3, up: THREE.Vector3];

/** Out along the fingers in the bind pose. */
const FINGERS: Record<Side, THREE.Vector3> = {
  left: new THREE.Vector3(0.784, -0.619, 0).normalize(),
  right: new THREE.Vector3(-0.784, -0.619, 0).normalize(),
};
const THUMB = new THREE.Vector3(0, 0, 1);
/** Out of the back of the hand. */
const BACK: Record<Side, THREE.Vector3> = {
  left: new THREE.Vector3(0.619, 0.784, 0).normalize(),
  right: new THREE.Vector3(-0.619, 0.784, 0).normalize(),
};
/** From the wrist to the middle of a closed hand. */
const PALM = 0.075;

const frame = ([forward, up]: Axes) => {
  const z = forward.clone().normalize();
  const x = up.clone().cross(z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
};

/** What points where in the hand: along the fingers (gun), or out past the thumb (blade). */
const HOLD: Record<string, (side: Side) => Axes> = {
  pistol: (side) => [FINGERS[side], THUMB],
  rifle: (side) => [FINGERS[side], THUMB],
  bow: (side) => [FINGERS[side], THUMB],
  reins: (side) => [FINGERS[side], THUMB],
  bars: (side) => [FINGERS[side], BACK[side]],
  // The blade leans forward out of the fist.
  blade: (side) => [THUMB.clone().addScaledVector(FINGERS[side], 0.25), FINGERS[side]],
  // Flat on the back of the hand and forearm.
  shield: (side) => [BACK[side], THUMB],
};
export type GripName = 'pistol' | 'rifle' | 'bow' | 'reins' | 'bars' | 'blade' | 'shield';

export interface Grip {
  bone: HumanoidBone;
  /** Place of the prop's origin relative to the bone's joint, and its rotation, in the bind pose. */
  position: THREE.Vector3Tuple;
  quaternion: THREE.Quaternion;
}

function grip(hold: GripName, side: Side, along = PALM, out = 0): Grip {
  return {
    bone: `${side}Hand`,
    position: FINGERS[side].clone().multiplyScalar(along).addScaledVector(BACK[side], out).toArray(),
    quaternion: frame(HOLD[hold]!(side)),
  };
}

export const GRIPS = {
  // Measured from the library's aiming clip, so the barrel is level when it aims.
  pistol: { ...grip('pistol', 'right'), quaternion: new THREE.Quaternion(0.7206, -0.3393, -0.2844, 0.5336).normalize() },
  rifle: grip('rifle', 'right'),
  blade: grip('blade', 'right'),
  bladeLeft: grip('blade', 'left'),
  bow: grip('bow', 'left'),
  shield: grip('shield', 'left', -0.03, 0.05),
} satisfies Record<string, Grip>;

/** Hand rotation (from the bind pose, character space) that points a held thing along `target`'s axes. */
export function handRotation(hold: GripName, target: THREE.Quaternion, side: Side = hold === 'bow' ? 'left' : 'right'): THREE.Quaternion {
  return target.clone().multiply(frame(HOLD[hold]!(side)).invert());
}

/** Wrist joint position that puts the palm at `palm`. */
export function wristFor(side: Side, palm: THREE.Vector3, rotation: THREE.Quaternion, along = PALM): THREE.Vector3 {
  return palm.clone().sub(FINGERS[side].clone().multiplyScalar(along).applyQuaternion(rotation));
}

/** Rifle measurements (meters, rifle space): where the left hand goes. */
export const RIFLE = {
  support: [0.005, -0.005, 0.27] as THREE.Vector3Tuple,
  magazine: [0, -0.1, 0.12] as THREE.Vector3Tuple,
  charge: [0.04, 0.075, 0.03] as THREE.Vector3Tuple,
  butt: -0.27,
  /** Palm up, fingers forward and a little across. */
  supportRotation: frame([new THREE.Vector3(-0.55, 0.1, 0.85), new THREE.Vector3(0, -1, 0.1)]).multiply(
    frame([FINGERS.left, BACK.left]).invert(),
  ),
};

/** Where the left palm goes on a pistol held in both hands (pistol space), and that hand's rotation. */
export const PISTOL = {
  support: [0.02, -0.045, 0.03] as THREE.Vector3Tuple,
  supportRotation: frame([new THREE.Vector3(-0.85, -0.1, 0.55), new THREE.Vector3(0.5, -0.35, 0.8)]).multiply(
    frame([FINGERS.left, BACK.left]).invert(),
  ),
};

/** Bow measurements: grip to string at rest and at full draw. */
export const BOW = { brace: 0.17, draw: 0.56 };

