/**
 * Clips made for the Humanoid in code, for what the library doesn't have:
 * rifle, bow, riding and a few gestures, plus "walk while aiming" mixes.
 *
 * Two-handed clips are written as where the weapon is and what each hand
 * does; two-bone IK then places the arms for every frame, so hands stay on
 * the weapon. Weapon grips come from `grips.ts`.
 */
import * as THREE from 'three';
import { BOW, GRIPS, PISTOL, RIFLE, handRotation, wristFor } from './grips';
import { libraryClip } from './library';
import { HUMANOID_BONES, HUMANOID_POSES, humanoidJoints, poseClip, poseRotations, type HumanoidBone, type HumanoidPose } from './rig';

type Vec = THREE.Vector3Tuple;
type Side = 'left' | 'right';

const BIND = humanoidJoints((x, y, z) => [x, y, z]);
const FPS = 30;
const TAU = Math.PI * 2;
const v3 = (v: Vec) => new THREE.Vector3(...v);
const lerp = THREE.MathUtils.lerp;
const mix = (a: Vec, b: Vec, t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Eased 0..1 between two times. */
const ramp = (t: number, from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);
const euler = (x: number, y: number, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

/** Where a bone's joint is in a pose (character space, meters). */
function jointPosition(pose: HumanoidPose, bone: HumanoidBone): THREE.Vector3 {
  return follow(poseRotations(pose), BIND.hips.clone().add(v3(pose.offset ?? [0, 0, 0])), bone).position;
}

/** A joint's position, and the rotation of the bone before it, from local rotations. */
function follow(local: Record<HumanoidBone, THREE.Quaternion>, hips: THREE.Vector3, bone: HumanoidBone) {
  const path: HumanoidBone[] = bone.endsWith('Arm') || bone.endsWith('Hand') ? ['hips', 'spine', 'chest'] : ['hips'];
  const side = bone.startsWith('left') ? 'left' : 'right';
  for (const part of path.length === 3 ? ['UpperArm', 'LowerArm', 'Hand'] : ['UpperLeg', 'LowerLeg', 'Foot']) {
    path.push(`${side}${part}` as HumanoidBone);
    if (path[path.length - 1] === bone) break;
  }
  const position = hips.clone();
  const rotation = new THREE.Quaternion();
  for (let i = 1; i < path.length; i++) {
    rotation.multiply(local[path[i - 1]!]);
    position.add(BIND[path[i]!].clone().sub(BIND[path[i - 1]!]).applyQuaternion(rotation));
  }
  return { position, rotation };
}

/** Bends an arm or leg so its end joint reaches `target`; the elbow or knee points toward `bend`. */
function reach(pose: HumanoidPose, limb: 'Arm' | 'Leg', side: Side, target: THREE.Vector3, bend: Vec): HumanoidPose {
  const upper = `${side}Upper${limb}` as HumanoidBone;
  const lower = `${side}Lower${limb}` as HumanoidBone;
  const root = jointPosition(pose, upper);
  const middle = bendPoint(root, target, limb, side, bend);
  return {
    ...pose,
    [upper]: { aim: middle.joint.clone().sub(root).toArray() },
    [lower]: { aim: middle.end.clone().sub(middle.joint).toArray() },
  };
}

/** Two-bone IK: where the elbow or knee goes, and how close the end gets to `target`. */
function bendPoint(root: THREE.Vector3, target: THREE.Vector3, limb: 'Arm' | 'Leg', side: Side, bend: Vec) {
  const upper = `${side}Upper${limb}` as HumanoidBone;
  const lower = `${side}Lower${limb}` as HumanoidBone;
  const end = `${side}${limb === 'Arm' ? 'Hand' : 'Foot'}` as HumanoidBone;
  const a = BIND[upper].distanceTo(BIND[lower]);
  const b = BIND[lower].distanceTo(BIND[end]);
  const line = target.clone().sub(root);
  const distance = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) + 0.01, a + b - 0.002);
  line.normalize();
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  const out = v3(bend).addScaledVector(line, -v3(bend).dot(line)).normalize();
  const joint = root
    .clone()
    .addScaledVector(line, along)
    .addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
  return { joint, end: root.clone().addScaledVector(line, distance) };
}

/** Puts a hand somewhere: wrist position, rotation, elbow direction. */
function hand(pose: HumanoidPose, side: Side, wrist: THREE.Vector3, rotation: THREE.Quaternion, elbow: Vec): HumanoidPose {
  return { ...reach(pose, 'Arm', side, wrist, elbow), [`${side}Hand`]: { world: rotation } };
}

