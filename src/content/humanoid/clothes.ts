/**
 * Clothes painted onto the Humanoid's texture: each part is a list of fills
 * and ink lines, cut by planes in body space (see `./planes`). Bottoms go on
 * first, then tops, shoes and gloves, each over what is already there, and
 * last the straps of the armor.
 */
import type { HumanoidRegion } from './index';
import { ARM, HAND, above, behind, below, frontOf, outside, within, type Plane } from './planes';

interface Stroke {
  /** Parts of the body it may touch (default: all but the head). */
  on?: readonly HumanoidRegion[];
  /** Only inside all of these. */
  where?: readonly Plane[];
  /** Only on triangles that face this way. */
  facing?: 'front' | 'back' | 'side';
}
export interface Fill extends Stroke {
  fill: string;
  /** Multiplier on the tint. */
  shade?: number;
}
export interface Line extends Stroke {
  /** Ink where the surface crosses this plane. */
  line: Plane;
  /** Centimeters. */
  width?: number;
  /** 0 to 1 (default 0.6); faint lines read as folds. */
  ink?: number;
}
export type ClothesPaint = Fill | Line;

const TORSO = ['torso'] as const;
const ARMS = ['armL', 'armR'] as const;
const SLEEVES = ['torso', 'armL', 'armR'] as const;
const LEGS = ['legL', 'legR'] as const;
const LOWER = ['torso', 'legL', 'legR'] as const;
const FEET = ['foot', 'sole'] as const;
const HANDS = ['handL', 'handR'] as const;

const flip = ([a, b, c, d]: Plane): Plane => [-a, -b, -c, -d];
const shift = ([a, b, c, d]: Plane, by: number): Plane => [a, b, c, d + by];

/** A filled strip along a plane, inked on both edges. */
const band = (from: Plane, width: number, fill: string, shade: number, rest: Stroke = {}): ClothesPaint[] => {
  const to = shift(from, width);
  return [
    { ...rest, fill, shade, where: [...(rest.where ?? []), from, flip(to)] },
    { ...rest, line: from },
    { ...rest, line: to },
  ];
};

/** A filled shape inked all the way round, e.g. a pocket. */
const patch = (edges: Plane[], fill: string, shade: number, rest: Stroke = {}): ClothesPaint[] => [
  { ...rest, fill, shade, where: edges },
  ...edges.map((line, i): Line => ({ ...rest, line, where: edges.filter((_, k) => k !== i) })),
];

/** Around the neck: straight across the throat, sloping up over the shoulders. */
const collar = (y: number): Plane => [-0.6, 1, 0, y];

/** Shirt body and sleeves down to `cuff` centimeters from the shoulder, hanging to `hem`. */
const shirt = (fill: string, cuff: number, hem: number, shade = 1): ClothesPaint[] => [
  { fill, shade, on: TORSO, where: [above(hem)] },
  { line: above(hem), on: TORSO },
  { fill, shade, on: ARMS, where: [ARM.upTo(cuff)] },
  { line: ARM.past(cuff), on: ARMS },
];

const FOLDS: ClothesPaint[] = [
  { line: [0.5, 1, 0, 113], on: TORSO, where: [outside(8), above(100)], ink: 0.22, width: 0.35 },
  { line: [0.3, 1, 0, 107], on: TORSO, where: [outside(9), above(100)], ink: 0.22, width: 0.35 },
  { line: ARM.past(21), on: ARMS, where: [behind(-1)], ink: 0.25, width: 0.35 },
  { line: ARM.past(29.5), on: ARMS, where: [frontOf(-1)], ink: 0.25, width: 0.35 },
];

const pants: ClothesPaint[] = [
  { fill: 'pants', on: LEGS },
  { fill: 'pants', on: TORSO, where: [below(101)] },
  { line: [1, 0, 0, 0.35], on: LOWER, where: [above(86), below(97)], facing: 'front' },
  { line: [-0.7, 1, 0, 82], on: LOWER, where: [outside(8), above(88), below(96)], facing: 'front' },
  { line: [0, 1, 0.25, 50], on: LEGS, where: [behind(0)], ink: 0.25, width: 0.35 },
  { line: [0.4, 1, 0, 53], on: LEGS, where: [frontOf(2)], ink: 0.22, width: 0.35 },
];

