/**
 * Retargets clips from Quaternius' animation packs (CC0) onto the Humanoid's
 * 17-bone rig.
 *
 *   node scripts/ual-to-clips.mjs UAL1_Standard.glb UAL2_Standard.glb
 *     writes src/content/humanoid/clips.data.ts (needs the 2025 release of UAL 2:
 *     later ones leave out some of its clips)
 *   node scripts/ual-to-clips.mjs --more UAL1_Standard.glb UAL2_Standard.glb "RPG Characters/FBX" "Animated Characters/FBX"
 *     writes src/content/humanoid/clips2.data.ts
 *
 * The source files aren't in the repository; the README says where to get
 * them. The two libraries use the same skeleton: a T-pose facing +Z, Unreal
 * bone names. The character packs have a simpler one.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const more = process.argv[2] === '--more';
const paths = process.argv.slice(more ? 3 : 2);
const OUT = new URL(`../src/content/humanoid/${more ? 'clips2' : 'clips'}.data.ts`, import.meta.url);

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

/** The second set. Character pack clips are [pack folder: 3 or 4, 'Model/Clip']; `still` keeps the hips over the spot. */
const MORE = {
  lookAround: [1, 'Idle_Loop'],
  stroll: [1, 'Walk_Formal_Loop'],
  guard: [1, 'Punch_Enter'],
  ninjaJump: [2, 'NinjaJump_Start'],
  ninjaFall: [2, 'NinjaJump_Idle_Loop'],
  ninjaLand: [2, 'NinjaJump_Land'],
  leanRail: [2, 'Idle_Rail_Loop'],
  callOut: [2, 'Idle_Rail_Call'],
  shieldDash: [2, 'Shield_Dash_RM', { still: true }],
  swordSlashA: [2, 'Sword_Regular_A', { still: true }],
  swordSlashB: [2, 'Sword_Regular_B', { still: true }],
  swordSpin: [2, 'Sword_Regular_C', { still: true }],
  daggerSlash: [3, 'Rogue/Dagger_Attack'],
  daggerStab: [3, 'Rogue/Dagger_Attack2'],
  staffIdle: [3, 'Cleric/Idle_Weapon'],
  staffAttack: [3, 'Cleric/Staff_Attack'],
  staffRun: [3, 'Cleric/Run_Weapon'],
  spellRaise: [3, 'Cleric/Spell1'],
  spellBlast: [3, 'Cleric/Spell2'],
  fightIdle: [3, 'Monk/Idle_Attacking'],
  strike: [3, 'Monk/Attack'],
  strikeDouble: [3, 'Monk/Attack2'],
  victory: [4, 'BaseCharacter/Victory'],
  defeat: [4, 'BaseCharacter/Defeat'],
};