/** A clip from a pose function, one key per frame. */
function sampled(name: string, duration: number, pose: (t: number) => HumanoidPose): THREE.AnimationClip {
  const count = Math.round(duration * FPS);
  return poseClip(
    name,
    Array.from({ length: count + 1 }, (_, i) => [(i / count) * duration, pose((i / count) * duration)]),
  );
}

// ---------------------------------------------------------------- rifle

/** Feet apart, left foot forward, chest turned so the left shoulder leads. */
const stance = (o: { lean?: number; turn?: number; breathe?: number } = {}): HumanoidPose => {
  const { lean = 0.08, turn = -0.55, breathe = 0 } = o;
  return {
    offset: [0, -0.035, 0],
    hips: { turn: [0, turn * 0.4, 0] },
    spine: { turn: [lean + breathe, turn * 0.3, 0] },
    chest: { turn: [0, turn * 0.3, 0] },
    neck: { turn: [0, -turn * 0.4, 0] },
    leftUpperLeg: { aim: [0.12, -1, 0.3] },
    leftLowerLeg: { aim: [0.06, -1, -0.08] },
    leftFoot: { aim: [0.05, -0.38, 0.92] },
    rightUpperLeg: { aim: [-0.24, -1, -0.02] },
    rightLowerLeg: { aim: [-0.1, -1, -0.32] },
    rightFoot: { aim: [-0.5, -0.4, 0.8] },
  };
};

interface Held {
  /** Grip position and weapon rotation (barrel along +Z, up +Y). */
  at: Vec;
  pitch: number;
  yaw: number;
  roll?: number;
}
/** Shouldered, and across the body with the muzzle down. */
const AIM: Held = { at: [-0.115, 1.41, 0.25], pitch: 0, yaw: 0 };
const READY: Held = { at: [-0.15, 1.12, 0.22], pitch: 0.42, yaw: 0.62, roll: -0.15 };
const RELOAD: Held = { at: [-0.13, 1.27, 0.25], pitch: -0.35, yaw: 0.3, roll: -0.35 };
const mixHeld = (a: Held, b: Held, t: number): Held => ({
  at: mix(a.at, b.at, t),
  pitch: lerp(a.pitch, b.pitch, t),
  yaw: lerp(a.yaw, b.yaw, t),
  roll: lerp(a.roll ?? 0, b.roll ?? 0, t),
});

/** Both hands on the rifle; `left` moves the left hand from the handguard to a point in rifle space (or character space). */
function holdRifle(body: HumanoidPose, held: Held, left?: { to: Vec; amount: number; space?: 'body' }): HumanoidPose {
  const gun = euler(held.pitch, held.yaw, held.roll);
  const at = v3(held.at);
  const right = handRotation('rifle', gun);
  let pose = hand(body, 'right', wristFor('right', at, right), right, [-0.75, -0.7, -0.1]);
  // Palm up under the handguard, fingers forward and across.
  const support = gun.clone().multiply(RIFLE.supportRotation);
  const palm = v3(RIFLE.support).applyQuaternion(gun).add(at);
  if (left) palm.lerp(left.space === 'body' ? v3(left.to) : v3(left.to).applyQuaternion(gun).add(at), left.amount);
  pose = hand(pose, 'left', wristFor('left', palm, support), support, [0.55, -0.85, 0.1]);
  return pose;
}

