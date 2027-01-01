/**
 * Body types: male or female, each in several builds, plus the proportion
 * sliders on top. A build is one of the modeled bodies with multipliers, so
 * every look gets it from the same numbers (`../humanoid/physique`).
 */
import type { CharacterData, PartDef, PartGroupDef } from '../../core';

export type BodySex = 'male' | 'female';

/** Multipliers on a modeled body; 1 leaves it as it is. Widths and thicknesses are across the bone. */
export interface Physique {
  /** Shoulders and ribs, waist, hips: [side to side, front to back]. */
  chest: readonly [number, number];
  waist: readonly [number, number];
  hips: readonly [number, number];
  neck: number;
  arm: number;
  leg: number;
  armLength: number;
  legLength: number;
}

export interface Build {
  label: string;
  sex: BodySex;
  /** The modeled body it starts from. */
  base: string;
  /** Another modeled body of the same sex mixed in, 0 to 1. */
  blend?: readonly [id: string, amount: number];
  physique?: Partial<Physique>;
  /** Scale of the whole figure, head too: longer legs on a smaller figure make the head and torso shorter by comparison. */
  height?: number;
}

/** Ids from before there were two sexes (`body.slim`, `body.female`...) keep their shape, so saved characters do too. */
export const BUILDS: Record<string, Build> = {
  'body.slim': { label: 'Slim', sex: 'male', base: 'body.slim' },
  'body.average': { label: 'Average', sex: 'male', base: 'body.average' },
  'body.athletic': { label: 'Athletic', sex: 'male', base: 'body.average', blend: ['body.broad', 0.5], physique: { chest: [1.03, 1], waist: [0.94, 0.95], hips: [0.97, 0.98] } },
  'body.broad': { label: 'Broad', sex: 'male', base: 'body.broad' },
  'body.heavy': { label: 'Heavy', sex: 'male', base: 'body.average', blend: ['body.broad', 0.4], physique: { chest: [1.08, 1.14], waist: [1.34, 1.48], hips: [1.16, 1.2], neck: 1.12, arm: 1.14, leg: 1.16 } },

  'body.female-slim': { label: 'Slim', sex: 'female', base: 'body.female', physique: { chest: [0.93, 0.92], waist: [0.92, 0.92], hips: [0.91, 0.91], neck: 0.95, arm: 0.88, leg: 0.88 } },
  'body.female': { label: 'Average', sex: 'female', base: 'body.female' },
  'body.female-athletic': { label: 'Athletic', sex: 'female', base: 'body.female', physique: { chest: [1.07, 1.01], waist: [1.02, 1.02], hips: [0.98, 1], neck: 1.05, arm: 1.12, leg: 1.07 } },
  'body.female-broad': { label: 'Broad', sex: 'female', base: 'body.female', physique: { chest: [1.13, 1.07], waist: [1.15, 1.12], hips: [1.1, 1.07], neck: 1.08, arm: 1.16, leg: 1.12 } },
  'body.female-heavy': { label: 'Heavy', sex: 'female', base: 'body.female', physique: { chest: [1.14, 1.15], waist: [1.4, 1.48], hips: [1.18, 1.18], neck: 1.12, arm: 1.24, leg: 1.2 } },
  // Measured on two figures Mike picked: joint to joint lengths, and widths and depths of the torso and limbs.
  'body.female-hourglass': { label: 'Hourglass', sex: 'female', base: 'body.female', height: 0.925, physique: { chest: [1.03, 0.92], waist: [0.95, 0.83], hips: [0.92, 1], arm: 0.87, leg: 0.86, armLength: 0.92, legLength: 1.16 } },
  // The same way, on the swimmer that Mike picked for women: full hips and bust, a narrow waist, strong thighs and arms, shorter legs.
  'body.female-swimmer': { label: 'Swimmer', sex: 'female', base: 'body.female', height: 1.03, physique: { chest: [1.12, 1.11], waist: [0.89, 0.94], hips: [1.14, 1.05], arm: 1.13, leg: 0.97, armLength: 0.95, legLength: 0.93 } },
  'body.female-kori': { label: 'Kori', sex: 'female', base: 'body.female', physique: { chest: [0.98, 0.9], waist: [0.89, 0.83], hips: [0.82, 0.84], neck: 0.88, arm: 0.88, leg: 0.85, armLength: 0.96, legLength: 0.985 } },
};

export const DEFAULT_BODY = 'body.average';

/** New characters start as the average man; switched to female they get Mike's preferred proportions. */
export const BODY_GROUPS: PartGroupDef[] = [{ id: 'male', label: 'Male' }, { id: 'female', label: 'Female', preferred: 'body.female-swimmer' }];
export const BODY_PARTS: PartDef[] = Object.entries(BUILDS).map(([id, { label, sex }]) => ({ id, slot: 'body', label, group: sex }));

type Parts = CharacterData['parts'];

export const buildOf = (body: string | null | undefined): Build => BUILDS[body ?? ''] ?? BUILDS[DEFAULT_BODY]!;
export const isFemale = (parts: Parts): boolean => buildOf(parts.body).sex === 'female';

/** What each proportion slider does at 1, as a share; -1 does the opposite. */
const REACH = { height: 0.12, shoulders: 0.16, waist: 0.2, hips: 0.17, armLength: 0.13, legLength: 0.14, armSize: 0.28, legSize: 0.22 };

type Shaped = Pick<CharacterData, 'parts' | 'shape'>;
const slide = (c: Shaped, id: keyof typeof REACH): number => 1 + REACH[id] * Math.min(1, Math.max(-1, c.shape?.[id] ?? 0));

/** Scale of the whole figure by its build and the height slider. */
export const heightOf = (character: Shaped): number => (buildOf(character.parts.body).height ?? 1) * slide(character, 'height');

/** Build and sliders together. Height is not part of it: it scales the finished figure. */
export function physiqueOf(character: Shaped): Physique {
  const own = buildOf(character.parts.body).physique ?? {};
  /** Depth follows width, but less. */
  const wide = ([w, d]: readonly [number, number], k: number): [number, number] => [w * k, d * (1 + (k - 1) * 0.55)];
  return {
    chest: wide(own.chest ?? [1, 1], slide(character, 'shoulders')),
    waist: wide(own.waist ?? [1, 1], slide(character, 'waist')),
    hips: wide(own.hips ?? [1, 1], slide(character, 'hips')),
    neck: own.neck ?? 1,
    arm: (own.arm ?? 1) * slide(character, 'armSize'),
    leg: (own.leg ?? 1) * slide(character, 'legSize'),
    armLength: (own.armLength ?? 1) * slide(character, 'armLength'),
    legLength: (own.legLength ?? 1) * slide(character, 'legLength'),
  };
}

/** Changes when the body's shape does, for packs that build a new body then. */
export const bodyKey = (character: Shaped): string =>
  [buildOf(character.parts.body) === BUILDS[DEFAULT_BODY] ? DEFAULT_BODY : character.parts.body, ...(Object.keys(REACH) as (keyof typeof REACH)[]).filter((id) => id !== 'height').map((id) => slide(character, id).toFixed(4))].join();
