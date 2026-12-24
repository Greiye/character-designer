/**
 * Retargets clips from Quaternius' Universal Animation Library 1 and 2
 * (Standard, CC0) onto the Humanoid's 17-bone rig and writes
 * src/content/humanoid/clips.data.ts.
 *
 *   node scripts/ual-to-clips.mjs path/to/UAL1_Standard.glb path/to/UAL2_Standard.glb
 *
 * The source files (8 MB each) aren't in the repository; the README says
 * where to get them. Both use the same skeleton: a T-pose facing +Z, Unreal
 * bone names.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';

const OUT = new URL('../src/content/humanoid/clips.data.ts', import.meta.url);

/** Our clip name -> [library, source clip, lift in meters]. The library swims below the ground; ours swims above it. */
const CLIPS = {
  // Moving
  walk: [1, 'Walk_Loop'],
  run: [1, 'Jog_Fwd_Loop'],
  sprint: [1, 'Sprint_Loop'],
  crouch: [1, 'Crouch_Idle_Loop'],
  crouchWalk: [1, 'Crouch_Fwd_Loop'],
  roll: [1, 'Roll'],
  slideStart: [2, 'Slide_Start'],
  slide: [2, 'Slide_Loop'],
  slideEnd: [2, 'Slide_Exit'],
  climbUp: [2, 'ClimbUp_1m'],
  push: [1, 'Push_Loop'],
  carry: [2, 'Walk_Carry_Loop'],
  jumpStart: [1, 'Jump_Start'],
  fall: [1, 'Jump_Loop'],
  land: [1, 'Jump_Land'],
  swim: [1, 'Swim_Fwd_Loop', 0.9],
  treadWater: [1, 'Swim_Idle_Loop', 0.9],
  // Sitting
  sitDown: [1, 'Sitting_Enter'],
  sit: [1, 'Sitting_Idle_Loop'],
  sitTalk: [1, 'Sitting_Talking_Loop'],
  standUp: [1, 'Sitting_Exit'],
  drive: [1, 'Driving_Loop'],
  // Pistol
  pistolIdle: [1, 'Pistol_Idle_Loop'],
  pistolAim: [1, 'Pistol_Aim_Neutral'],
  pistolAimUp: [1, 'Pistol_Aim_Up'],
  pistolAimDown: [1, 'Pistol_Aim_Down'],
  pistolShoot: [1, 'Pistol_Shoot'],
  pistolReload: [1, 'Pistol_Reload'],
  // Sword and shield
  swordIdle: [1, 'Sword_Idle'],
  swordAttack: [1, 'Sword_Attack'],
  swordCombo: [2, 'Sword_Regular_Combo'],
  swordHeavy: [2, 'Sword_Heavy_Combo'],
  swordDash: [2, 'Sword_Dash'],
  swordBlock: [2, 'Sword_Block'],
  shieldIdle: [2, 'Idle_Shield_Loop'],
  shieldBash: [2, 'Shield_OneShot'],
  shieldBreak: [2, 'Idle_Shield_Break'],
  // Unarmed, magic, damage
  jab: [1, 'Punch_Jab'],
  cross: [1, 'Punch_Cross'],
  hook: [2, 'Melee_Hook'],
  throw: [2, 'OverhandThrow'],
  castStart: [1, 'Spell_Simple_Enter'],
  cast: [1, 'Spell_Simple_Idle_Loop'],
  castShoot: [1, 'Spell_Simple_Shoot'],
  castEnd: [1, 'Spell_Simple_Exit'],
  hitBody: [1, 'Hit_Chest'],
  hitHead: [1, 'Hit_Head'],
  knockback: [2, 'Hit_Knockback'],
  death: [1, 'Death01'],
  getUp: [2, 'LayToIdle'],
  // Doing things
  interact: [1, 'Interact'],
  pickUp: [1, 'PickUp_Table'],
  openChest: [2, 'Chest_Open'],
  drink: [2, 'Consume'],
  repair: [1, 'Fixing_Kneeling'],
  chop: [2, 'TreeChopping_Loop'],
  plant: [2, 'Farm_PlantSeed'],
  harvest: [2, 'Farm_Harvest'],
  water: [2, 'Farm_Watering'],
  torch: [1, 'Idle_Torch_Loop'],
  lantern: [2, 'Idle_Lantern_Loop'],
  // Social
  dance: [1, 'Dance_Loop'],
  chat: [1, 'Idle_Talking_Loop'],
  phone: [2, 'Idle_TalkingPhone_Loop'],
  foldArms: [2, 'Idle_FoldArms_Loop'],
  yes: [2, 'Yes'],
  no: [2, 'Idle_No_Loop'],
  zombieIdle: [2, 'Zombie_Idle_Loop'],
  zombieWalk: [2, 'Zombie_Walk_Fwd_Loop'],
  zombieAttack: [2, 'Zombie_Scratch'],
};

