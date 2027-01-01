/**
 * What each race looks like, shared by every 3D look: size, head, ears, face
 * shape, and extra pieces (horns, tusks, cat ears, tails). The looks draw
 * these in their own style; the registry has the names and skin tones.
 */
import { heightOf } from './bodies';
import type { CharacterData, ShapeData } from '../../core';

type Vec3 = [number, number, number];

/** A tapered horn, tusk, ear or tail along a path. */
export interface RacePiece {
  /**
   * `head`: x in half head widths, y from 0 at the eyes to 1 at the top of
   * the skull, z in half head depths from its middle. `hips`: centimeters
   * from the hip joint.
   */
  on: 'head' | 'hips';
  /** Also mirrored on the right. */
  both?: boolean;
  /** Left out under a hat that covers the top of the head. */
  top?: boolean;
  /** At the mouth: a mask covers it. */
  mouth?: boolean;
  /** Stops along it: place, then half width and half thickness in centimeters. */
  path: readonly (readonly [...Vec3, width: number, thick: number])[];
  /** Way the thickness points. */
  out: Vec3;
  /** Tint channel or fixed color, and a multiplier on it. */
  tint?: string;
  color?: string;
  shade?: number;
  /** Sways: every stop is a spring joint. */
  sway?: boolean;
}

export interface RaceLook {
  /** Size of the whole figure against a human: width and height. */
  size: readonly [width: number, height: number];
  /** Extra size of the head: width and height. */
  head: readonly [width: number, height: number];
  /** Pointed ears: how far the tip goes out, up and back, in centimeters. `null` hides the human ears. */
  ears?: Vec3 | null;
  /** Nudges on the face sliders; the character's own sliders go on top. */
  shape?: ShapeData;
  pieces?: readonly RacePiece[];
}

const HUMAN: RaceLook = { size: [1, 1], head: [1, 1] };
const IVORY = '#efe6cf';

const tusks = (length: number, width: number): RacePiece => ({
  on: 'head', both: true, mouth: true, out: [0, 0, 1], color: IVORY,
  path: [[0.27, -0.67, 0.86, width, width], [0.3, -0.67 + length * 0.55, 1.0, width * 0.85, width * 0.85], [0.29, -0.67 + length, 1.02, 0, 0]],
});

const HORNS: RacePiece = {
  on: 'head', both: true, top: true, out: [0, 0, 1], color: '#4a3a40',
  path: [[0.42, 0.62, 0.55, 1.7, 1.7], [0.66, 0.98, 0.5, 1.6, 1.6], [0.92, 1.3, 0.2, 1.3, 1.3], [0.98, 1.62, -0.15, 0.9, 0.9], [0.86, 1.95, -0.3, 0, 0]],
};

const CAT_EARS: readonly RacePiece[] = [
  { on: 'head', both: true, top: true, out: [0, 0, 1], tint: 'hair', path: [[0.56, 0.66, 0.02, 3.3, 1.5], [0.68, 1.08, 0.04, 2.7, 1.1], [0.78, 1.42, 0.04, 1.4, 0.7], [0.82, 1.64, 0.03, 0, 0]] },
  { on: 'head', both: true, top: true, out: [0, 0, 1], color: '#d99a94', path: [[0.58, 0.8, 0.14, 2.1, 0.7], [0.68, 1.1, 0.14, 1.7, 0.5], [0.77, 1.36, 0.1, 0.8, 0.35], [0.8, 1.5, 0.07, 0, 0]] },
];

const CAT_TAIL: RacePiece = {
  on: 'hips', sway: true, out: [1, 0, 0], tint: 'hair',
  path: [[0, 3, -5, 2, 2], [0, 0, -15, 2.2, 2.2], [1.5, -10, -25, 2.4, 2.4], [4, -22, -31, 2.6, 2.6], [8, -31, -38, 2.7, 2.7], [13, -31, -47, 2.4, 2.4], [17, -24, -52, 0, 0]],
};

const FIEND_TAIL: readonly RacePiece[] = [
  {
    on: 'hips', sway: true, out: [1, 0, 0], tint: 'skin', shade: 0.88,
    path: [[0, 3, -5, 2.4, 2.4], [0, -1, -15, 2, 2], [2, -14, -23, 1.6, 1.6], [5, -29, -27, 1.3, 1.3], [9, -42, -33, 1.1, 1.1], [14, -47, -42, 2.9, 1], [18, -44, -50, 0, 0]],
  },
];

