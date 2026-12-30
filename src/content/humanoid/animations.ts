/**
 * Every clip the Humanoid can play, with what a game or a menu needs to know
 * about it: whether it loops, what follows it, what it holds or sits on.
 */
import type * as THREE from 'three';
import type { AnimationInfo } from '../../renderers/three/types';
import { actionClips } from './actions';
import { POSE_CLIPS, poseClips } from './poses';
import { LIBRARY_CLIPS, libraryClip } from './library';
import { humanoidClips, humanoidJoints } from './rig';

/** Props that both hands hold on to. */
const TWO_HANDED = new Set(['pistol', 'rifle', 'bow', 'carSeat', 'horse', 'motorbike']);

const loop = (label: string, more: Partial<AnimationInfo> = {}): AnimationInfo => ({ label, group: '', loop: true, ...more });
const once = (label: string, more: Partial<AnimationInfo> = {}): AnimationInfo => ({ label, group: '', ...more });
const group = (name: string, clips: Record<string, AnimationInfo>, props?: string[]): Record<string, AnimationInfo> =>
  Object.fromEntries(
    Object.entries(clips).map(([key, clip]) => {
      const shown = clip.props ?? props;
      const placedHands = shown?.some((p) => TWO_HANDED.has(p));
      return [key, { ...clip, group: name, ...(shown ? { props: shown } : {}), ...(placedHands ? { placedHands } : {}) }];
    }),
  );