/** Our bone -> [source bone, the source bone it points at (limbs only)]. Order matches HUMANOID_BONES. */
const LIBRARY_BONES = {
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
/** The same for the Blender-named library 1 in the Godot folder of OpenGameArt's download. */
const BLENDER_BONES = Object.fromEntries(
  Object.entries(LIBRARY_BONES).map(([bone, names]) => [bone, names.map((n) => {
    const own = { pelvis: 'hips', spine_01: 'spine.001', spine_03: 'spine.003', neck_01: 'neck', Head: 'head', hand: 'hand', middle_01: 'f_middle.01', upperarm: 'upper_arm', lowerarm: 'forearm', thigh: 'thigh', calf: 'shin', foot: 'foot', ball: 'toe' };
    const [, part, side] = n.match(/^(.*?)(?:_([lr]))?$/);
    return `DEF-${own[part]}${side ? `.${side.toUpperCase()}` : ''}`;
  })]),
);
/** The same for the character packs. Their hands and feet end in a tip bone. */
const CHARACTER_BONES = {
  hips: ['Hips'], spine: ['Abdomen'], chest: ['Torso'], neck: ['Neck'], head: ['Head'],
  leftUpperArm: ['UpperArmL', 'LowerArmL'], leftLowerArm: ['LowerArmL', 'FistL'], leftHand: ['FistL', 'Fist1L', 'FistL_end'],
  rightUpperArm: ['UpperArmR', 'LowerArmR'], rightLowerArm: ['LowerArmR', 'FistR'], rightHand: ['FistR', 'Fist1R', 'FistR_end'],
  leftUpperLeg: ['UpperLegL', 'LowerLegL'], leftLowerLeg: ['LowerLegL', 'LowerLegL_end'], leftFoot: ['FootL', 'FootL_end'],
  rightUpperLeg: ['UpperLegR', 'LowerLegR'], rightLowerLeg: ['LowerLegR', 'LowerLegR_end'], rightFoot: ['FootR', 'FootR_end'],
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

const models = new Map();
/** A library, or the model of a character pack that has the clip. */
function sourceOf(library, clip) {
  const path = paths[library - 1];
  if (!path) throw new Error('Usage: see the top of this file');
  const [model, name] = library > 2 ? clip.split('/') : ['', clip];
  const key = `${library}/${model}`;
  if (!models.has(key)) models.set(key, library > 2 ? loadCharacter(join(path, `${model}.fbx`)) : loadLibrary(path));
  return [models.get(key), name];
}

const clips = {};
for (const [name, [library, clip, options]] of Object.entries(more ? MORE : CLIPS)) {
  clips[name] = retarget(...sourceOf(library, clip), typeof options === 'object' ? options : { lift: options });
}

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
// Source: ${more ? 'Universal Animation Library 1 and 2 (Standard), Ultimate Animated Character Pack and RPG Characters' : 'Universal Animation Library 1 and 2 (Standard)'} by Quaternius, CC0 1.0, https://quaternius.com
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
function loadLibrary(path) {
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
  const animations = json.animations.map((animation) => ({
    name: animation.name,
    channels: animation.channels
      .filter((c) => c.target.path !== 'scale')
      .map((c) => {
        const sampler = animation.samplers[c.sampler];
        return { target: nodes[c.target.node], path: c.target.path, times: read(sampler.input), values: read(sampler.output) };
      }),
  }));
  return prepare(byName.Armature ?? byName.Rig, byName, animations, byName.pelvis ? LIBRARY_BONES : BLENDER_BONES);
}

/** A character pack's FBX, with its clips. */
function loadCharacter(path) {
  if (!existsSync(path)) throw new Error(`No ${path}`);
  // The loader wants a page for textures, which this doesn't need.
  globalThis.window ??= globalThis;
  globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
  const file = readFileSync(path);
  const root = new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
  const byName = {};
  // The rest pose is stored in Blender's axes (Z up) and hundredths; the clips bring their own.
  const placed = [];
  root.traverse((o) => placed.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  root.traverse((o) => {
    if (o.isSkinnedMesh) o.skeleton.pose();
  });
  const upright = new THREE.Group();
  upright.rotation.x = Math.PI / 2;
  upright.scale.setScalar(0.01);
  upright.add(root);
  root.traverse((o) => (byName[o.name] ??= o));
  const animations = root.animations.map((clip) => ({
    name: clip.name.replace(/^.*\|/, ''),
    channels: clip.tracks
      .map((t) => ({ target: byName[t.name.split('.')[0]], path: t.name.split('.')[1], times: t.times, values: t.values }))
      .filter((c) => c.target && (c.path === 'quaternion' || c.path === 'position')),
  }));
  const source = prepare(root, byName, animations, CHARACTER_BONES);
  upright.remove(root);
  for (const [o, position, quaternion, scale] of placed) {
    o.position.copy(position);
    o.quaternion.copy(quaternion);
    o.scale.copy(scale);
  }
  return source;
}

/** Measures a source skeleton in its rest pose. */
function prepare(root, byName, animations, bones) {
  root.updateWorldMatrix(true, true);
  const position = (name) => byName[name].getWorldPosition(new THREE.Vector3());
  const rest = {};
  for (const [bone, [source, ...tips]] of Object.entries(bones)) {
    const tip = tips.find((name) => byName[name]);
    const inverse = byName[source].getWorldQuaternion(new THREE.Quaternion()).invert();
    // Limbs: first turn our bind direction onto the source's, then follow the source bone.
    const align = tip
      ? new THREE.Quaternion().setFromUnitVectors(bindDirection(bone), position(tip).sub(position(source)).normalize())
      : new THREE.Quaternion();
    rest[bone] = inverse.multiply(align);
  }
  const [thigh, calf, foot] = [bones.leftUpperLeg[0], ...bones.leftLowerLeg].map(position);
  const leg = thigh.distanceTo(calf) + calf.distanceTo(foot);
  return { animations, byName, root, rest, bones, scale: OUR_LEG / 100 / leg, pelvis: position(bones.hips[0]) };
}

function retarget(library, source, { lift = 0, still = false } = {}) {
  const { animations, byName, root, rest, bones, scale, pelvis } = library;
  const animation = animations.find((a) => a.name === source);
  if (!animation) throw new Error(`No clip ${source}, only ${animations.map((a) => a.name).join(', ')}`);
  const channels = animation.channels.map(({ target, path, times, values }) => {
    const rotation = path === 'rotation' || path === 'quaternion';
    const Track = rotation ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    const track = new Track('x.y', times, values);
    return { at: track.createInterpolant(), to: rotation ? target.quaternion : target.position, end: track.times.at(-1) };
  });
  const length = Math.max(...channels.map((c) => c.end));
  const count = Math.max(1, Math.round(length * FPS));
  const rotations = Object.fromEntries(Object.keys(bones).map((b) => [b, []]));
  const positions = [];
  for (let f = 0; f <= count; f++) {
    for (const c of channels) c.to.fromArray(c.at.evaluate(Math.min(length, (f / count) * length)));
    root.updateMatrixWorld(true);
    const world = {};
    for (const [bone, [from]] of Object.entries(bones)) {
      world[bone] = byName[from].getWorldQuaternion(new THREE.Quaternion()).multiply(rest[bone]);
      const local = PARENT[bone] ? world[PARENT[bone]].clone().invert().multiply(world[bone]) : world[bone].clone();
      const previous = rotations[bone].at(-1);
      if (previous && previous.dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      rotations[bone].push(local.normalize());
    }
    const hips = byName[bones.hips[0]].getWorldPosition(new THREE.Vector3()).sub(pelvis).multiplyScalar(scale);
    hips.y += lift;
    positions.push(hips.add(new THREE.Vector3(...JOINTS.hips).multiplyScalar(0.01)));
  }
  // On the spot: the hips stay over the character's own place.
  if (still) {
    for (const p of positions) {
      p.x = JOINTS.hips[0] / 100;
      p.z = JOINTS.hips[2] / 100;
    }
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