/** Our bone -> [source bone, the source bone it points at (limbs only)]. Order matches HUMANOID_BONES. */
const BONES = {
  hips: ['pelvis'],
  spine: ['spine_01'],
  chest: ['spine_03'],
  neck: ['neck_01'],
  head: ['Head'],
  leftUpperArm: ['upperarm_l', 'lowerarm_l'],
  leftLowerArm: ['lowerarm_l', 'hand_l'],
  leftHand: ['hand_l', 'middle_01_l'],
  rightUpperArm: ['upperarm_r', 'lowerarm_r'],
  rightLowerArm: ['lowerarm_r', 'hand_r'],
  rightHand: ['hand_r', 'middle_01_r'],
  leftUpperLeg: ['thigh_l', 'calf_l'],
  leftLowerLeg: ['calf_l', 'foot_l'],
  leftFoot: ['foot_l', 'ball_l'],
  rightUpperLeg: ['thigh_r', 'calf_r'],
  rightLowerLeg: ['calf_r', 'foot_r'],
  rightFoot: ['foot_r', 'ball_r'],
};
const PARENT = {
  spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  leftUpperArm: 'chest', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightUpperArm: 'chest', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg',
};
/** Bind joints and tips in centimeters, as in src/content/humanoid/rig.ts (left side; the right is mirrored). */
const JOINTS = {
  hips: [0, 92, 0.5],
  UpperArm: [17.5, 141, -1.1], LowerArm: [41.8, 128.4, -1.6], Hand: [64.1, 114.2, -1.2], HandTip: [78.4, 102.9, -2],
  UpperLeg: [9.5, 90, 0.8], LowerLeg: [12.7, 50.8, 0.6], Foot: [16.3, 8.3, 0.1], FootTip: [15.9, 1.1, 16.2],
};
const NEXT = { UpperArm: 'LowerArm', LowerArm: 'Hand', Hand: 'HandTip', UpperLeg: 'LowerLeg', LowerLeg: 'Foot', Foot: 'FootTip' };
function bindDirection(bone) {
  const side = bone.startsWith('left') ? 1 : -1;
  const part = bone.replace(/^(left|right)/, '');
  const [a, b] = [JOINTS[part], JOINTS[NEXT[part]]];
  return new THREE.Vector3((b[0] - a[0]) * side, b[1] - a[1], b[2] - a[2]).normalize();
}
const OUR_LEG = Math.hypot(3.2, 39.2, 0.2) + Math.hypot(3.6, 42.5, 0.5);

const FPS = 30;
/** Keys are dropped while the interpolated pose stays this close to the source. */
const ANGLE_TOLERANCE = THREE.MathUtils.degToRad(0.6);
const POSITION_TOLERANCE = 0.0015;

const libraries = { 1: load(process.argv[2]), 2: load(process.argv[3]) };
const clips = {};
for (const [name, [library, source, lift]] of Object.entries(CLIPS)) clips[name] = retarget(libraries[library], source, lift);

// Layout per clip: frame numbers as one shared Uint16 stream, quaternions Int16 / 32767, positions Int16 / 10 mm.
const frames = [];
const values = [];
const index = {};
for (const [name, clip] of Object.entries(clips)) {
  const counts = [];
  for (const { times, data } of clip.tracks) {
    counts.push(times.length);
    frames.push(...times);
    values.push(...data);
  }
  index[name] = [clip.frames, ...counts];
}
const b64 = (typed) => Buffer.from(typed.buffer).toString('base64');
writeFileSync(
  OUT,
  `// Generated by scripts/ual-to-clips.mjs. Don't edit by hand.
// Source: Universal Animation Library 1 and 2 (Standard) by Quaternius, CC0 1.0, https://quaternius.com
export const CLIP_FPS = ${FPS};
/** Per clip: length in frames, then the key count of every track (hips position, then one rotation per bone). */
export const CLIP_INDEX: Record<string, number[]> = ${JSON.stringify(index).replace(/\],/g, '],\n  ').replace('{', '{\n  ').replace(/\}$/, ',\n}')};
/** Uint16 frame numbers of all keys, clip by clip, track by track. */
export const CLIP_FRAMES = '${b64(new Uint16Array(frames))}';
/** Int16: positions x, y, z in 0.1 mm; rotations x, y, z, w / 32767. */
export const CLIP_VALUES = '${b64(new Int16Array(values))}';
`,
);
console.log(`Wrote ${Object.keys(clips).length} clips, ${frames.length} keys, ${((frames.length * 2 + values.length * 2) / 1024).toFixed(0)} KB raw`);