function rifleClips(): Record<string, () => THREE.AnimationClip> {
  const breathe = (t: number, d: number) => Math.sin((t / d) * TAU) * 0.012;
  const aimed = (t: number, d: number, kick = 0): HumanoidPose =>
    holdRifle(
      { ...stance({ lean: 0.1 - kick * 0.12, breathe: breathe(t, d) }), head: { turn: [0.1, 0.22, -0.12] } },
      { ...AIM, at: [AIM.at[0], AIM.at[1] + breathe(t, d) * 0.3 + kick * 0.008, AIM.at[2] - kick * 0.045], pitch: -kick * 0.09 },
    );
  return {
    rifleIdle: () =>
      sampled('rifleIdle', 3, (t) =>
        holdRifle({ ...stance({ lean: 0.02, turn: -0.2, breathe: breathe(t, 3) }), head: { turn: [0.02, 0.1 * Math.sin((t / 3) * TAU), 0] } }, {
          ...READY,
          at: [READY.at[0], READY.at[1] + breathe(t, 3) * 0.6, READY.at[2]],
        }),
      ),
    rifleAim: () => sampled('rifleAim', 2.4, (t) => aimed(t, 2.4)),
    rifleShoot: () => sampled('rifleShoot', 0.4, (t) => aimed(0, 1, t < 0.04 ? t / 0.04 : Math.exp(-(t - 0.04) * 11) * (1 - ramp(t, 0.3, 0.4)))),
    rifleBurst: () =>
      sampled('rifleBurst', 0.6, (t) => {
        const s = t % 0.1;
        return aimed(0, 1, (s < 0.034 ? s / 0.034 : 1 - (s - 0.034) / 0.066) * 0.7);
      }),
    rifleReload: () =>
      sampled('rifleReload', 2.2, (t) => {
        const held = mixHeld(AIM, RELOAD, ramp(t, 0, 0.3) - ramp(t, 1.85, 2.2));
        const turn = -0.55 + 0.2 * (ramp(t, 0, 0.3) - ramp(t, 1.85, 2.2));
        const body = { ...stance({ lean: 0.1, turn }), head: { turn: [0.1 + 0.25 * (ramp(t, 0.05, 0.35) - ramp(t, 1.7, 2.1)), 0.22, -0.12] as Vec } };
        // Off the handguard to the magazine, down to the belt, back up, tap, charge, home.
        const belt: Vec = [0.17, 1.0, 0.16];
        if (t < 0.45) return holdRifle(body, held, { to: RIFLE.magazine, amount: ramp(t, 0.1, 0.42) });
        const gun = euler(held.pitch, held.yaw, held.roll);
        const magazine = v3(RIFLE.magazine).applyQuaternion(gun).add(v3(held.at));
        if (t < 1.25) return holdRifle(body, held, { to: mix(magazine.toArray(), belt, ramp(t, 0.45, 0.8) - ramp(t, 0.88, 1.22)), amount: 1, space: 'body' });
        if (t < 1.75) return holdRifle(body, held, { to: mix(RIFLE.magazine, RIFLE.charge, ramp(t, 1.28, 1.5)), amount: 1 });
        return holdRifle(body, held, { to: RIFLE.charge, amount: 1 - ramp(t, 1.78, 2.1) });
      }),
  };
}

// ---------------------------------------------------------------- pistol

/**
 * The library's pistol clips with the left hand closed around the grip: its
 * hands are bigger than the Humanoid's, so they don't quite meet.
 * `hold(phase)` is how much the left hand is on the pistol, 0 to 1.
 */
function twoHandedPistol(name: string, hold: (phase: number) => number): THREE.AnimationClip {
  const clip = libraryClip(name);
  const at = sampler(clip);
  const count = Math.max(1, Math.round(clip.duration * FPS));
  const frames = Array.from({ length: count + 1 }, (_, i) => {
    const frame = at((i / count) * clip.duration);
    const amount = hold(i / count);
    if (amount <= 0) return frame;
    const { rotations: local, position: hips } = frame;
    const right = follow(local, hips, 'rightHand');
    const wrist = right.rotation.clone().multiply(local.rightHand);
    const gun = wrist.clone().multiply(GRIPS.pistol.quaternion);
    const palm = v3(GRIPS.pistol.position).applyQuaternion(wrist).add(right.position);
    const rotation = gun.clone().multiply(PISTOL.supportRotation);
    const target = wristFor('left', v3(PISTOL.support).applyQuaternion(gun).add(palm), rotation);

    const shoulder = follow(local, hips, 'leftUpperArm');
    const bent = bendPoint(shoulder.position, target, 'Arm', 'left', [0.5, -0.9, 0]);
    const turned = (parent: THREE.Quaternion, own: THREE.Quaternion, from: HumanoidBone, to: HumanoidBone, direction: THREE.Vector3) => {
      const world = parent.clone().multiply(own);
      const now = BIND[to].clone().sub(BIND[from]).normalize().applyQuaternion(world);
      return new THREE.Quaternion().setFromUnitVectors(now, direction.normalize()).multiply(world);
    };
    const upper = turned(shoulder.rotation, local.leftUpperArm, 'leftUpperArm', 'leftLowerArm', bent.joint.clone().sub(shoulder.position));
    const lower = turned(upper, local.leftLowerArm, 'leftLowerArm', 'leftHand', bent.end.clone().sub(bent.joint));
    local.leftUpperArm.slerp(shoulder.rotation.clone().invert().multiply(upper), amount);
    local.leftLowerArm.slerp(upper.clone().invert().multiply(lower), amount);
    local.leftHand.slerp(lower.clone().invert().multiply(rotation), amount);
    return frame;
  });
  return framesToClip(name, clip.duration, frames);
}