export const HUMANOID_ANIMATIONS: Record<string, AnimationInfo> = {
  ...group('Basics', {
    idle: loop('Idle'),
    lookAround: loop('Look around'),
    talk: once('Talk'),
    jump: once('Jump'),
    attack: once('Attack'),
    hit: once('Hit'),
    cheer: once('Cheer'),
    tPose: loop('T-pose'),
    aPose: loop('A-pose'),
  }),
  ...group('Move', {
    walk: loop('Walk'),
    stroll: loop('Stroll'),
    run: loop('Run'),
    sprint: loop('Sprint'),
    crouch: loop('Crouch'),
    crouchWalk: loop('Crouch walk'),
    roll: once('Roll'),
    slideStart: once('Slide', { next: 'slide' }),
    slide: loop('Slide (loop)'),
    slideEnd: once('Slide end'),
    jumpStart: once('Take off', { next: 'fall' }),
    fall: loop('Fall'),
    land: once('Land'),
    climbUp: once('Climb up'),
    ninjaJump: once('Ninja jump', { next: 'ninjaFall' }),
    ninjaFall: loop('Ninja jump (loop)'),
    ninjaLand: once('Ninja land'),
    push: loop('Push'),
    carry: loop('Carry'),
    swim: loop('Swim'),
    treadWater: loop('Tread water'),
  }),
  ...group('Pistol', {
    pistolIdle: loop('Idle'),
    pistolAim: loop('Aim'),
    pistolAimUp: loop('Aim up'),
    pistolAimDown: loop('Aim down'),
    pistolShoot: once('Shoot', { next: 'pistolIdle' }),
    pistolReload: once('Reload', { next: 'pistolIdle' }),
    pistolWalk: loop('Walk'),
    pistolRun: loop('Run'),
    pistolCrouch: loop('Crouch'),
  }, ['pistol']),
  ...group('Rifle', {
    rifleIdle: loop('Ready'),
    rifleAim: loop('Aim'),
    rifleShoot: once('Shoot', { next: 'rifleAim' }),
    rifleBurst: loop('Auto fire'),
    rifleReload: once('Reload', { next: 'rifleAim' }),
    rifleWalk: loop('Walk'),
    rifleRun: loop('Run'),
    rifleCrouch: loop('Crouch'),
  }, ['rifle']),
  ...group('Bow', {
    bowIdle: loop('Ready'),
    bowDraw: once('Draw', { next: 'bowAim' }),
    bowAim: loop('Aim'),
    bowShoot: once('Shoot', { next: 'bowIdle' }),
    bowWalk: loop('Walk'),
  }, ['bow']),
  ...group('Sword', {
    swordIdle: loop('Idle'),
    swordAttack: once('Attack', { next: 'swordIdle' }),
    swordCombo: once('Combo', { next: 'swordIdle' }),
    swordHeavy: once('Heavy combo', { next: 'swordIdle' }),
    swordSlashA: once('Slash 1', { next: 'swordIdle' }),
    swordSlashB: once('Slash 2', { next: 'swordIdle' }),
    swordSpin: once('Slash 3', { next: 'swordIdle' }),
    swordDash: once('Dash', { next: 'swordIdle' }),
    swordBlock: once('Block', { next: 'swordIdle' }),
    swordRun: loop('Run'),
    shieldIdle: loop('Shield idle', { props: ['sword', 'shield'] }),
    shieldBash: once('Shield bash', { props: ['sword', 'shield'], next: 'shieldIdle' }),
    shieldBreak: once('Shield break', { props: ['sword', 'shield'], next: 'shieldIdle' }),
    shieldDash: once('Shield dash', { props: ['sword', 'shield'], next: 'shieldIdle' }),
    shieldWalk: loop('Shield walk', { props: ['sword', 'shield'] }),
  }, ['sword']),
  ...group('Dagger & staff', {
    daggerSlash: once('Dagger slash', { props: ['dagger'] }),
    daggerStab: once('Dagger stab', { props: ['dagger'] }),
    staffIdle: loop('Staff ready', { props: ['staff'] }),
    staffAttack: once('Staff attack', { props: ['staff'], next: 'staffIdle' }),
    staffRun: loop('Staff run', { props: ['staff'] }),
    spellRaise: once('Raise spell', { props: ['staff'], next: 'staffIdle' }),
    spellBlast: once('Blast spell', { props: ['staff'], next: 'staffIdle' }),
  }),
  ...group('Fight', {
    guard: once('Guard up', { next: 'fightIdle' }),
    fightIdle: loop('Fighting stance'),
    strike: once('Strike', { next: 'fightIdle' }),
    strikeDouble: once('Strike 2', { next: 'fightIdle' }),
    jab: once('Jab'),
    cross: once('Cross'),
    hook: once('Hook'),
    throw: once('Throw'),
    castStart: once('Cast', { next: 'cast' }),
    cast: loop('Cast (loop)'),
    castShoot: once('Cast shoot', { next: 'cast' }),
    castEnd: once('Cast end'),
    hitBody: once('Hit body'),
    hitHead: once('Hit head'),
    knockback: once('Knockback', { hold: true }),
    death: once('Death', { hold: true }),
    getUp: once('Get up'),
  }),
  ...group('Sit & ride', {
    sitDown: once('Sit down', { props: ['chair'], next: 'sit' }),
    sit: loop('Sit', { props: ['chair'] }),
    sitTalk: loop('Sit and talk', { props: ['chair'] }),
    standUp: once('Stand up', { props: ['chair'] }),
    drive: loop('Drive', { props: ['carSeat'] }),
    ride: loop('Horse', { props: ['horse'] }),
    rideTrot: loop('Horse trot', { props: ['horse'] }),
    rideGallop: loop('Horse gallop', { props: ['horse'] }),
    motorbike: loop('Motorbike', { props: ['motorbike'] }),
    lie: loop('Lie down'),
  }),
  ...group('Do', {
    interact: once('Interact'),
    pickUp: once('Pick up'),
    openChest: once('Open chest'),
    drink: once('Drink'),
    repair: once('Repair'),
    chop: loop('Chop', { props: ['axe'] }),
    plant: once('Plant'),
    harvest: once('Harvest'),
    water: once('Water plants'),
    torch: loop('Hold torch', { props: ['torch'] }),
    lantern: loop('Hold lantern', { props: ['lantern'] }),
  }),
  ...group('Social', {
    wave: once('Wave'),
    salute: once('Salute'),
    point: once('Point'),
    dance: loop('Dance'),
    victory: once('Victory'),
    defeat: once('Defeat'),
    leanRail: loop('Lean on rail'),
    callOut: once('Call out', { next: 'leanRail' }),
    chat: loop('Chat'),
    phone: loop('Phone'),
    foldArms: loop('Fold arms'),
    yes: once('Yes'),
    no: loop('No'),
    zombieIdle: loop('Zombie idle'),
    zombieWalk: loop('Zombie walk'),
    zombieAttack: once('Zombie attack'),
  }),
  ...group('Poses', Object.fromEntries(Object.entries(POSE_CLIPS).map(([name, { label, props }]) => [name, loop(label, props ? { props } : {})]))),
};