/** Opening of a jacket: a narrow strip that widens up to the collar. */
const OPENING: Plane = [-1, 0.09, 0, 7.2];
/** Edge of a crossed front, from the side of the neck down to the belt. */
const CROSSED: Plane = [1, -0.17, 0, -18];

const PARTS: Record<string, ClothesPaint[]> = {
  'bottom.pants': pants,
  'bottom.cargo': [
    ...pants,
    // Reinforced knees, thigh straps and gathered ankles.
    ...patch([above(43), below(60), frontOf(1)], 'pants', 0.84, { on: LEGS }),
    ...band(above(70), 2.6, 'straps', 1, { on: LEGS }),
    ...patch([above(57), below(68), [0.7, 0, -0.3, 10.4]], 'pants', 0.92, { on: LEGS, facing: 'side' }),
    { line: above(66), on: LEGS, where: [[0.7, 0, -0.3, 10.4]], facing: 'side' },
    { line: above(27), on: LEGS, ink: 0.3, width: 0.4 },
    { line: above(30), on: LEGS, where: [frontOf(0)], ink: 0.25, width: 0.4 },
  ],
  'bottom.robe': [
    { fill: 'outfitPrimary', on: LEGS },
    { fill: 'outfitPrimary', on: TORSO, where: [below(101)] },
    ...band(above(16), 5, 'outfitSecondary', 1, { on: LEGS }),
    { line: [1, -0.03, 0, 6], on: LEGS, where: [above(21)], facing: 'front', ink: 0.3 },
  ],

  'top.tee': [
    ...shirt('outfitPrimary', 15, 95),
    ...FOLDS.slice(0, 2),
    { fill: 'outfitSecondary', on: TORSO, where: [collar(147.6)] },
    { line: collar(147.6), on: TORSO },
  ],
  'top.jacket': [
    ...shirt('outfitPrimary', 56, 92),
    ...FOLDS,
    // The shirt underneath shows in the open front.
    { fill: 'outfitSecondary', on: TORSO, where: [OPENING, above(92)], facing: 'front' },
    { line: OPENING, on: TORSO, where: [above(92)], facing: 'front', width: 0.7 },
    // Lapels.
    ...patch([flip(OPENING), above(128), [-1, 0.35, 0, 35], below(149)], 'outfitPrimary', 0.8, { on: TORSO, facing: 'front' }),
    { line: collar(148), on: TORSO },
    ...band(ARM.past(47), 3, 'outfitPrimary', 0.8, { on: ARMS }),
    { line: [0.25, 1, 0, 107], on: TORSO, where: [outside(6), within(13)], facing: 'front' },
  ],
  'top.robe': [
    ...shirt('outfitPrimary', 56, 80),
    ...FOLDS.slice(2),
    { fill: 'outfitPrimary', shade: 0.6, on: TORSO, where: [flip(CROSSED), above(106)], facing: 'front' },
    ...band(CROSSED, 2.8, 'outfitSecondary', 1, { on: TORSO, where: [above(106)], facing: 'front' }),
    ...band(above(100), 7, 'outfitSecondary', 0.95, { on: TORSO }),
    { fill: 'outfitSecondary', on: ARMS, where: [ARM.past(42)] },
    { line: ARM.past(42), on: ARMS },
  ],
  'top.padded': [
    ...shirt('outfitPrimary', 56, 95, 0.78),
    { fill: 'outfitPrimary', shade: 0.62, on: ARMS, where: [ARM.past(18), ARM.upTo(56)] },
    { fill: 'outfitSecondary', on: ARMS, where: [ARM.upTo(18)] },
    { line: ARM.past(18), on: ARMS },
    ...[112, 119, 126, 133, 140].map((y): Line => ({ line: above(y), on: TORSO, ink: 0.4, width: 0.4 })),
    ...[6, 12, 25, 32, 39, 46].map((d): Line => ({ line: ARM.past(d), on: ARMS, ink: 0.4, width: 0.4 })),
    { line: outside(7), on: TORSO, where: [above(104), below(146)], ink: 0.4, width: 0.4 },
    ...band(above(97), 6, 'outfitSecondary', 1, { on: TORSO }),
    { line: collar(148), on: TORSO },
  ],
  'top.field': [
    ...shirt('outfitPrimary', 56, 94),
    ...FOLDS,
    { fill: 'outfitPrimary', shade: 0.84, on: TORSO, where: [outside(12), above(94)] },
    { line: outside(12), on: TORSO, where: [above(94), below(140)], ink: 0.45 },
    { fill: 'outfitPrimary', shade: 0.75, on: TORSO, where: [collar(146.5)] },
    { line: collar(146.5), on: TORSO },
    { line: [1, 0, 0, 0.35], on: TORSO, where: [above(94)], facing: 'front' },
    ...patch([outside(3.5), within(10), above(126), below(136)], 'outfitPrimary', 0.92, { on: TORSO, facing: 'front' }),
    { line: above(133.5), on: TORSO, where: [outside(3.5), within(10)], facing: 'front' },
    // Elbow patches and cuffs.
    ...patch([ARM.past(22), ARM.upTo(33), behind(-2)], 'outfitPrimary', 0.8, { on: ARMS }),
    ...band(ARM.past(48), 3, 'outfitSecondary', 1, { on: ARMS }),
    { line: ARM.past(3), on: SLEEVES, where: [outside(13)], ink: 0.45 },
  ],

  'shoes.basic': [
    { fill: 'shoes', on: FEET },
    { line: above(1.6), on: FEET },
    { fill: 'shoes', shade: 0.6, on: FEET, where: [below(1.6)] },
    { line: [0, 1, -0.45, 1.4], on: FEET, where: [frontOf(4)], ink: 0.45, width: 0.4 },
  ],
  'shoes.boots': [
    { fill: 'shoes', on: FEET },
    { fill: 'shoes', on: LEGS, where: [below(24)] },
    ...band(above(21.5), 2.5, 'shoes', 0.75, { on: LEGS }),
    ...band(above(12), 2.6, 'straps', 1, { on: LEGS }),
    ...[15.5, 17.5, 19.5].map((y): Line => ({ line: above(y), on: LEGS, where: [frontOf(1.5)], ink: 0.5, width: 0.4 })),
    { fill: 'shoes', shade: 0.55, on: FEET, where: [below(1.6)] },
    // Steel toe plate.
    ...patch([frontOf(9), above(1.6)], 'armor', 0.95, { on: FEET }),
    { line: above(1.6), on: FEET },
  ],

  'gloves.fingerless': [
    { fill: 'gloves', on: HANDS, where: [HAND.upTo(12)] },
    { line: HAND.past(12), on: HANDS },
    ...band(HAND.past(1), 2, 'gloves', 0.7, { on: HANDS }),
  ],
  'gloves.full': [
    { fill: 'gloves', on: HANDS },
    ...band(HAND.past(1), 2, 'gloves', 0.7, { on: HANDS }),
  ],

  // Webbing and straps that hold the armor meshes (`./armor`), painted over the clothes.
  'chest.soldier': [
    ...band(above(103), 16, 'straps', 0.9, { on: TORSO }),
    ...[107, 111, 115].map((y): Line => ({ line: above(y), on: TORSO, ink: 0.5, width: 0.45 })),
    ...band(outside(6.4), 4, 'straps', 1, { on: TORSO, where: [above(138)] }),
  ],
  'arms.soldier': [28, 41].flatMap((d) => band(ARM.past(d), 1.8, 'straps', 1, { on: ARMS })),
  'legs.soldier': [44.5, 56.5].flatMap((y) => band(above(y), 2.2, 'straps', 1, { on: LEGS })),
};

/** Part id -> how it is painted. */
export const HUMANOID_CLOTHES: Readonly<Record<string, readonly ClothesPaint[]>> = PARTS;
/** Slots painted onto the body, bottom layer first. */
export const HUMANOID_CLOTHES_SLOTS = ['bottom', 'top', 'shoes', 'gloves', 'chest', 'arms', 'legs'] as const;