function pistolClips(): Record<string, () => THREE.AnimationClip> {
  const both = ['pistolIdle', 'pistolAim', 'pistolAimUp', 'pistolAimDown', 'pistolShoot'];
  return {
    ...Object.fromEntries(both.map((name) => [name, () => twoHandedPistol(name, () => 1)])),
    pistolReload: () => twoHandedPistol('pistolReload', (p) => 1 - ramp(p, 0, 0.12) + ramp(p, 0.85, 0.98)),
  };
}

// ---------------------------------------------------------------- bow

function bowClips(): Record<string, () => THREE.AnimationClip> {
  const chest: HumanoidPose = {
    ...stance({ lean: 0, turn: -1.05 }),
    neck: { turn: [0, 0.5, 0] },
    head: { turn: [0, 0.42, 0] },
  };
  const relaxed: HumanoidPose = { ...stance({ lean: 0.02, turn: -0.3 }), head: { turn: [0, 0.1, 0] } };
  /** `draw` 0..1: string pulled to the cheek. `raise` 0..1: from rest to aiming. */
  const pose = (raise: number, draw: number, sway = 0, release = 0): HumanoidPose => {
    const body: HumanoidPose = {};
    for (const key of Object.keys(chest) as HumanoidBone[]) {
      const [a, b] = [relaxed[key], chest[key]];
      body[key] = a?.turn || b?.turn ? { turn: mix(a?.turn ?? [0, 0, 0], b?.turn ?? [0, 0, 0], raise) } : b;
    }
    body.offset = chest.offset;
    const bow = euler(lerp(0.9, 0, raise), lerp(0.25, 0, raise), lerp(-0.5, -0.12, raise));
    const at = v3(mix([0.3, 0.98, 0.26], [0.02, 1.43 + sway * 0.004, 0.62], raise));
    const left = handRotation('bow', bow);
    let out = hand(body, 'left', wristFor('left', at, left), left, [0.8, -0.5, -0.2]);
    // Fingers on the string: at rest just behind the grip, drawn at the jaw, flying back a little on release.
    const string = v3([0, 0, lerp(-BOW.brace, -BOW.draw, draw)]).applyQuaternion(bow).add(at);
    const rest = v3([-0.3, 0.95, 0.12]);
    const fingers = rest.lerp(string, raise).add(v3([-0.05, 0.0, -0.1]).multiplyScalar(release));
    const right = new THREE.Quaternion().slerpQuaternions(handRotation('pistol', euler(1.2, 0.1, 0)), handRotation('pistol', euler(0, 0.12, 0.35)), raise);
    out = hand(out, 'right', wristFor('right', fingers, right, 0.1), right, mix([-0.6, -0.4, -0.7], [-0.8, 0.25, -0.5], raise));
    return out;
  };
  return {
    bowIdle: () => sampled('bowIdle', 3, (t) => ({ ...pose(0, 0), head: { turn: [0.02, 0.1 + 0.08 * Math.sin((t / 3) * TAU), 0] } })),
    bowDraw: () => sampled('bowDraw', 1.1, (t) => pose(ramp(t, 0, 0.45), ramp(t, 0.42, 1.05))),
    bowAim: () => sampled('bowAim', 2.4, (t) => pose(1, 1, Math.sin((t / 2.4) * TAU))),
    bowShoot: () =>
      sampled('bowShoot', 1.0, (t) => pose(1 - ramp(t, 0.5, 1), t < 0.03 ? 1 - t / 0.03 : 0, 0, t < 0.03 ? 0 : ramp(t, 0.02, 0.12) - ramp(t, 0.4, 0.9))),
  };
}

// ---------------------------------------------------------------- riding

/** Seat heights (hips joint above the ground, meters) the riding clips are made for. */
export const SEAT = { horse: 1.2, motorbike: 0.9 } as const;