const joints = humanoidJoints((x, y, z) => [x, y, z]);
/** Shoulders of the average body, which the clips were made on. */
export const HUMANOID_CLIP_SHOULDERS = {
  left: joints.leftUpperArm.clone().sub(joints.chest).toArray(),
  right: joints.rightUpperArm.clone().sub(joints.chest).toArray(),
};

type ClipSet = Record<string, THREE.AnimationClip>;
/** Clips from files, and every set of clips in use, each with how it fits a Humanoid clip to its body. */
const added = new Map<string, THREE.AnimationClip>();
const sets = new Set<{ clips: WeakRef<ClipSet>; fit(clip: THREE.AnimationClip): THREE.AnimationClip }>();

function include(clips: ClipSet, name: string, clip: THREE.AnimationClip, fit: (clip: THREE.AnimationClip) => THREE.AnimationClip): void {
  let fitted: THREE.AnimationClip | undefined;
  Object.defineProperty(clips, name, { enumerable: true, configurable: true, get: () => (fitted ??= fit(clip)) });
}

/** Keeps a set of clips up to date with `addAnimation`. */
export function followAdded(clips: ClipSet, fit: (clip: THREE.AnimationClip) => THREE.AnimationClip): void {
  for (const [name, clip] of added) include(clips, name, clip, fit);
  for (const set of sets) if (!set.clips.deref()) sets.delete(set);
  sets.add({ clips: new WeakRef(clips), fit });
}

/**
 * Adds a clip for the Humanoid's bones (see `readMixamo`) to every 3D look,
 * imported models and the sprites, until the page closes. It can't take the
 * name of one that ships.
 */
export function addAnimation(name: string, clip: THREE.AnimationClip, info: AnimationInfo): void {
  if (Object.hasOwn(HUMANOID_ANIMATIONS, name) && !added.has(name)) throw new Error(`There is already an animation "${name}"`);
  added.set(name, clip);
  HUMANOID_ANIMATIONS[name] = info;
  for (const { clips, fit } of sets) {
    const set = clips.deref();
    if (set) include(set, name, clip, fit);
  }
}

/** All clips by name. Each is decoded or built the first time it is asked for. */
export function humanoidAnimations(): Record<string, THREE.AnimationClip> {
  const basics = humanoidClips();
  const built = new Map<string, THREE.AnimationClip>(Object.entries(basics));
  const get = (name: string): THREE.AnimationClip => {
    let clip = built.get(name);
    if (!clip) {
      clip = actions[name]?.() ?? libraryClip(name);
      built.set(name, clip);
    }
    return clip;
  };
  const actions = { ...actionClips(get), ...poseClips(get) };
  const out: Record<string, THREE.AnimationClip> = {};
  for (const name of [...built.keys(), ...LIBRARY_CLIPS, ...Object.keys(actions)]) {
    Object.defineProperty(out, name, { enumerable: true, configurable: true, get: () => get(name) });
  }
  followAdded(out, (clip) => clip);
  return out;
}
