import type { PoseDef } from '../../core/pose';

const group = (name: string, poses: Record<string, string>): PoseDef[] => Object.entries(poses).map(([id, label]) => ({ id, label, group: name }));

/** Poses a character can be saved in. The ids are clips of the 3D looks (`HUMANOID_ANIMATIONS`). */
export const PLACEHOLDER_POSES: PoseDef[] = [
  ...group('Standing', {
    poseHips: 'Hand on hip',
    poseHero: 'Heroic',
    foldArms: 'Arms folded',
    poseThink: 'Thinking',
    poseRelax: 'Hands behind head',
    lookAround: 'Looking around',
    leanRail: 'Leaning on a rail',
    phone: 'On the phone',
  }),
  ...group('Gestures', {
    poseWave: 'Waving',
    poseSalute: 'Saluting',
    posePoint: 'Pointing',
    poseCheer: 'Arms up',
    poseLeap: 'Leaping',
    dance: 'Dancing',
  }),
  ...group('Down low', {
    sit: 'On a chair',
    poseGround: 'On the ground',
    poseKneel: 'Kneeling',
    crouch: 'Crouching',
    lie: 'Lying down',
  }),
  ...group('Combat', {
    fightIdle: 'Fists up',
    posePunch: 'Punching',
    swordIdle: 'Sword',
    shieldIdle: 'Sword and shield',
    staffIdle: 'Staff',
    pistolAim: 'Pistol',
    rifleIdle: 'Rifle',
    bowAim: 'Bow',
    cast: 'Casting',
  }),
  ...group('Travel', {
    torch: 'With a torch',
    lantern: 'With a lantern',
    ride: 'On a horse',
    motorbike: 'On a motorbike',
  }),
];