function rideClips(): Record<string, () => THREE.AnimationClip> {
  /** Astride a horse, reins in both hands. */
  const horse = (o: { bob: number; lean: number; give: number }): HumanoidPose => {
    let pose: HumanoidPose = {
      offset: [0, SEAT.horse - BIND.hips.y + o.bob, -0.02],
      hips: { turn: [o.lean * 0.4, 0, 0] },
      spine: { turn: [o.lean * 0.6, 0, 0] },
      head: { turn: [-o.lean * 0.8, 0, 0] },
    };
    for (const side of ['left', 'right'] as const) {
      const s = side === 'left' ? 1 : -1;
      // Feet stay in the stirrups while the hips move.
      pose = reach(pose, 'Leg', side, v3([s * 0.34, SEAT.horse - 0.66, 0.1]), [s * 0.55, 0.1, 1]);
      pose = { ...pose, [`${side}Foot`]: { aim: [s * 0.2, -0.25, 1] } };
      const reins = v3([s * 0.055, SEAT.horse + 0.2 + o.bob * 0.4, 0.34 + o.give]);
      const rotation = handRotation('reins', euler(-0.15, -s * 0.5, s * 0.15), side);
      pose = hand(pose, side, wristFor(side, reins, rotation), rotation, [s * 0.6, -0.8, -0.4]);
    }
    return pose;
  };
  /** Astride a motorbike, hands on the bars; `steer` leans the body. */
  const motorbike = (t: number, steer: number): HumanoidPose => {
    const buzz = Math.sin((t / 2) * TAU * 8) * 0.002;
    let pose: HumanoidPose = {
      offset: [0, SEAT.motorbike - BIND.hips.y + buzz, -0.2],
      hips: { turn: [0.25, 0, -steer * 0.5] },
      spine: { turn: [0.22, 0, -steer * 0.3] },
      chest: { turn: [0.1, 0, 0] },
      head: { turn: [-0.45, 0, steer * 0.6] },
    };
    for (const side of ['left', 'right'] as const) {
      const s = side === 'left' ? 1 : -1;
      pose = reach(pose, 'Leg', side, v3([s * 0.21, 0.42, -0.12]), [s * 0.25, 0.3, 1]);
      pose = { ...pose, [`${side}Foot`]: { aim: [s * 0.1, -0.3, 1] } };
      const rotation = handRotation('bars', euler(0.2, 0, 0), side);
      pose = hand(pose, side, wristFor(side, v3([s * 0.33, 1.06, 0.42]), rotation), rotation, [s * 0.8, -0.3, -0.3]);
    }
    return pose;
  };
  const cycle = (t: number, d: number) => (t / d) * TAU;
  return {
    ride: () => sampled('ride', 3, (t) => horse({ bob: Math.sin(cycle(t, 3)) * 0.004, lean: 0.02, give: 0 })),
    rideTrot: () => sampled('rideTrot', 0.7, (t) => horse({ bob: 0.025 - Math.cos(cycle(t, 0.7) * 2) * 0.025, lean: 0.1, give: 0.01 })),
    rideGallop: () =>
      sampled('rideGallop', 0.5, (t) => horse({ bob: 0.05 + Math.sin(cycle(t, 0.5)) * 0.03, lean: 0.42 + Math.sin(cycle(t, 0.5)) * 0.06, give: 0.08 + Math.cos(cycle(t, 0.5)) * 0.04 })),
    motorbike: () => sampled('motorbike', 2, (t) => motorbike(t, Math.sin(cycle(t, 2)) * 0.1)),
  };
}

// ---------------------------------------------------------------- gestures

function gestureClips(): Record<string, () => THREE.AnimationClip> {
  const { idle } = HUMANOID_POSES;
  const wave = (tilt: number): HumanoidPose => ({
    ...idle,
    rightUpperArm: { aim: [-0.9, 0.05, 0.25] },
    rightLowerArm: { aim: [-0.1 + tilt, 1, 0.12] },
    rightHand: { aim: [tilt * 1.6, 1, 0.05] },
    head: { turn: [0, -0.05, 0.05] },
  });
  const salute: HumanoidPose = {
    ...idle,
    spine: { turn: [-0.04, 0, 0] },
    rightUpperArm: { aim: [-1, 0.05, 0.3] },
    rightLowerArm: { aim: [0.75, 0.75, 0.28] },
    rightHand: { aim: [0.8, 0.6, 0.05] },
  };
  const point: HumanoidPose = {
    ...idle,
    spine: { turn: [0.03, 0.15, 0] },
    rightUpperArm: { aim: [-0.12, 0.02, 1] },
    rightLowerArm: { aim: [0.02, 0.06, 1] },
    rightHand: { aim: [0.02, 0.06, 1] },
  };
  return {
    wave: () =>
      poseClip('wave', [[0, idle], [0.3, wave(-0.3)], [0.5, wave(0.3)], [0.7, wave(-0.3)], [0.9, wave(0.3)], [1.1, wave(-0.3)], [1.3, wave(0.2)], [1.65, idle]]),
    salute: () => poseClip('salute', [[0, idle], [0.25, salute], [1.1, salute], [1.4, idle]]),
    point: () => poseClip('point', [[0, idle], [0.25, point], [1.1, point], [1.45, idle]]),
    lie: () => heldFrame('lie', libraryClip('getUp'), 0, 2),
  };
}