/** The parts of a GLB this needs: node tree and animation samplers. */
function load(path) {
  if (!path) throw new Error('Usage: node scripts/ual-to-clips.mjs UAL1_Standard.glb UAL2_Standard.glb');
  const file = readFileSync(path);
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
  const bin = file.subarray(20 + jsonLength + 8);
  const read = (i) => {
    const accessor = json.accessors[i];
    if (accessor.componentType !== 5126) throw new Error('Only float samplers');
    const view = json.bufferViews[accessor.bufferView];
    const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
    const start = bin.byteOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return new Float32Array(file.buffer.slice(start, start + accessor.count * size * 4));
  };
  const nodes = json.nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  const root = byName.Armature;
  root.updateMatrixWorld(true);
  const position = (name) => byName[name].getWorldPosition(new THREE.Vector3());
  const rest = {};
  for (const [bone, [source, tip]] of Object.entries(BONES)) {
    const inverse = byName[source].getWorldQuaternion(new THREE.Quaternion()).invert();
    // Limbs: first turn our bind direction onto the source's, then follow the source bone.
    const align = tip
      ? new THREE.Quaternion().setFromUnitVectors(bindDirection(bone), position(tip).sub(position(source)).normalize())
      : new THREE.Quaternion();
    rest[bone] = inverse.multiply(align);
  }
  const leg = position('thigh_l').distanceTo(position('calf_l')) + position('calf_l').distanceTo(position('foot_l'));
  return { json, nodes, byName, root, read, rest, scale: OUR_LEG / 100 / leg, pelvis: position('pelvis') };
}

function retarget(library, source, lift = 0) {
  const { json, nodes, byName, root, read, rest, scale, pelvis } = library;
  const animation = json.animations.find((a) => a.name === source);
  if (!animation) throw new Error(`No clip ${source}`);
  const channels = animation.channels
    .filter((c) => c.target.path !== 'scale')
    .map((c) => {
      const sampler = animation.samplers[c.sampler];
      const rotation = c.target.path === 'rotation';
      const Track = rotation ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      const track = new Track('x.y', read(sampler.input), read(sampler.output));
      const target = nodes[c.target.node];
      return { at: track.createInterpolant(), to: rotation ? target.quaternion : target.position, end: track.times.at(-1) };
    });
  const length = Math.max(...channels.map((c) => c.end));
  const count = Math.max(1, Math.round(length * FPS));
  const rotations = Object.fromEntries(Object.keys(BONES).map((b) => [b, []]));
  const positions = [];
  for (let f = 0; f <= count; f++) {
    for (const c of channels) c.to.fromArray(c.at.evaluate(Math.min(length, (f / count) * length)));
    root.updateMatrixWorld(true);
    const world = {};
    for (const [bone, [from]] of Object.entries(BONES)) {
      world[bone] = byName[from].getWorldQuaternion(new THREE.Quaternion()).multiply(rest[bone]);
      const local = PARENT[bone] ? world[PARENT[bone]].clone().invert().multiply(world[bone]) : world[bone].clone();
      const previous = rotations[bone].at(-1);
      if (previous && previous.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      rotations[bone].push(local.normalize());
    }
    const hips = byName.pelvis.getWorldPosition(new THREE.Vector3()).sub(pelvis).multiplyScalar(scale);
    hips.y += lift;
    positions.push(hips.add(new THREE.Vector3(...JOINTS.hips).multiplyScalar(0.01)));
  }
  const tracks = [
    reduce(positions, (a, b, t) => a.clone().lerp(b, t), (a, b) => a.distanceTo(b), POSITION_TOLERANCE, (p) => p.toArray().map((v) => Math.round(v * 10000))),
    ...Object.values(rotations).map((r) =>
      reduce(r, (a, b, t) => a.clone().slerp(b, t), (a, b) => a.angleTo(b), ANGLE_TOLERANCE, (q) => q.toArray().map((v) => Math.round(v * 32767))),
    ),
  ];
  return { frames: count, tracks };
}

/** Keeps the fewest keys (greedy) whose interpolation stays within `tolerance` of every sample. */
function reduce(samples, mix, distance, tolerance, pack) {
  const keep = [0];
  const last = samples.length - 1;
  while (keep.at(-1) < last) {
    const from = keep.at(-1);
    let to = from + 1;
    const fits = (end) => {
      for (let i = from + 1; i < end; i++) {
        if (distance(mix(samples[from], samples[end], (i - from) / (end - from)), samples[i]) > tolerance) return false;
      }
      return true;
    };
    while (to < last && fits(to + 1)) to++;
    keep.push(to);
  }
  if (keep.length === 2 && distance(samples[0], samples[last]) < tolerance / 4) keep.pop();
  return { times: keep, data: keep.flatMap((i) => pack(samples[i])) };
}