export const RACES: Record<string, RaceLook> = {
  'race.human': HUMAN,
  'race.elf': {
    size: [0.96, 1.04], head: [1, 1], ears: [3.4, 5.2, -4.2],
    shape: { faceWidth: -0.25, jaw: -0.35, chinWidth: -0.3, cheekbones: 0.5, eyeTilt: 0.45, noseWidth: -0.3 },
  },
  'race.dwarf': {
    size: [1.02, 0.73], head: [1, 1.32],
    shape: { jaw: 0.5, faceWidth: 0.25, noseWidth: 0.7, noseDepth: 0.4, browHeight: -0.3, cheeks: 0.3 },
  },
  'race.halfling': {
    size: [0.7, 0.62], head: [1.18, 1.26], ears: [1, 2, -1],
    shape: { cheeks: 0.5, fullness: 0.3, eyeSize: 0.25, noseLength: -0.3, chinLength: -0.3 },
  },
  'race.orc': {
    size: [1.2, 1.1], head: [0.95, 0.98], ears: [2.4, 2.6, -2.4],
    shape: { jaw: 0.9, faceWidth: 0.2, chinWidth: 0.7, chinForward: 0.5, forehead: -0.3, browHeight: -0.6, noseWidth: 0.9, noseLength: -0.3, eyeSize: -0.25 },
    pieces: [tusks(0.28, 0.55)],
  },
  'race.goblin': {
    size: [0.7, 0.66], head: [1.3, 1.24], ears: [9.5, 3.4, -4],
    shape: { jaw: -0.2, chinWidth: -0.6, chinLength: 0.3, noseLength: 0.7, noseDepth: 0.9, eyeSize: 0.5, eyeTilt: 0.4, mouthWidth: 0.5 },
    pieces: [tusks(0.2, 0.32)],
  },
  'race.fiendkin': {
    size: [1, 1], head: [1, 1], ears: [2.6, 3.2, -3],
    shape: { jaw: -0.1, jawSharp: 0.4, cheekbones: 0.5, eyeTilt: 0.5 },
    pieces: [HORNS, ...FIEND_TAIL],
  },
  'race.catfolk': {
    size: [0.95, 0.97], head: [1.02, 1], ears: null,
    shape: { faceWidth: 0.1, jaw: -0.35, chinLength: -0.3, eyeSize: 0.35, eyeTilt: 0.6, noseWidth: -0.4, noseLength: -0.4 },
    pieces: [...CAT_EARS, CAT_TAIL],
  },
};

/**
 * Face-shape nudges of each human heritage. They are small starting points on
 * the same sliders everyone has: people vary far more within a group than
 * between groups, so everything stays adjustable. Skin, hair and eye colors
 * are palettes in the registry.
 */
export const HERITAGE: Record<string, ShapeData> = {
  'heritage.african': { lips: 0.4, noseWidth: 0.35, noseBridge: -0.2, cheekbones: 0.15 },
  'heritage.eastAsian': { eyeOpen: -0.3, eyeTilt: 0.25, noseBridge: -0.3, cheekbones: 0.2, faceWidth: 0.1 },
  'heritage.european': { noseBridge: 0.2, noseWidth: -0.15 },
  'heritage.indigenousAmerican': { cheekbones: 0.4, faceWidth: 0.12, noseBridge: 0.2, eyeOpen: -0.12 },
  'heritage.latinAmerican': { lips: 0.2, cheekbones: 0.15, cheeks: 0.1 },
  'heritage.middleEastern': { noseBridge: 0.35, noseLength: 0.15, browHeight: -0.12 },
  'heritage.pacificIslander': { lips: 0.25, noseWidth: 0.3, faceWidth: 0.15, jaw: 0.15 },
  'heritage.southAsian': { eyeSize: 0.12, lips: 0.15, noseBridge: 0.15 },
  'heritage.southeastAsian': { eyeOpen: -0.15, noseWidth: 0.15, noseBridge: -0.2, lips: 0.15, cheekbones: 0.15 },
};

export const raceOf = ({ parts }: Pick<CharacterData, 'parts'>): RaceLook => RACES[parts.race ?? ''] ?? HUMAN;

/** Scale of the whole figure by race and height, for `ThreePack.stature`. */
export const raceStature = (character: CharacterData): Vec3 => {
  const [w, h] = raceOf(character).size;
  const tall = heightOf(character);
  return [w * tall, h * tall, w * tall];
};

/** The character with the face shape of its race and heritage mixed into its sliders. */
export function withRaceShape(character: CharacterData): CharacterData {
  const nudges = [raceOf(character).shape, HERITAGE[character.parts.heritage ?? '']].filter((s) => !!s);
  if (!nudges.length) return character;
  const shape = { ...character.shape };
  for (const own of nudges) for (const [id, value] of Object.entries(own)) shape[id] = Math.min(1.3, Math.max(-1.3, (shape[id] ?? 0) + value));
  return { ...character, shape };
}

/** Hats that cover the top of the head: hair, horns and cat ears are tucked in. */
export const COVERING_HATS: readonly string[] = ['hat.cap', 'hat.capBack', 'hat.sun', 'hat.beanie', 'hat.wizard', 'hat.helmet', 'hat.flaps', 'hat.boonie'];

/** Masks cover the chin; a beard goes inside. */
export const hidesBeard = (parts: CharacterData['parts']): boolean => !!parts.mask;

/** The pieces to draw on this character. */
export const racePieces = (character: CharacterData): readonly RacePiece[] =>
  (raceOf(character).pieces ?? []).filter((p) => (!p.top || !COVERING_HATS.includes(character.parts.hat ?? '')) && !(p.mouth && character.parts.mask));