// ---------------------------------------------------------------- mixing clips

/** three's types leave out `createInterpolant`. */
const interpolant = (track: THREE.KeyframeTrack) =>
  (track as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant();

/** All bones of a clip at a time (looping past its end). */
export function sampler(clip: THREE.AnimationClip) {
  const tracks = new Map(clip.tracks.map((track) => [track.name, interpolant(track)]));
  return (t: number) => {
    const at = t <= clip.duration ? t : t % clip.duration;
    const position = v3(Array.from(tracks.get('hips.position')!.evaluate(at)) as Vec);
    const rotations = {} as Record<HumanoidBone, THREE.Quaternion>;
    for (const bone of HUMANOID_BONES) {
      rotations[bone] = new THREE.Quaternion().fromArray(Array.from(tracks.get(`${bone}.quaternion`)!.evaluate(at))).normalize();
    }
    return { position, rotations };
  };
}

export function framesToClip(name: string, duration: number, frames: ReturnType<ReturnType<typeof sampler>>[]): THREE.AnimationClip {
  const times = frames.map((_, i) => (frames.length === 1 ? 0 : (i / (frames.length - 1)) * duration));
  return new THREE.AnimationClip(name, duration, [
    new THREE.VectorKeyframeTrack('hips.position', times, frames.flatMap((f) => f.position.toArray())),
    ...HUMANOID_BONES.map((bone) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, frames.flatMap((f) => f.rotations[bone].toArray()))),
  ]);
}

const heldFrame = (name: string, clip: THREE.AnimationClip, at: number, duration: number) => framesToClip(name, duration, [sampler(clip)(at)]);

const LEGS = new Set<HumanoidBone>(['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot']);

/**
 * Hips and legs from one clip, everything above from another, e.g. running
 * while aiming. The upper body keeps its own direction instead of swinging
 * with the hips, so a weapon stays on target. Runs for `lower`'s duration.
 */
export function layerClips(name: string, lower: THREE.AnimationClip, upper: THREE.AnimationClip): THREE.AnimationClip {
  const [legs, body] = [sampler(lower), sampler(upper)];
  const count = Math.max(1, Math.round(lower.duration * FPS));
  const frames = Array.from({ length: count + 1 }, (_, i) => {
    const t = (i / count) * lower.duration;
    const out = legs(t);
    // Stretch time so a whole number of upper loops fits and the clip still loops.
    const loops = Math.max(1, Math.round(lower.duration / upper.duration));
    const top = body(((i / count) * loops * upper.duration) % upper.duration);
    for (const bone of HUMANOID_BONES) if (!LEGS.has(bone)) out.rotations[bone] = top.rotations[bone];
    out.rotations.spine = out.rotations.hips.clone().invert().multiply(top.rotations.hips).multiply(top.rotations.spine);
    return out;
  });
  return framesToClip(name, lower.duration, frames);
}

/** Mixes: our name -> [legs, upper body]. */
const MIXES: Record<string, [string, string]> = {
  pistolWalk: ['walk', 'pistolAim'],
  pistolRun: ['run', 'pistolIdle'],
  pistolCrouch: ['crouch', 'pistolAim'],
  rifleWalk: ['walk', 'rifleAim'],
  rifleRun: ['run', 'rifleIdle'],
  rifleCrouch: ['crouch', 'rifleAim'],
  bowWalk: ['walk', 'bowIdle'],
  swordRun: ['run', 'swordIdle'],
  shieldWalk: ['walk', 'shieldIdle'],
};

/** Builders for every clip in this file, by name. `get` looks up any clip a mix is made of. */
export function actionClips(get: (name: string) => THREE.AnimationClip): Record<string, () => THREE.AnimationClip> {
  return {
    ...pistolClips(),
    ...rifleClips(),
    ...bowClips(),
    ...rideClips(),
    ...gestureClips(),
    ...Object.fromEntries(Object.entries(MIXES).map(([name, [legs, upper]]) => [name, () => layerClips(name, get(legs), get(upper))])),
  };
}

