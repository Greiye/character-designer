/**
 * Garments that aren't in the asset files: cut in the browser, out of the
 * clothing base every garment lies on or out of a garment that has its folds
 * already. An outline says what to keep, as metres to the nearest edge, so
 * hems and necklines come out smooth on any body.
 */
import { STANDARD, type HumanAsset, type Sex } from './human';
import { ramp, type BodySpot } from './wear';

/** What `Figure.addGarment` needs of a garment, from the asset or from here. */
export interface GarmentData {
  /** Four base vertices per vertex, and how much each counts (of 255). */
  ref: Uint16Array;
  w: Uint8Array;
  /** Metres off the base along its normal, and any other way. */
  h: Float32Array;
  off: Float32Array;
  uv: Float32Array;
  /** Fold shading, 255 is none. */
  ao: Uint8Array;
  /** Distance to the hem and to two seams, 127 is 63.5 mm. */
  st: Int8Array;
  idx: Uint16Array | Uint32Array;
  tint: string;
  mat: string;
  shade: number;
}

interface Cloth {
  tint: string;
  mat: string;
  shade?: number;
}
interface CutDef extends Cloth {
  /** `drape` is the skin-tight clothing base, `skirt` one skirt around both legs; else a garment of the asset. */
  from: string;
  /** Metres to the nearest edge, negative outside. Garments that hide skin are measured by the first alone. */
  keep(s: BodySpot, at: Modeled): number;
  /** Metres off the base; on top of the garment it is cut from. */
  lift: number | ((s: BodySpot) => number);
  /** Metres to move, for shapes the base doesn't have. */
  push?(s: BodySpot): readonly [number, number, number];
  /** 0 to 1: shading drawn on it. */
  dark?(s: BodySpot): number;
  /** How often triangles are split for round edges: all of a coarse base, or the ones along the outline. */
  fine?: number;
  /** The skin under it is left out, up to this far inside the edge (meters; true: 7 mm). */
  hides?: boolean | number;
  /** Metres its edge folds in, for thick plates. */
  thick?: number;
  /** Lays it on one smooth curve in front (1) or behind (-1), over whatever is under it. `bend` is how much it curves around the sides. */
  flat?: { side: 1 | -1; bend: number };
  /** Lays the weave on it in metres, as seen from this side, or wrapped around the arm. */
  weave?: 'front' | 'side' | 'arm';
}
/** Soles, under the whole foot. */
interface SoleDef extends Cloth {
  thick: number;
  /** Metres it stands out around the foot. */
  wide: number;
}
/** Skirts drawn taut from the waist. */
interface PleatDef extends Cloth {
  /** Body heights of the top and the hem. */
  high: number;
  low: number;
  rows: number;
  /** How many pleats, 0 for a plain band. */
  pleats: number;
  lift: number;
  /** Metres it stands out more at the hem. */
  flare: number;
}
/** Small solid shapes at a place on the body: knots and cords. */
interface KnotDef extends Cloth {
  at: { x: number; y: number; z: number };
  lift: number;
  /** Tubes: points in metres from the place, with their half-widths across and through. */
  tubes: readonly (readonly (readonly [x: number, y: number, z: number, wide: number, thick: number])[])[];
  /** One on the other side too. */
  both?: boolean;
}
/** Stiff upright plates bent around the neck, one on each side. */
interface GuardDef extends Cloth {
  at: { x: number; y: number; z: number };
  /** Turns around the neck where it starts and ends, 0 is the front. */
  from: number;
  to: number;
  radius: number;
  /** Bottom and top, in metres from the place, and how far the top leans out. */
  /** Metres its lower edge is higher behind, where no coat hides it. */
  nape?: number;
  low: number;
  high: number;
  lean: number;
  /** How far it slants forward with the neck, per metre of height. */
  slant?: number;
  thick: number;
  /** Lower corners stay on, or only the one at the end. */
  square?: boolean | 'end';
}

const min = Math.min;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const linear = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));
/** Nothing on the arms. */
const noArms = (keep: (s: BodySpot) => number) => (s: BodySpot) => (s.along >= 0 ? min(-0.004 - s.along * 0.4, 0.152 - Math.abs(s.x)) : keep(s));
const ARM = 0.49;
/** Sleeves up to a share of the arm. */
const sleeve = (to: number) => ({ along }: BodySpot) => (along >= 0 ? (to - along) * ARM : 1);

// Outlines of swimwear. The chest is at (0.07, 1.30), the arms start at 1.36, the crotch is at 0.83.
const band = noArms(({ x, y }) => min(y - 1.222, 1.372 - 0.03 * linear(Math.abs(x), 0.07, 0.16) - y));
const bikini = noArms(({ x, y, z }) => {
  const under = min(y - 1.212, 1.238 - y);
  if (z < 0) return under;
  const cup = min(y - 1.212, lerp(0.083, 0.012, linear(y, 1.235, 1.4)) - Math.abs(Math.abs(x) - 0.08), 1.402 - y);
  return Math.max(under, cup);
});
const halter = noArms(({ x, y, z }) => (z < -0.045 ? -1 : y > 1.474 && z < 0.045 ? min(y - 1.488, 1.505 - y) : min(y - 1.385, 1.5 - y, 0.006 - Math.abs(Math.abs(x) - lerp(0.082, 0.07, linear(y, 1.4, 1.49))))));
const suitTop = noArms(({ x, y, z }) => {
  const ax = Math.abs(x);
  const neck = (z > 0.01 ? 1.345 + (ax / 0.09) ** 2 * 0.07 : 1.2 + (ax / 0.09) ** 2 * 0.09) - y;
  const side = 1.352 + Math.max(0, 0.135 - ax) * 1.6 - 0.04 * linear(ax, 0.12, 0.165) - y;
  const strap = min(y - 1.2, 0.0145 - Math.abs(ax - lerp(0.112, 0.092, linear(y, 1.33, 1.47))));
  return Math.max(min(neck, side), strap);
});
const tank = noArms(({ x, y, z }) => {
  const ax = Math.abs(x);
  const neck = (z > 0.01 ? 1.385 : 1.44) + (ax / 0.08) ** 2 * (z > 0.01 ? 0.09 : 0.04) - y;
  return min(neck, y < 1.29 ? 0.1 : lerp(0.2, 0.128, linear(y, 1.29, 1.4)) - ax);
});
/** The opening of a leg, from the crotch up over the hip. */
const leg = ({ x, z }: BodySpot, hip: number) => lerp(0.812, hip, linear(Math.abs(x), 0.022, 0.16) ** 0.85) - (z < 0 ? 0.03 * linear(Math.abs(x), 0, 0.05) * (1 - linear(Math.abs(x), 0.1, 0.16)) : 0);
const briefs = (waist: number) => (s: BodySpot) => (s.along >= 0 ? -1 : min(waist + (s.z < 0.02 ? 0.018 : 0) - s.y, s.y - leg(s, 0.905)));

/** The jacket's front opening, wider. */
const tiedFront = ({ x, y, z }: BodySpot) => (z < 0.02 ? 1 : Math.abs(x) - lerp(0, 0.075, linear(y, 1.25, 1.48)));
const tied = (s: BodySpot) => (s.along >= 0 ? (0.3 - s.along) * ARM : min(s.y - lerp(1.205, 1.222, linear(Math.abs(s.x), 0, 0.14)), tiedFront(s)));
const foot = (keep: (s: BodySpot) => number) => (s: BodySpot) => min(keep(s), 0.2 - s.y);
/** Middle of the foot, and how far out from it: -1 to 1. */
const across = ({ x }: BodySpot) => (Math.abs(x) - 0.109) / 0.058;
/** Metres a quilted garment stands out: rolls about 5 cm wide. */
const quilted = ({ y, along }: BodySpot) => 0.001 + 0.0075 * Math.sqrt(Math.abs(Math.sin(((along >= 0 ? along * ARM : y) * Math.PI) / 0.052)));
/** Up to the armholes, with a V down to the breastbone. */
const waistcoat = (s: BodySpot) => {
  const ax = Math.abs(s.x);
  if (s.along >= 0) return min(-0.004 - s.along * 0.4, 0.17 - ax);
  return min(s.y - 0.872, 0.17 - ax, s.z > 0.01 ? (ax - 0.068 * linear(s.y, 1.2, 1.47)) * 0.9 + 0.0001 : 1);
};
/** The laced coat's neck, down to the corset; metres to its edge. */
const coatNeck = ({ x, y, z }: BodySpot) => (z < 0.02 ? 1 : (Math.abs(x) - lerp(0, 0.078, linear(y, 1.21, 1.48))) * 0.9);
const coatBody = (s: BodySpot) => (s.along >= 0 ? (0.29 - s.along) * ARM : min(s.y - 1.1, coatNeck(s)));
const puff = ({ along }: BodySpot) => (along >= 0 ? 0.016 * Math.sin(Math.PI * linear(along, -0.02, 0.29)) ** 0.8 : 0);
/** Around the body in metres, from the edge of the coat's tails: they part in front. */
const tails = ({ x, y, z }: BodySpot) => (Math.abs(Math.atan2(x, z - 0.02)) / (Math.PI * 2) - lerp(0.032, 0.13, linear(0.96 - y, 0, 0.36))) * 0.95;
const tailHem = ({ y, z }: BodySpot) => y - 0.6 + 0.05 * linear(-z, -0.05, 0.12);
/** The work apron: half its width above the waist. */
const bib = ({ x, y, z }: BodySpot) => (z < 0 ? -1 : min(1.335 - y, lerp(0.15, 0.086, linear(y, 1.03, 1.3)) - Math.abs(x)));
const lap = ({ x, y, z }: BodySpot) => (z < 0 ? -1 : min(y - 0.5, 0.175 - Math.abs(x)));
const patch = (s: BodySpot, x: number, y: number, half: number) => min(half - Math.abs(s.x - x), half * 1.15 - Math.abs(s.y - y));
/** Left hip, where a sarong is tied, around the body in turns. */
const TIE = 0.125;
const slit = ({ x, y, z }: BodySpot) => {
  const turn = Math.atan2(x, z - 0.02) / (Math.PI * 2);
  return (Math.abs(turn - TIE) - 0.006 - 0.075 * linear(0.98 - y, 0.01, 0.55)) * 1.0;
};

/** Stretches over the crease between the legs instead of following it. */
const smooth = ({ x, y }: BodySpot) => 0.0045 + 0.008 * (1 - linear(Math.abs(x), 0, 0.035)) * (1 - linear(y, 0.85, 0.94));
/** Skirts are wide at the waist; these ones hold on by themselves. */
const close = ({ x, y }: BodySpot) => 0.02 * linear(y, 0.9, 0.98) * linear(Math.abs(x), 0.03, 0.12);

// Plate armor. Its edges run straight over the arms as the body is modeled: held out sideways.
/** Share of the arm, below 0 on the way to the neck. */
const reach = ({ x, along }: BodySpot) => (along >= 0 ? along : Math.min(0, (Math.abs(x) - 0.19) / 0.4));
const tier = (from: number, to: number) => (s: BodySpot, { up }: Modeled) => min((reach(s) - from) * ARM, (to - reach(s)) * ARM, up - 0.002);
const tierLift = (off: number, from: number, to: number) => (s: BodySpot) => off + 0.009 * ramp(reach(s), from, to);
const frontPlate = noArms(({ x, y, z }) => (z < 0.015 ? -1 : min(y - 1.115, 1.385 - y, 0.132 - 0.1 * Math.max(0, y - 1.27) - Math.abs(x), (0.236 - Math.abs(x) - Math.abs(y - 1.25)) * 0.7)));
const backPlate = noArms(({ x, y, z }) => (z > -0.005 ? -1 : min(y - 1.115, 1.415 - y, 0.138 - Math.abs(x), Math.abs(x) - 0.0025, (0.25 - Math.abs(x) - Math.abs(y - 1.265)) * 0.7)));
const hipPlate = (low: number, high: number) => (s: BodySpot) => (s.along >= 0 ? -1 : min(s.y - low, high - s.y, 0.064 - Math.abs(s.z - 0.004), Math.abs(s.x) - 0.09));
/** The sleeve base ends short of the wrist; bracers reach on along the forearm. */
const toWrist = ({ x, along }: BodySpot) => [Math.sign(x) * 0.05 * ramp(along, 0.6, 0.85), 0, 0] as const;
const PLATE = { from: 'drape', tint: 'armor', mat: 'cracked', thick: 0.012, fine: 3 };

// The long coat. It hangs open: a shaped top, and tails from the waist down in deep folds.
/** Half the width of the opening. */
const coatOpen = (y: number) => (y > 1 ? lerp(0.036, 0.06, linear(y, 1.1, 1.46)) : lerp(0.036, 0.085, linear(y, 1, 0.3)));
const coatFront = ({ x, y, z }: BodySpot) => (z < 0.012 ? 1 : Math.abs(x) - coatOpen(y));
/** Turns around the tails, 0 is the front. */
const around = ({ x, z }: BodySpot) => Math.atan2(x, z + 0.02);
const coatVent = (s: BodySpot) => (s.z > -0.02 ? 1 : Math.abs(s.x) - 0.03 * linear(s.y, 0.72, 0.3) + 0.5 * Math.max(0, s.y - 0.72));
const coatTail = (s: BodySpot) => min(s.y - 0.3, 1.0 - s.y, coatFront(s), coatVent(s));
/** 0 in the valleys to 1. The two sides differ. */
const coatPleat = (s: BodySpot) => {
  const a = around(s);
  return Math.abs(Math.sin(a * 4.5 + 0.6 * Math.sin(a * 2 + 1) + 0.6 * linear(s.y, 0.3, 0.9))) ** 0.75;
};
/** Folds with sharp valleys that start at the waist and open toward the hem. */
const coatFolds = (s: BodySpot) => {
  const a = around(s);
  const down = linear(s.y, 0.93, 0.32);
  return 0.017 + 0.05 * down ** 1.15 + down * (0.046 * coatPleat(s) - 0.026);
};
/** The valleys are drawn darker, down from the belt. */
const coatDark = (s: BodySpot) => 1 - 0.55 * (1 - linear(coatPleat(s), 0.05, 0.5)) * linear(s.y, 0.93, 0.7);
/** A peaked lapel, widest at the chest. */
const lapel = (s: BodySpot) => {
  const x = Math.abs(s.x);
  return s.z < 0.012 || s.along >= 0 ? -1 : min(coatFront(s), coatOpen(s.y) + 0.068 * linear(s.y, 1.1, 1.38) ** 0.8 - x, 1.425 + (x - 0.07) * 0.45 - s.y, 1.448 - s.y, s.y - 1.1);
};
const coatFlap = (s: BodySpot) => min(0.034 - Math.abs(s.y - 0.845 - 0.12 * (s.z - 0.02)), 0.062 - Math.abs(s.z - 0.012), Math.abs(s.x) - 0.1);

/** Down to the wrist, where the base ends short. */
const coatSleeve = ({ x, along }: BodySpot) => [Math.sign(x) * 0.062 * ramp(along, 0.45, 1), 0, 0] as const;

/** Full above the wrist, and gathered into the cuff. */
const sleeveLift = (s: BodySpot) => 0.005 + 0.007 * ramp(s.along, 0.5, 0.72) - 0.01 * ramp(s.along, 0.76, 0.82);
/** Closed around the foot, open over the instep. */
const loafer = (s: BodySpot) => Math.max(min(s.z - 0.112, 0.2 - s.y), 0.068 - 0.1 * linear(s.z, 0.03, 0.1) * 0.12 - s.y);

const PLEATED: Record<string, PleatDef> = {
  midi: { high: 1.0, low: 0.43, rows: 12, pleats: 26, lift: 0.01, flare: 0.022, tint: 'pants', mat: 'cloth' },
  midiWaist: { high: 1.006, low: 0.968, rows: 4, pleats: 0, lift: 0.015, flare: 0.001, tint: 'pants', mat: 'cloth', shade: 0.9 },
  // A sweater over a high waist ends there: a band on the skirt, and the wool falls loose over it.
  sweaterBand: { high: 1.04, low: 0.972, rows: 6, pleats: 0, lift: 0.021, flare: 0.002, tint: 'outfitPrimary', mat: 'rib', shade: 0.86 },
};

const CUTS: Record<string, CutDef> = {
  penny: { from: 'shoes', keep: loafer, lift: 0, tint: 'shoes', mat: 'leather', fine: 2, hides: 0.01, thick: 0.004 },
  pennyStrap: { from: 'shoes', keep: (s) => min(0.012 - Math.abs(s.z - 0.135), s.y - 0.022), lift: 0.004, tint: 'shoes', mat: 'leather', shade: 1.25, fine: 3, thick: 0.004 },
  sweaterCuff: { from: 'under', keep: (s) => (s.along >= 0 ? (s.along - 0.805) * 0.5 : -1), lift: 0.0015, push: coatSleeve, tint: 'outfitPrimary', mat: 'rib', shade: 0.82, fine: 2 },
  sweaterHem: { from: 'under', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 0.89, 0.93 - s.y)), lift: 0.007, tint: 'outfitPrimary', mat: 'rib', shade: 0.88, fine: 1 },
  sweaterLoose: { from: 'under', keep: (s) => (s.along >= 0 ? (0.82 - s.along) * 0.5 : s.y - 1.0), lift: (s) => (s.along >= 0 ? sleeveLift(s) : 0.005 + 0.028 * ramp(1.17 - s.y, 0, 0.11) * ramp(s.y, 1.0, 1.04)), push: coatSleeve, tint: 'outfitPrimary', mat: 'rib', fine: 1, hides: true },
  coat: { from: 'field', keep: (s) => (s.along >= 0 ? 1 : min(s.y - 0.968, coatFront(s))), lift: 0.004, push: coatSleeve, tint: 'outfitPrimary', mat: 'canvas', fine: 1, thick: 0.006 },
  coatCuff: { from: 'fieldCuff', keep: () => 1, lift: 0.007, push: coatSleeve, tint: 'outfitSecondary', mat: 'leather', fine: 0 },
  coatLapel: { from: 'field', keep: lapel, lift: (s) => 0.009 + 0.006 * linear(Math.abs(s.x) - coatOpen(s.y), 0, 0.07), tint: 'outfitSecondary', mat: 'leather', fine: 2, thick: 0.007 },
  coatTail: { from: 'skirt', keep: coatTail, lift: coatFolds, dark: coatDark, tint: 'outfitPrimary', mat: 'canvas', fine: 3, thick: 0.007 },
  coatLining: { from: 'skirt', keep: (s) => coatTail(s) - 0.004, lift: (s) => coatFolds(s) - 0.006, tint: 'accent', mat: 'cloth', shade: 0.8, fine: 3, thick: 0.001 },
  coatFlap: { from: 'skirt', keep: coatFlap, lift: (s) => coatFolds(s) + 0.005, tint: 'outfitPrimary', mat: 'canvas', shade: 1.08, fine: 3, thick: 0.007 },
  coatBelt: { from: 'skirt', keep: (s) => min(0.021 - Math.abs(s.y - 0.978), s.z > 0.012 ? Math.abs(s.x) - 0.082 : 1), lift: 0.023, tint: 'outfitSecondary', mat: 'leather', fine: 3, thick: 0.008 },
  knit: { from: 'under', keep: (s) => (s.along >= 0 ? 0.9 - s.along : s.y - 0.895), lift: 0.001, tint: 'outfitSecondary', mat: 'rib', fine: 1, hides: true },

  plateFront: { ...PLATE, keep: frontPlate, lift: 0.024, flat: { side: 1, bend: 2.4 }, weave: 'front', thick: 0.016, fine: 3 },
  plateBack: { ...PLATE, keep: backPlate, lift: 0.024, flat: { side: -1, bend: 1.8 }, weave: 'front', thick: 0.016, fine: 3 },
  plateStrap: { from: 'drape', keep: noArms(({ x, y, z }) => (z < 0 ? -1 : min(y - 1.37, 1.485 - y, 0.012 - Math.abs(Math.abs(x) - 0.078)))), lift: 0.024, tint: 'straps', mat: 'webbing', fine: 3 },
  plateSide: { from: 'drape', keep: noArms(({ x, y }) => min(0.011 - Math.abs(y - 1.165), Math.abs(x) - 0.08)), lift: 0.022, tint: 'straps', mat: 'webbing', fine: 3 },
  tier2: { ...PLATE, weave: 'arm', keep: tier(0.24, 0.43), lift: tierLift(0.02, 0.26, 0.42), shade: 0.94 },
  tier1: { ...PLATE, weave: 'arm', keep: tier(0.09, 0.28), lift: tierLift(0.027, 0.1, 0.27), shade: 0.97 },
  tier0: { ...PLATE, weave: 'arm', keep: tier(-0.19, 0.13), lift: tierLift(0.032, -0.06, 0.12) },
  bracerCuff: { ...PLATE, weave: 'arm', keep: ({ along }) => min(along - 0.55, 0.85 - along) * ARM, push: toWrist, lift: 0.023, shade: 0.74 },
  bracerPlate: { ...PLATE, weave: 'arm', keep: (s, { up }) => min((s.along - 0.5) * ARM, (0.84 - s.along) * ARM, up + 0.004), push: toWrist, lift: ({ along }) => 0.026 + 0.01 * ramp(along, 0.68, 0.5) },
  hip1: { ...PLATE, weave: 'side', keep: hipPlate(0.665, 0.785), lift: 0.032, shade: 0.95 },
  hip0: { ...PLATE, weave: 'side', keep: hipPlate(0.775, 0.9), lift: ({ y }) => 0.034 + 0.006 * ramp(y, 0.84, 0.775) },

  swimBand: { from: 'drape', keep: band, lift: 0.0045, tint: 'outfitPrimary', mat: 'cloth', hides: true },
  swimBandTrim: { from: 'drape', keep: band, lift: 0.0035, tint: 'outfitSecondary', mat: 'cloth', hides: true },
  bikini: { from: 'drape', keep: bikini, lift: 0.0045, tint: 'outfitPrimary', mat: 'cloth', hides: 0.022 },
  bikiniCord: { from: 'drape', keep: halter, lift: 0.0042, tint: 'outfitSecondary', mat: 'webbing', fine: 3 },
  suitTop: { from: 'drape', keep: (s) => min(suitTop(s), s.y - 0.9), lift: 0.0045, tint: 'outfitPrimary', mat: 'cloth', hides: true },
  suit: { from: 'drape', keep: (s) => min(suitTop(s), briefs(2)(s)), lift: smooth, tint: 'outfitPrimary', mat: 'cloth', hides: 0.04 },
  suitEdge: { from: 'drape', keep: (s) => min(suitTop(s), 0.0055 - suitTop(s), s.y - 1.1), lift: (s) => smooth(s) + 0.0025, tint: 'outfitSecondary', mat: 'cloth', fine: 3, thick: 0.0015 },
  briefs: { from: 'drape', keep: briefs(0.975), lift: smooth, tint: 'pants', mat: 'cloth', hides: true },
  tank: { from: 'tee', keep: tank, lift: 0, tint: 'outfitPrimary', mat: 'cloth', fine: 1, hides: true },
  tankMark: { from: 'tee', keep: ({ x, y, z }) => (z < 0.03 ? -1 : (0.05 - Math.abs(x) - Math.abs(y - 1.17) * 0.95) * 0.8), lift: 0.0012, tint: 'outfitSecondary', mat: 'cloth', fine: 1 },
  openShirt: { from: 'jacket', keep: sleeve(0.42), lift: 0.002, tint: 'outfitPrimary', mat: 'linen', fine: 1 },
  openShirtTrim: { from: 'jacketTrim', keep: () => 1, lift: 0.002, tint: 'outfitPrimary', mat: 'linen', shade: 0.93, fine: 0 },
  tied: { from: 'tee', keep: tied, lift: 0.001, tint: 'outfitPrimary', mat: 'linen', fine: 1 },
  tiedEdge: { from: 'tee', keep: (s) => min(tied(s), s.z < 0.02 || s.along >= 0 ? -1 : 0.016 - tiedFront(s)), lift: 0.003, tint: 'outfitPrimary', mat: 'linen', shade: 0.93, fine: 1 },
  shirt: { from: 'field', keep: sleeve(0.4), lift: -0.003, tint: 'outfitPrimary', mat: 'linen', fine: 1, hides: true },
  shirtTrim: { from: 'fieldTrim', keep: () => 1, lift: -0.003, tint: 'outfitPrimary', mat: 'linen', shade: 0.95, fine: 0 },
  shirtCollar: { from: 'fieldCollar', keep: () => 1, lift: -0.003, tint: 'outfitPrimary', mat: 'linen', shade: 0.95, fine: 0 },
  sweater: { from: 'under', keep: (s) => (s.along >= 0 ? (0.82 - s.along) * 0.5 : s.y - 0.895), lift: sleeveLift, push: coatSleeve, tint: 'outfitPrimary', mat: 'rib', fine: 1, hides: true },
  sweaterNeck: {
    from: 'drape', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 1.462 - 0.03 * linear(-s.z, -0.05, 0.03), 0.118 - Math.abs(s.x))), tint: 'outfitPrimary', mat: 'rib', shade: 0.96,
    // Stands up along the neck, past the end of the base.
    lift: ({ y }) => 0.0115 - 0.003 * ramp(y, 1.47, 1.54), push: ({ y, z }) => [0, 0.034 * ramp(y, 1.475 + 0.25 * Math.max(0, -z - 0.01), 1.535), 0],
  },
  // The robe below its sash, when it isn't a long one.
  robeHem: { from: 'robeSkirt', keep: ({ y }) => min(y - 0.84, 1.01 - y), lift: (s) => -close(s) * 0.8, tint: 'outfitPrimary', mat: 'cloth', fine: 1 },
  robeWaist: { from: 'drape', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 0.93, 1.07 - s.y)), lift: 0.0075, tint: 'outfitPrimary', mat: 'cloth' },
  // Quilted: soft rolls between seams, around the body and the arms.
  padded: { from: 'field', keep: (s) => (s.along >= 0 ? 1 : s.y - 0.872), lift: quilted, tint: 'outfitPrimary', mat: 'cloth', shade: 0.96, fine: 1, hides: true },
  paddedPad: { from: 'field', keep: (s) => (s.along >= 0 ? (0.34 - s.along) * ARM : min(Math.abs(s.x) - 0.152, s.y - 1.32)), lift: (s) => quilted(s) + 0.005, tint: 'outfitSecondary', mat: 'cloth', fine: 2 },
  paddedCollar: { from: 'fieldCollar', keep: () => 1, lift: 0.003, tint: 'outfitSecondary', mat: 'cloth', fine: 0 },
  paddedCuff: { from: 'fieldCuff', keep: () => 1, lift: 0.003, tint: 'outfitPrimary', mat: 'rib', shade: 0.86, fine: 0 },
  paddedSeam: { from: 'field', keep: ({ x, y, z, along }) => (z < 0.03 || along >= 0 ? -1 : min(0.006 - Math.abs(x), y - 0.875)), lift: 0.0085, tint: 'outfitPrimary', mat: 'webbing', shade: 0.6, fine: 2 },
  // A vest over a shirt with full sleeves.
  vestShirt: { from: 'field', keep: (s) => (s.along >= 0 ? 1 : s.y - 0.9), lift: -0.003, tint: 'outfitSecondary', mat: 'linen', fine: 0, hides: true },
  vestShirtCollar: { from: 'fieldCollar', keep: () => 1, lift: -0.003, tint: 'outfitSecondary', mat: 'linen', shade: 0.97, fine: 0 },
  vestShirtCuff: { from: 'fieldCuff', keep: () => 1, lift: -0.002, tint: 'outfitSecondary', mat: 'linen', shade: 0.94, fine: 0 },
  waistcoat: { from: 'field', keep: waistcoat, lift: 0.0045, tint: 'outfitPrimary', mat: 'canvas', fine: 1 },
  waistcoatSeam: { from: 'field', keep: ({ x, y, z, along }) => (z < 0.03 || along >= 0 ? -1 : min(0.0022 - Math.abs(x), 1.2 - y, y - 0.875)), lift: 0.0062, tint: 'outfitPrimary', mat: 'canvas', shade: 0.5, fine: 3 },
  // Laced coat: short puffed sleeves, a corset over it and tails below.
  lacedCoat: { from: 'field', keep: coatBody, lift: puff, tint: 'outfitPrimary', mat: 'suede', fine: 1 },
  lacedLinen: { from: 'field', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 1.1, coatNeck(s) + 0.014, 0.012 - coatNeck(s))), lift: -0.001, tint: 'outfitSecondary', mat: 'linen', shade: 0.9, fine: 2 },
  lacedEdge: { from: 'field', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 1.1, coatNeck(s), 0.022 - coatNeck(s))), lift: 0.003, tint: 'outfitSecondary', mat: 'cloth', fine: 2 },
  lacedCuff: { from: 'field', keep: ({ along }) => min(0.31 - along, along - 0.255) * ARM, lift: 0.007, tint: 'outfitSecondary', mat: 'cloth', fine: 2 },
  corset: { from: 'drape', keep: noArms(({ y }) => min(y - 0.93, 1.15 - y)), lift: 0.017, tint: 'straps', mat: 'leather', hides: true },
  corsetTrim: { from: 'drape', keep: noArms(({ y }) => 0.008 - Math.abs(Math.abs(y - 1.043) - 0.102)), lift: 0.021, tint: 'outfitSecondary', mat: 'cloth', fine: 3 },
  corsetFront: { from: 'drape', keep: noArms(({ x, y, z }) => (z < 0 ? -1 : min(y - 0.95, 1.136 - y, 0.024 - Math.abs(x)))), lift: 0.0185, tint: 'straps', mat: 'leather', shade: 0.45, fine: 3 },
  lacedTails: { from: 'robeSkirt', keep: (s) => min(tailHem(s), 0.94 - s.y, tails(s)), lift: (s) => 0.012 - close(s) * 0.8, tint: 'outfitPrimary', mat: 'suede', fine: 1 },
  lacedTailsTrim: { from: 'robeSkirt', keep: (s) => min(tailHem(s), 0.94 - s.y, tails(s), 0.024 - min(tailHem(s), tails(s))), lift: (s) => 0.0145 - close(s) * 0.8, tint: 'outfitSecondary', mat: 'cloth', fine: 2 },
  // Work apron: one sheet, over whatever is worn.
  apronBib: { from: 'drape', keep: noArms((s) => min(bib(s), s.y - 0.97)), lift: ({ y }) => 0.03 + 0.012 * ramp(y, 1.12, 1), tint: 'straps', mat: 'canvas' },
  apronLap: { from: 'robeSkirt', keep: (s) => min(lap(s), 0.992 - s.y), lift: 0.012, tint: 'straps', mat: 'canvas', fine: 1 },
  apronPatch: { from: 'drape', keep: noArms((s) => (s.z < 0 ? -1 : patch(s, 0.058, 1.24, 0.024))), lift: 0.0325, tint: 'straps', mat: 'canvas', shade: 0.6, fine: 3 },
  apronPatchLow: { from: 'robeSkirt', keep: (s) => (s.z < 0 ? -1 : patch(s, -0.085, 0.67, 0.04)), lift: 0.0145, tint: 'straps', mat: 'canvas', shade: 0.6, fine: 2 },
  apronCord: { from: 'drape', keep: noArms(({ y }) => 0.007 - Math.abs(y - 1.005)), lift: 0.045, tint: 'outfitSecondary', mat: 'webbing', shade: 0.72, fine: 3 },
  apronStrap: { from: 'drape', keep: noArms(({ x, y, z }) => (z < -0.02 ? -1 : min(y - 1.32, 1.5 - y, 0.011 - Math.abs(Math.abs(x) - 0.078)))), lift: 0.027, tint: 'straps', mat: 'canvas', shade: 0.85, fine: 3 },

  hoodie: { from: 'field', keep: (s) => (s.along >= 0 ? 1 : s.y - 0.872), lift: 0.001, tint: 'outfitPrimary', mat: 'cloth', fine: 0, hides: true },
  hoodieHem: { from: 'field', keep: (s) => (s.along >= 0 ? -1 : min(0.91 - s.y, s.y - 0.87)), lift: 0.003, tint: 'outfitPrimary', mat: 'rib', shade: 0.86, fine: 1 },
  hoodieCuff: { from: 'fieldCuff', keep: () => 1, lift: 0.001, tint: 'outfitPrimary', mat: 'rib', shade: 0.86, fine: 0 },
  hoodiePouch: { from: 'field', keep: ({ x, y, z, along }) => (z < 0.03 || along >= 0 ? -1 : min(y - 0.915, 1.1 - y, 0.115 - Math.abs(x), 0.158 - Math.abs(x) - (y - 0.98) * 0.72)), lift: 0.004, tint: 'outfitPrimary', mat: 'cloth', shade: 0.95, fine: 1 },
  // The hood lies folded over the shoulders and down the back.
  hood: {
    from: 'drape', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 1.452 + 0.09 * linear(-s.z, -0.03, 0.045), 0.128 - Math.abs(s.x), 1.522 - s.y)), tint: 'outfitPrimary', mat: 'cloth', shade: 0.97,
    lift: ({ y, z }) => 0.017 + (0.012 + 0.032 * linear(-z, -0.03, 0.035)) * Math.sin(Math.PI * linear(y, lerp(1.45, 1.36, linear(-z, -0.03, 0.045)), 1.522)) ** 0.7,
    push: ({ y, z }) => [0, 0.018 * ramp(y, 1.46, 1.51) + 0.012 * linear(-z, -0.02, 0.03), 0],
  },
  hoodCord: { from: 'field', keep: ({ x, y, z }) => (z < 0.03 ? -1 : min(0.0045 - Math.abs(Math.abs(x) - 0.036), y - 1.29, 1.45 - y)), lift: 0.0055, tint: 'outfitSecondary', mat: 'webbing', fine: 2 },

  trunks: { from: 'cargo', keep: ({ y }) => y - 0.6, lift: 0.001, tint: 'pants', mat: 'cloth', fine: 1, hides: 0.05 },
  trunksWaist: { from: 'drape', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 0.85, 0.978 - s.y)), lift: 0.0055, tint: 'pants', mat: 'rib', shade: 0.92 },
  trunksStripe: { from: 'cargo', keep: ({ x, y, z }) => min(y - 0.6, 0.93 - y, Math.abs(x) < 0.12 ? -1 : 0.011 - Math.abs(z - 0.02)), lift: 0.0025, tint: 'outfitSecondary', mat: 'cloth', fine: 1 },
  denim: { from: 'pants', keep: ({ y }) => y - 0.735, lift: 0.001, tint: 'pants', mat: 'canvas', fine: 1, hides: 0.04 },
  patched: { from: 'pants', keep: ({ y }) => y - 0.315, lift: ({ y }) => 0.003 + 0.007 * ramp(y, 0.62, 0.36), tint: 'pants', mat: 'linen', fine: 1, hides: 0.05 },
  patchedCuff: { from: 'pants', keep: ({ y }) => min(y - 0.3, 0.352 - y), lift: 0.0145, tint: 'pants', mat: 'linen', shade: 1.3, fine: 1 },
  // On the left knee, and behind the right leg.
  patchedPatch: { from: 'pants', keep: (s) => (s.x > 0 ? (s.z < 0.02 ? -1 : patch(s, 0.115, 0.5, 0.042)) : s.z > -0.01 ? -1 : patch(s, -0.11, 0.65, 0.04)), lift: ({ y }) => 0.0055 + 0.007 * ramp(y, 0.62, 0.36), tint: 'pants', mat: 'canvas', shade: 1.45, fine: 2 },
  // The plain shaft of a leather boot, over the ankle of the laced one.
  leatherShaft: { from: 'drape', keep: ({ y, along }) => (along >= 0 ? -1 : min(y - 0.13, 0.385 - y)), lift: ({ y }) => 0.013 + 0.004 * ramp(y, 0.3, 0.38), tint: 'shoes', mat: 'leather' },
  leatherTop: { from: 'drape', keep: ({ y, along }) => (along >= 0 ? -1 : min(y - 0.366, 0.388 - y)), lift: 0.0185, tint: 'shoes', mat: 'leather', shade: 0.72, fine: 3 },
  // Laced up to under the knee, with a trimmed edge.
  lacedShaft: { from: 'drape', keep: ({ y, along }) => (along >= 0 ? -1 : min(y - 0.13, 0.44 - y)), lift: ({ y }) => 0.012 + 0.004 * ramp(y, 0.34, 0.43), tint: 'shoes', mat: 'leather' },
  lacedShaftTop: { from: 'drape', keep: ({ y, along }) => (along >= 0 ? -1 : min(y - 0.42, 0.443 - y)), lift: 0.018, tint: 'outfitSecondary', mat: 'cloth', fine: 3 },
  lacedTongue: { from: 'drape', keep: (s) => (s.along >= 0 || s.z < 0 ? -1 : min(s.y - 0.15, 0.418 - s.y, 0.017 - Math.abs(across(s)) * 0.058)), lift: ({ y }) => 0.0135 + 0.004 * ramp(y, 0.34, 0.43), tint: 'shoes', mat: 'leather', shade: 0.45, fine: 3 },
  lacedStrap: { from: 'drape', keep: ({ y, along }) => (along >= 0 ? -1 : 0.009 - Math.abs(y - 0.272)), lift: 0.017, tint: 'straps', mat: 'webbing', fine: 3 },
  // Long gloves, up to under the elbow.
  gloveLong: { from: 'drape', keep: ({ along }) => min(along - 0.5, 0.97 - along) * ARM, lift: 0.006, tint: 'gloves', mat: 'leather', weave: 'arm', fine: 1 },
  gloveLongTop: { from: 'drape', keep: ({ along }) => min(along - 0.495, 0.535 - along) * ARM, lift: 0.009, tint: 'gloves', mat: 'leather', shade: 0.7, weave: 'arm', fine: 3 },
  gloveLongStrap: { from: 'drape', keep: ({ along }) => Math.max(0.018 - Math.abs(along - 0.66), 0.018 - Math.abs(along - 0.81)) * ARM, lift: 0.009, tint: 'straps', mat: 'webbing', fine: 3 },
  denimCuff: { from: 'pants', keep: ({ y }) => min(y - 0.73, 0.758 - y), lift: 0.0035, tint: 'pants', mat: 'canvas', shade: 1.3, fine: 1 },
  denimWaist: { from: 'drape', keep: (s) => (s.along >= 0 ? -1 : min(s.y - 0.85, 0.974 - s.y)), lift: 0.0055, tint: 'pants', mat: 'canvas', shade: 0.86 },
  skirt: { from: 'robeSkirt', keep: ({ y }) => min(y - 0.56, 0.992 - y), lift: (s) => 0.022 * ramp(0.95 - s.y, 0, 0.36) - close(s), tint: 'pants', mat: 'canvas', fine: 1 },
  skirtWaist: { from: 'robeSkirt', keep: ({ y }) => min(y - 0.958, 0.996 - y), lift: (s) => 0.003 - close(s), tint: 'pants', mat: 'canvas', shade: 0.86, fine: 1 },
  sarong: { from: 'robeSkirt', keep: (s) => min(s.y - 0.36, 0.985 - s.y, slit(s)), lift: (s) => -close(s), tint: 'pants', mat: 'linen', fine: 1 },
  sarongHem: { from: 'robeSkirt', keep: (s) => min(s.y - 0.36, 0.385 - s.y, slit(s)), lift: 0.0015, tint: 'outfitSecondary', mat: 'linen', fine: 1 },

  sandalStraps: { from: 'drape', keep: foot((s) => min(s.y - 0.012, Math.max(0.017 - Math.abs(s.z - 0.128), min(0.013 - Math.abs(s.z - 0.065), 0.1 - s.y), 0.0085 - Math.abs(s.y - 0.132 - s.z * 0.1)))), lift: 0.004, tint: 'shoes', mat: 'leather', fine: 3 },
  flipStraps: { from: 'drape', keep: foot((s) => min(s.y - 0.012, 0.0075 - Math.abs(s.z - lerp(0.182, 0.085, Math.min(1, Math.abs(across(s) + 0.3) / 0.75) ** 0.85)) * 0.72)), lift: 0.004, tint: 'shoes', mat: 'rubber', fine: 3 },
};

CUTS.knitBase = { ...CUTS.sweaterNeck!, tint: 'outfitSecondary' };

const cord = (side: number, long: number) => [[0, 0, 0, 0.0028, 0.0028], [side * 0.008, -0.02, 0.004, 0.0028, 0.0028], [side * 0.012, -long, 0.002, 0.0028, 0.0028], [side * 0.012, -long - 0.008, 0.002, 0.004, 0.004]] as const;
const lump = (r: number) => [[-r, 0, 0, r * 0.35, r * 0.35], [-r * 0.6, 0, 0, r * 0.75, r * 0.7], [0, 0, 0, r * 0.95, r * 0.8], [r * 0.6, 0, 0, r * 0.75, r * 0.7], [r, 0, 0, r * 0.35, r * 0.35]] as const;
const end = (side: number, x: number, y: number, wide: number) => [[0, 0, 0, wide * 0.4, 0.004], [side * x * 0.45, y * 0.4, 0.007, wide * 0.9, 0.004], [side * x, y, 0.003, wide, 0.0025]] as const;
const KNOTS: Record<string, KnotDef> = {
  coatButton0: { at: { x: 0.085, y: 1.1, z: 0.1 }, lift: 0.027, tint: 'accent', mat: 'metal', both: true, tubes: [[[0, -0.0095, 0, 0.004, 0.003], [0, -0.006, 0, 0.0095, 0.004], [0, 0.006, 0, 0.0095, 0.004], [0, 0.0095, 0, 0.004, 0.003]]] },
  coatButton1: { at: { x: 0.08, y: 1.03, z: 0.1 }, lift: 0.027, tint: 'accent', mat: 'metal', both: true, tubes: [[[0, -0.0095, 0, 0.004, 0.003], [0, -0.006, 0, 0.0095, 0.004], [0, 0.006, 0, 0.0095, 0.004], [0, 0.0095, 0, 0.004, 0.003]]] },
  plateClasp: { at: { x: 0.078, y: 1.362, z: 0.12 }, lift: 0.05, tint: 'straps', mat: 'metal', both: true, tubes: [[[0, -0.014, 0, 0.011, 0.002], [0, -0.012, 0, 0.0135, 0.004], [0, 0.012, 0, 0.0135, 0.004], [0, 0.014, 0, 0.011, 0.002]]] },
  trunksCord: { at: { x: 0, y: 0.95, z: 0.13 }, lift: 0.011, tint: 'outfitSecondary', mat: 'webbing', tubes: [lump(0.007), cord(1, 0.075), cord(-1, 0.085)] },
  waistcoatButton: { at: { x: 0.012, y: 1.06, z: 0.13 }, lift: 0.02, tint: 'straps', mat: 'leather', tubes: [lump(0.0075), ...[0.055, -0.055, -0.11].map((dy) => lump(0.0075).map(([x, y, z, w, t]) => [x, y + dy, z, w, t] as const))] },
  corsetLace: { at: { x: 0, y: 1.05, z: 0.13 }, lift: 0.021, tint: 'accent', mat: 'webbing', tubes: [-0.085, -0.05, -0.015, 0.02, 0.055].flatMap((dy) => [1, -1].map((s) => [[-0.02 * s, dy, 0, 0.0026, 0.002], [0, dy + 0.0165, 0.002, 0.0026, 0.002], [0.02 * s, dy + 0.033, 0, 0.0026, 0.002]] as const)) },
  ...Object.fromEntries([0.17, 0.21, 0.31, 0.35, 0.39].map((y, i) => [`shaftLace${i}`, { at: { x: 0.109, y, z: 0.1 }, lift: 0.019, tint: 'straps', mat: 'webbing', shade: 3.2, both: true, tubes: [1, -1].map((s) => [[-0.018 * s, -0.013, -0.002, 0.0026, 0.002], [0, 0, 0.001, 0.0026, 0.002], [0.018 * s, 0.013, -0.002, 0.0026, 0.002]] as const) } satisfies KnotDef])),
  apronBow: { at: { x: 0, y: 1.005, z: 0.13 }, lift: 0.048, tint: 'outfitSecondary', mat: 'webbing', shade: 0.72, tubes: [lump(0.009), ...[1, -1].flatMap((s) => [[[0, 0, 0, 0.004, 0.003], [s * 0.025, 0.012, 0.004, 0.004, 0.003], [s * 0.042, 0.002, 0.004, 0.004, 0.003], [s * 0.03, -0.014, 0.004, 0.004, 0.003], [0, 0, 0, 0.004, 0.003]], [[0, 0, 0, 0.004, 0.003], [s * 0.014, -0.05, 0.005, 0.004, 0.003], [s * 0.012, -0.11, 0.008, 0.004, 0.003]]] as const)] },
  apronTie: { at: { x: 0, y: 1.005, z: -0.1 }, lift: 0.048, tint: 'outfitSecondary', mat: 'webbing', shade: 0.72, tubes: [lump(0.009), ...[1, -1].map((s) => [[0, 0, 0, 0.004, 0.003], [s * 0.016, -0.07, -0.006, 0.005, 0.003], [s * 0.012, -0.17 - s * 0.02, -0.01, 0.005, 0.003]] as const)] },
  tiedKnot: { at: { x: 0, y: 1.22, z: 0.14 }, lift: 0.018, tint: 'outfitPrimary', mat: 'linen', shade: 0.97, tubes: [lump(0.019), end(1, 0.045, -0.085, 0.015), end(-1, 0.038, -0.095, 0.015)] },
  bikiniKnot: { at: { x: 0, y: 1.225, z: -0.07 }, lift: 0.008, tint: 'outfitSecondary', mat: 'webbing', tubes: [lump(0.0085), [[0, 0, 0, 0.004, 0.002], [0.018, -0.04, -0.004, 0.005, 0.002], [0.024, -0.085, -0.002, 0.005, 0.002]], [[0, 0, 0, 0.004, 0.002], [-0.016, -0.045, -0.004, 0.005, 0.002], [-0.02, -0.095, -0.002, 0.005, 0.002]]] },
  sarongKnot: { at: { x: 0.1, y: 0.965, z: 0.1 }, lift: 0.022, tint: 'pants', mat: 'linen', shade: 0.97, tubes: [lump(0.02), end(1, 0.035, -0.13, 0.02), end(-1, 0.02, -0.15, 0.018)] },
};

const GUARDS: Record<string, GuardDef> = {
  knitNeck: { at: { x: 0, y: 1.46, z: 0.004 }, from: -0.012, to: 0.512, radius: 0.07, low: -0.035, high: 0.055, lean: -0.008, thick: 0.007, square: true, tint: 'outfitSecondary', mat: 'rib' },
  // The same around the thicker neck of the stylized look.
  knitThroat: { at: { x: 0, y: 1.46, z: -0.018 }, from: -0.012, to: 0.512, radius: 0.079, low: -0.035, high: 0.05, lean: 0, slant: 0.42, thick: 0.007, square: true, tint: 'outfitSecondary', mat: 'rib' },
  coatCollar: { at: { x: 0, y: 1.45, z: -0.02 }, from: 0.1, to: 0.512, radius: 0.088, low: -0.035, high: 0.075, lean: 0.03, thick: 0.007, square: 'end', tint: 'outfitPrimary', mat: 'canvas' },
  collarGuard: { at: { x: 0.12, y: 1.45, z: 0 }, from: 0.15, to: 0.36, radius: 0.13, low: -0.01, high: 0.108, lean: 0.016, thick: 0.009, tint: 'armor', mat: 'cracked' },
};

/** The neck of the female bodies is slimmer and stands further forward of the outlines, see `MEASURES`. */
const onFemale = (def: GuardDef): GuardDef => ({ ...def, at: { ...def.at, y: def.at.y + 0.016, z: def.at.z + 0.042 }, radius: def.radius * 0.87, high: def.high - 0.008 });

GUARDS.sweaterRoll = { ...GUARDS.knitNeck!, tint: 'outfitPrimary' };
GUARDS.sweaterThroat = { ...GUARDS.knitThroat!, nape: 0.04, tint: 'outfitPrimary' };

const SOLES: Record<string, SoleDef> = {
  sandalSole: { thick: 0.013, wide: 0.006, tint: 'shoes', mat: 'leather', shade: 0.62 },
};

/** Every garment that is made here. */
export const CUT_GARMENTS: readonly string[] = [...Object.keys(CUTS), ...Object.keys(PLEATED), ...Object.keys(KNOTS), ...Object.keys(GUARDS), ...Object.keys(SOLES)];

/** The asset garment one is cut from, whose cloth it moves like. */
export const cutFrom = (name: string): string | undefined => CUTS[name]?.from ?? (PLEATED[name] && 'skirt');

/** Pairs of [this body, the average one], ascending. */
const through = (pairs: readonly (readonly [number, number])[], v: number) => {
  let i = 1;
  while (i < pairs.length - 1 && v > pairs[i]![0]) i++;
  const [a, b] = [pairs[i - 1]!, pairs[i]!];
  return lerp(a[1], b[1], (v - a[0]) / (b[0] - a[0]));
};
type Pairs = readonly (readonly [number, number])[];
/**
 * From the bodies' own heights to the ones outlines are written in, at knees,
 * crotch, hips, waist, under the chest, chest, armpits, collarbones and neck;
 * and what depth and width need there to match.
 */
const MEASURES: Record<Sex, { y: Pairs; z: Pairs; x: Pairs }> = {
  m: {
    y: [[0, 0], [0.526, 0.51], [0.864, 0.838], [0.985, 0.955], [1.128, 1.093], [1.258, 1.212], [1.351, 1.297], [1.418, 1.36], [1.469, 1.409], [1.548, 1.485], [1.573, 1.51]],
    z: [[0, 0.046], [2, 0.046]],
    x: [[0, 0.97], [2, 0.97]],
  },
  f: {
    y: [[0, 0], [0.543, 0.51], [0.846, 0.838], [1, 0.955], [1.16, 1.09], [1.245, 1.212], [1.335, 1.297], [1.4, 1.36], [1.441, 1.409], [1.494, 1.485], [1.515, 1.51]],
    z: [[0.85, 0.042], [1.2, 0.022], [1.335, 0], [1.41, 0.045], [1.5, 0.09]],
    x: [[0.9, 0.82], [1, 0.85], [1.09, 1.1], [1.24, 0.95], [1.3, 0.92], [1.4, 1.18], [1.5, 1.3]],
  },
};
/** The places outlines are measured in, taken from the body itself: a level hem comes out level on it. */
export function ownSpots(human: HumanAsset, sex: Sex, spots: readonly BodySpot[]): BodySpot[] {
  const at = human.floats(`pos.${STANDARD[sex]}`);
  const own = MEASURES[sex];
  const within = (pairs: Pairs, v: number) => through(pairs, Math.min(pairs[pairs.length - 1]![0], Math.max(pairs[0]![0], v)));
  return spots.map((s, v) => {
    if (s.along >= 0) return s;
    // Feet as they are, from the heel at 0.
    if (s.y < 0.17) return { x: s.x, y: at[v * 3 + 1]!, z: at[v * 3 + 2]! + 0.087, along: -1 };
    const y = through(own.y, at[v * 3 + 1]!);
    return { x: at[v * 3]! * within(own.x, y), y, z: at[v * 3 + 2]! + within(own.z, at[v * 3 + 1]!), along: s.along };
  });
}

interface Vertex {
  /** Base vertices and their shares, together 1. */
  mix: Map<number, number>;
  h: number;
  off: number[];
  uv: number[];
  ao: number;
  seams: [number, number];
  keep: number;
}

/** The body garments are made on, with its arms held out sideways. */
interface Model {
  at: Float32Array;
  shoulder: readonly number[];
  wrist: readonly number[];
}
/** Where a place is on that body, in metres. */
interface Modeled {
  z: number;
  /** Above and in front of the line from shoulder to wrist. */
  up: number;
  ahead: number;
}
const modeledOf = (mix: Map<number, number>, { at, shoulder, wrist }: Model): Modeled => {
  let [x, y, z] = [0, 0, 0];
  for (const [v, k] of mix) [x, y, z] = [x + Math.abs(at[v * 3]!) * k, y + at[v * 3 + 1]! * k, z + at[v * 3 + 2]! * k];
  const t = Math.min(1, Math.max(0, (x - shoulder[0]!) / (wrist[0]! - shoulder[0]!)));
  return { z, up: y - lerp(shoulder[1]!, wrist[1]!, t), ahead: z - lerp(shoulder[2]!, wrist[2]!, t) };
};

const spotOf = (mix: Map<number, number>, spots: readonly BodySpot[]): BodySpot => {
  const s = { x: 0, y: 0, z: 0, along: 0 };
  let arm = 0;
  for (const [v, k] of mix) {
    const at = spots[v]!;
    s.x += at.x * k;
    s.y += at.y * k;
    s.z += at.z * k;
    if (at.along >= 0) {
      arm += k;
      s.along += at.along * k;
    }
  }
  s.along = arm > 0.5 ? s.along / arm : -1;
  return s;
};

function between(a: Vertex, b: Vertex, t: number, keep: number): Vertex {
  const mix = new Map<number, number>();
  for (const [v, k] of a.mix) mix.set(v, k * (1 - t));
  for (const [v, k] of b.mix) mix.set(v, (mix.get(v) ?? 0) + k * t);
  const m = (p: number, q: number) => lerp(p, q, t);
  return { mix, h: m(a.h, b.h), off: a.off.map((v, i) => m(v, b.off[i]!)), uv: a.uv.map((v, i) => m(v, b.uv[i]!)), ao: m(a.ao, b.ao), seams: [m(a.seams[0], b.seams[0]), m(a.seams[1], b.seams[1])], keep };
}

function source(human: HumanAsset, from: string, spots: readonly BodySpot[]): { vertices: Vertex[]; triangles: ArrayLike<number> } {
  if (from === 'drape' || from === 'skirt') {
    const triangles = human.raw(`${from}.idx`);
    const vertices: Vertex[] = [];
    for (const v of triangles) {
      const { x, y, z, along } = spots[v]!;
      vertices[v] ??= { mix: new Map([[v, 1]]), h: 0, off: [0, 0, 0], uv: along >= 0 ? [Math.atan2(z, y - 1.2) * 0.06, Math.abs(x)] : [Math.atan2(x, z + 0.02) * 0.15, y], ao: 235, seams: [127, 127], keep: 0 };
    }
    return { vertices, triangles };
  }
  const id = `g.${from}`;
  const [ref, w, ao, st] = ['ref', 'w', 'ao', 'st'].map((k) => human.raw(`${id}.${k}`)) as [Uint16Array, Uint8Array, Uint8Array, Int8Array];
  const [h, off, uv] = ['h', 'off', 'uv'].map((k) => human.floats(`${id}.${k}`)) as [Float32Array, Float32Array, Float32Array];
  const vertices = Array.from(h, (height, i): Vertex => {
    const mix = new Map<number, number>();
    for (let r = i * 4; r < i * 4 + 4; r++) if (w[r]) mix.set(ref[r]!, (mix.get(ref[r]!) ?? 0) + w[r]! / 255);
    return { mix, h: height, off: [off[i * 3]!, off[i * 3 + 1]!, off[i * 3 + 2]!], uv: [uv[i * 2]!, uv[i * 2 + 1]!], ao: ao[i]!, seams: [st[i * 3 + 1]!, st[i * 3 + 2]!], keep: st[i * 3]! / 2000 };
  });
  return { vertices, triangles: human.raw(`${id}.idx`) };
}

/** Vertices to typed arrays. Four base vertices each: a fifth hardly ever counts for much. */
function pack(vertices: readonly Vertex[], idx: readonly number[], def: Cloth): GarmentData {
  const n = vertices.length;
  const data: GarmentData = {
    ref: new Uint16Array(n * 4), w: new Uint8Array(n * 4), h: new Float32Array(n), off: new Float32Array(n * 3), uv: new Float32Array(n * 2), ao: new Uint8Array(n), st: new Int8Array(n * 3),
    idx: n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), tint: def.tint, mat: def.mat, shade: def.shade ?? 1,
  };
  vertices.forEach((v, i) => {
    const top = [...v.mix].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = top.reduce((sum, [, k]) => sum + k, 0);
    let left = 255;
    top.forEach(([ref, k], r) => {
      const share = r === top.length - 1 ? left : Math.min(left, Math.round((k / total) * 255));
      data.ref[i * 4 + r] = ref;
      data.w[i * 4 + r] = share;
      left -= share;
    });
    for (let r = top.length; r < 4; r++) data.ref[i * 4 + r] = top[0]![0];
    data.h[i] = v.h;
    data.off.set(v.off, i * 3);
    data.uv.set(v.uv, i * 2);
    data.ao[i] = v.ao;
    data.st.set([Math.min(127, Math.max(0, v.keep * 2000)), v.seams[0], v.seams[1]], i * 3);
  });
  return data;
}

/** Left and right get different bits of the weave. Around an arm it is the same in front and behind, so it never has to jump. */
function weaveAt(from: NonNullable<CutDef['weave']>, { x, y, z }: BodySpot, { up, ahead }: Modeled): [number, number] {
  if (from === 'front') return [x, y];
  const other = x < 0 ? 0.43 : 0;
  return from === 'side' ? [z + other, y] : [0.06 * Math.abs(Math.atan2(ahead + 0.01, up)) + other, Math.abs(x)];
}

function tailor(human: HumanAsset, def: CutDef, spots: readonly BodySpot[], model: Model): GarmentData {
  const base = source(human, def.from, spots);
  const net = def.from === 'drape' || def.from === 'skirt';
  const vertices = base.vertices;
  /** Metres to the edge of what it is cut from. */
  const own = vertices.map((v) => (net ? 1 : v.keep));
  const modeled = (v: Vertex) => modeledOf(v.mix, model);
  const measure = (v: Vertex) => def.keep(spotOf(v.mix, spots), modeled(v));
  vertices.forEach((v) => (v.keep = measure(v)));
  let triangles: number[] = [];
  for (let t = 0; t < base.triangles.length; t += 3) {
    const [a, b, c] = [base.triangles[t]!, base.triangles[t + 1]!, base.triangles[t + 2]!];
    // Outlines bend, so triangles just outside may still hold a bit of one.
    if (Math.max(vertices[a]!.keep, vertices[b]!.keep, vertices[c]!.keep) > (net ? -0.09 : -0.03)) triangles.push(a, b, c);
  }
  const middles = new Map<number, number>();
  const edge = (a: number, b: number) => Math.min(a, b) * 1e6 + Math.max(a, b);
  for (let level = 0; level < (def.fine ?? 2); level++) {
    middles.clear();
    const middle = (a: number, b: number) => {
      const key = edge(a, b);
      let m = middles.get(key);
      if (m === undefined) {
        const v = between(vertices[a]!, vertices[b]!, 0.5, 0);
        v.keep = measure(v);
        m = vertices.push(v) - 1;
        own[m] = (own[a]! + own[b]!) / 2;
        middles.set(key, m);
      }
      return m;
    };
    // The garments of the asset are fine enough away from the outline.
    const near = (a: number, b: number) => net || Math.min(Math.abs(vertices[a]!.keep), Math.abs(vertices[b]!.keep)) < 0.016 / 2 ** level;
    const next: number[] = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
      const corners = [a, b, c];
      const split = corners.map((v, k) => near(v, corners[(k + 1) % 3]!));
      const count = split.filter(Boolean).length;
      if (count === 3) {
        const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
        next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      } else if (count) {
        // Turned so that the first edge is split, and the last one isn't.
        const k = [0, 1, 2].find((i) => split[i] && !split[(i + 2) % 3])!;
        const [p, q, o] = [corners[k]!, corners[(k + 1) % 3]!, corners[(k + 2) % 3]!];
        const pq = middle(p, q);
        if (count === 1) next.push(p, pq, o, pq, q, o);
        else {
          const qo = middle(q, o);
          next.push(p, pq, o, pq, q, qo, pq, qo, o);
        }
      } else next.push(a, b, c);
    }
    triangles = [];
    const far = (net ? -0.09 : -0.03) / 2 ** (level + 1);
    for (let t = 0; t < next.length; t += 3) if (Math.max(vertices[next[t]!]!.keep, vertices[next[t + 1]!]!.keep, vertices[next[t + 2]!]!.keep) > far) triangles.push(next[t]!, next[t + 1]!, next[t + 2]!);
  }
  // Clip, sharing the new vertices between neighbours.
  const out: number[] = [];
  const cuts = new Map<number, number>();
  const rims: [number, number][] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const ring: number[] = [];
    const ends: number[] = [];
    let leaving = false;
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k]!, triangles[t + ((k + 1) % 3)]!];
      const [ka, kb] = [vertices[a]!.keep, vertices[b]!.keep];
      if (ka > 0) ring.push(a);
      if (ka > 0 === kb > 0) continue;
      const key = edge(a, b);
      let m = cuts.get(key);
      if (m === undefined) {
        const q = ka / (ka - kb);
        m = vertices.push(between(vertices[a]!, vertices[b]!, q, 0)) - 1;
        own[m] = lerp(own[a]!, own[b]!, q);
        cuts.set(key, m);
      }
      ring.push(m);
      ends.push(m);
      if (ka > 0) leaving = ends.length === 1;
    }
    for (let k = 2; k < ring.length; k++) out.push(ring[0]!, ring[k - 1]!, ring[k]!);
    if (ends.length === 2) rims.push(leaving ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!]);
  }
  const used = [...new Set(out)];
  const at = new Map(used.map((v, i) => [v, i]));
  const { flat } = def;
  const curve = (v: Vertex) => flat!.side * modeled(v).z + flat!.bend * spotOf(v.mix, spots).x ** 2;
  const depth = flat ? Math.max(...used.map((v) => curve(vertices[v]!))) : 0;
  const worn = used.map((v): Vertex => {
    const vertex = vertices[v]!;
    const spot = spotOf(vertex.mix, spots);
    const [x, y, z] = flat ? [0, 0, flat.side * (depth - curve(vertex))] : (def.push?.(spot) ?? [0, 0, 0]);
    const lift = typeof def.lift === 'number' ? def.lift : def.lift(spot);
    const uv = def.weave ? weaveAt(def.weave, spot, modeled(vertex)) : vertex.uv;
    return { ...vertex, uv, ao: vertex.ao * (def.dark?.(spot) ?? 1), h: vertex.h + lift, off: [vertex.off[0]! + x, vertex.off[1]! + y, vertex.off[2]! + z], keep: Math.min(Math.max(0, vertex.keep), own[v]!) };
  });
  const idx = out.map((v) => at.get(v)!);
  // The edge folds in, so the cloth has a thickness.
  const inner = new Map<number, [number, number]>();
  const fold = (v: number): [number, number] => {
    let pair = inner.get(v);
    if (!pair) {
      const top = worn[at.get(v)!]!;
      pair = [worn.push({ ...top }) - 1, worn.push({ ...top, h: top.h - (def.thick ?? (net ? 0.006 : 0.004)), ao: top.ao * 0.7 }) - 1];
      inner.set(v, pair);
    }
    return pair;
  };
  for (const [a, b] of rims) {
    if (!at.has(a) || !at.has(b)) continue;
    const [[a0, a1], [b0, b1]] = [fold(a), fold(b)];
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  return pack(worn, idx, def);
}

/** A slab in the outline of the foot, from the floor up to its skin. */
function sole(def: SoleDef, spots: readonly BodySpot[], verts: Iterable<number>, at: Float32Array): GarmentData {
  const vertices: Vertex[] = [];
  const idx: number[] = [];
  for (const side of [1, -1]) {
    const foot = [...verts].filter((v) => spots[v]!.x * side > 0 && spots[v]!.y < 0.045).map((v) => ({ v, p: [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!] as const }));
    const [back, front] = [Math.min(...foot.map(({ p }) => p[2])), Math.max(...foot.map(({ p }) => p[2]))];
    const middle = foot.reduce((sum, { p }) => sum + p[0], 0) / foot.length;
    const rows = 13;
    // Half the outline each: the inner and outer edge from heel to toe, rounded at both ends.
    const edges = Array.from({ length: rows }, (_, i) => {
      const t = -Math.cos((i / (rows - 1)) * Math.PI);
      const z = lerp(back - def.wide, front + def.wide, (t + 1) / 2);
      const near = foot.filter(({ p }) => Math.abs(p[2] - Math.min(front - 0.03, Math.max(back + 0.02, z))) < 0.022).map(({ p }) => p[0]);
      const round = Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(t) - 0.55) ** 2 / 0.2026));
      return [Math.min(...near) - def.wide, Math.max(...near) + def.wide].map((x) => [lerp(middle, x, round), z] as const);
    });
    const ring = [...edges.map((e) => e[0]!), ...edges.slice(1, -1).reverse().map((e) => e[1]!)];
    const add = (x: number, y: number, z: number, ao: number) => {
      const near = foot.reduce((a, b) => (Math.hypot(a.p[0] - x, a.p[2] - z) < Math.hypot(b.p[0] - x, b.p[2] - z) ? a : b));
      return vertices.push({ mix: new Map([[near.v, 1]]), h: 0, off: [x - near.p[0], y - near.p[1], z - near.p[2]], uv: [x, z], ao, seams: [127, 127], keep: 0.06 }) - 1;
    };
    const [upper, wall0, wall1] = [ring.map(([x, z]) => add(x, def.thick, z, 235)), ring.map(([x, z]) => add(x, def.thick, z, 200)), ring.map(([x, z]) => add(x, 0.001, z, 150))];
    const center = add(middle, def.thick, (back + front) / 2, 235);
    ring.forEach((_, i) => {
      const j = (i + 1) % ring.length;
      idx.push(center, upper[i]!, upper[j]!, wall0[i]!, wall1[i]!, wall1[j]!, wall0[i]!, wall1[j]!, wall0[j]!);
    });
  }
  return pack(vertices, idx, def);
}

/** The place on the clothing base closest to one in body measures, off the arms. */
function nearest(at: { x: number; y: number; z: number }, spots: readonly BodySpot[], verts: Iterable<number>): number {
  let [near, best] = [0, Infinity];
  for (const v of verts) {
    const { x, y, z, along } = spots[v]!;
    const d = (x - at.x) ** 2 + (y - at.y) ** 2 + (z - at.z) ** 2 + (along >= 0 ? 1 : 0);
    if (d < best) [near, best] = [v, d];
  }
  return near;
}

function guard(def: GuardDef, spots: readonly BodySpot[], verts: ReadonlySet<number>): GarmentData {
  const vertices: Vertex[] = [];
  const idx: number[] = [];
  const [cols, bevel] = [8, 0.007];
  for (const side of [1, -1]) {
    // Stiff: all of it follows one place on the shoulder.
    const near = nearest({ ...def.at, x: def.at.x * side }, spots, verts);
    const spot = spots[near]!;
    const add = (t: number, up: number, out: number, ao: number) => {
      const a = lerp(def.from, def.to, t) * Math.PI * 2;
      const r = def.radius + out + def.lean * linear(up, def.low, def.high);
      const [x, y, z] = [Math.sin(a) * r * side, def.at.y + up, def.at.z + Math.cos(a) * r + (def.slant ?? 0) * (up - def.low)];
      return vertices.push({ mix: new Map([[near, 1]]), h: 0, off: [x - spot.x, y - spot.y, z - spot.z], uv: [a * def.radius, y], ao, seams: [127, 127], keep: 0.06 }) - 1;
    };
    // Lower corners are cut off. Rings run up the outside, over the edge and down the inside.
    const low = (t: number) => def.low + (def.nape ?? 0) * ramp(t, 0.5, 0.8) + (def.square === true || (def.square && t > 0.5) ? 0 : 0.03) * Math.max(0, Math.abs(t * 2 - 1) - 0.6) / 0.4;
    const rows = Array.from({ length: cols + 1 }, (_, i) => {
      const t = i / cols;
      const end = def.square !== true && (i === 0 || (i === cols && !def.square)) ? 0.4 : 1;
      return [[low(t), 0, 150], [low(t) + bevel, def.thick * end, 225], [def.high - bevel, def.thick * end, 245], [def.high, 0, 255], [def.high - bevel, -0.003, 190], [low(t), -0.003, 120]].map(([up, out, ao]) => add(t, up!, out!, ao!));
    });
    const face = (a: number, b: number, c: number) => (side === 1 ? idx.push(a, b, c) : idx.push(a, c, b));
    for (let i = 0; i < cols; i++) for (let k = 0; k < 6; k++) {
      const [a, b, c, d] = [rows[i]![k]!, rows[i + 1]![k]!, rows[i + 1]![(k + 1) % 6]!, rows[i]![(k + 1) % 6]!];
      face(a, c, b);
      face(a, d, c);
    }
    for (const [ring, turn] of [[rows[0]!, 1], [rows[cols]!, 0]] as const) for (let k = 2; k < 6; k++) turn ? face(ring[0]!, ring[k]!, ring[k - 1]!) : face(ring[0]!, ring[k - 1]!, ring[k]!);
  }
  return pack(vertices, idx, def);
}

/** Metres a pleat steps in at the hem. */
const DEEP = 0.017;
/**
 * A pleated skirt, drawn taut around the body: pleats fall in straight lines
 * from the waistband over the hips, however the body curves in below them.
 */
function pleat(def: PleatDef, human: HumanAsset, { at }: Model, sex: Sex): GarmentData {
  const net = human.raw('skirt.idx');
  const heights = MEASURES[sex].y.map(([a, b]) => [b, a] as const);
  const steps = def.pleats ? [0, 0.56, 0.78, 0.86, 0.98] : [0];
  const count = def.pleats || 72;
  const rows = Array.from({ length: def.rows }, (_, i) => through(heights, lerp(def.high, def.low, i / (def.rows - 1))));
  /** Where the net crosses a height, and which of its vertices that hangs on. */
  type Cross = { x: number; z: number; mix: [number, number][] };
  const crossing = (y: number) => {
    const segments: [Cross, Cross][] = [];
    for (let t = 0; t < net.length; t += 3) {
      const ends: Cross[] = [];
      for (let k = 0; k < 3; k++) {
        const [a, b] = [net[t + k]!, net[t + ((k + 1) % 3)]!];
        const [ya, yb] = [at[a * 3 + 1]! - y, at[b * 3 + 1]! - y];
        if (ya > 0 === yb > 0) continue;
        const q = ya / (ya - yb);
        ends.push({ x: lerp(at[a * 3]!, at[b * 3]!, q), z: lerp(at[a * 3 + 2]!, at[b * 3 + 2]!, q), mix: [[a, 1 - q], [b, q]] });
      }
      if (ends.length === 2) segments.push([ends[0]!, ends[1]!]);
    }
    return segments;
  };
  const middle = (() => {
    const z = crossing(rows[rows.length - 1]!).map(([p]) => p.z);
    return (Math.min(...z) + Math.max(...z)) / 2;
  })();
  /** How far out the net is in one direction. */
  const reach = (ring: [Cross, Cross][], a: number) => {
    const [dx, dz] = [Math.sin(a), Math.cos(a)];
    let best: { r: number; mix: Map<number, number> } | undefined;
    for (const [p, q] of ring) {
      const [cp, cq] = [p.x * dz - (p.z - middle) * dx, q.x * dz - (q.z - middle) * dx];
      if (cp > 0 === cq > 0) continue;
      const t = cp / (cp - cq);
      const r = lerp(p.x, q.x, t) * dx + (lerp(p.z, q.z, t) - middle) * dz;
      if (r <= (best?.r ?? 0)) continue;
      const mix = new Map<number, number>();
      for (const [end, k] of [[p, 1 - t], [q, t]] as const) for (const [v, w] of end.mix) mix.set(v, (mix.get(v) ?? 0) + w * k);
      best = { r, mix };
    }
    return best;
  };
  const spans = 96;
  // Above the top of the net, cloth goes by the highest place it goes all around.
  const sampled = [...rows];
  const rings = rows.map((_, i) => {
    let ring = crossing(sampled[i]!);
    while (Array.from({ length: spans }, (__, k) => reach(ring, (k / spans) * Math.PI * 2)).some((at) => !at)) ring = crossing((sampled[i]! -= 0.004));
    return ring;
  });
  // Cloth spans hollows, around the body and down it.
  const taut = rings.map((ring) => {
    const out = Array.from({ length: spans }, (_, i) => reach(ring, (i / spans) * Math.PI * 2)!.r);
    return out.map((r, i) => {
      let wide = r;
      for (let l = 1; l < spans / 4; l++) for (let k = 1; k < spans / 4; k++) {
        const [p, q] = [out[(i + spans - l) % spans]!, out[(i + k) % spans]!];
        const [u, v] = [(l / spans) * Math.PI * 2, (k / spans) * Math.PI * 2];
        wide = Math.max(wide, (p * q * Math.sin(u + v)) / (p * Math.sin(u) + q * Math.sin(v)));
      }
      return wide;
    });
  });
  const fall = (i: number) => {
    const line = taut.map((row, k) => row[i]! + def.lift + (def.flare + (def.pleats && DEEP)) * (k / (def.rows - 1)));
    for (let k = 1; k < line.length; k++) line[k] = Math.max(line[k]!, line[k - 1]!);
    return line.map((r, k) => {
      for (let u = 0; u < k; u++) for (let d = k + 1; d < line.length; d++) r = Math.max(r, lerp(line[u]!, line[d]!, (k - u) / (d - u)));
      return r;
    });
  };
  const falls = Array.from({ length: spans }, (_, i) => fall(i));
  // Pleats are as wide in front as at the sides, measured halfway down.
  const lengths = [0];
  const half = Math.floor(def.rows / 2);
  for (let i = 0; i < spans; i++) {
    const [p, q] = [falls[i]![half]!, falls[(i + 1) % spans]![half]!];
    lengths.push(lengths[i]! + Math.sqrt(p * p + q * q - 2 * p * q * Math.cos((Math.PI * 2) / spans)));
  }
  const around = lengths[spans]!;
  const vertices: Vertex[] = [];
  const idx: number[] = [];
  const cols = count * steps.length;
  const width = def.rows + 1;
  for (let c = 0; c <= cols; c++) {
    const step = c % steps.length;
    // A fold in front of the middle, so both sides are alike there.
    const along = (((Math.floor(c / steps.length) + steps[step]! - (def.pleats ? 0.28 : 0)) / count) * around + around) % around;
    const i = Math.max(0, lengths.findIndex((l) => l > along) - 1);
    const share = (along - lengths[i]!) / (lengths[i + 1]! - lengths[i]!);
    const a = ((i + share) / spans) * Math.PI * 2;
    const under = def.pleats && (step === 2 || step === 3) ? 1 : 0;
    for (let k = 0; k <= def.rows; k++) {
      const row = Math.min(k, def.rows - 1);
      const down = row / (def.rows - 1);
      const base = reach(rings[row]!, a)!;
      const inside = k === def.rows ? 0.004 : 0;
      const r = Math.max(base.r + 0.004, lerp(falls[i]![row]!, falls[(i + 1) % spans]![row]!, share) - under * (0.004 + DEEP * down)) - inside;
      const off = [Math.sin(a) * (r - base.r), rows[row]! - sampled[row]!, Math.cos(a) * (r - base.r)];
      vertices.push({ mix: base.mix, h: 0, off, uv: [(c / cols) * around, rows[row]!], ao: (step === 3 ? 125 : step === 2 ? 150 : step === 1 ? 225 : 240) * (inside ? 0.7 : 1), seams: [127, 127], keep: Math.min(0.06, rows[row]! - rows[def.rows - 1]!) });
      if (c < cols && k < def.rows) {
        const [p, q] = [c * width + k, (c + 1) * width + k];
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    }
  }
  return pack(vertices, idx, def);
}

function tie(def: KnotDef, spots: readonly BodySpot[], verts: ReadonlySet<number>): GarmentData {
  const vertices: Vertex[] = [];
  const idx: number[] = [];
  const sides = 8;
  for (const side of def.both ? [1, -1] : [1]) for (const tube of def.tubes) {
    const near = nearest({ ...def.at, x: def.at.x * side }, spots, verts);
    const first = vertices.length;
    tube.forEach(([x, y, z, wide, thick], i) => {
      const [p, q] = [tube[Math.max(0, i - 1)]!, tube[Math.min(tube.length - 1, i + 1)]!];
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      const l = Math.hypot(dx, dy) || 1;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const [u, v] = [Math.cos(a) * wide, Math.sin(a) * thick];
        // Across the tube, in the plane of the body.
        vertices.push({ mix: new Map([[near, 1]]), h: def.lift, off: [x - (dy / l) * u, y + (dx / l) * u, z + v], uv: [x + s * 0.004, y], ao: 225 - 40 * Math.max(0, -Math.sin(a)), seams: [127, 127], keep: 0.06 });
      }
      if (i) for (let s = 0; s < sides; s++) {
        const [a, b] = [first + (i - 1) * sides + s, first + (i - 1) * sides + ((s + 1) % sides)];
        idx.push(a, a + sides, b, b, a + sides, b + sides);
      }
    });
    for (const ring of [first, vertices.length - sides]) for (let s = 2; s < sides; s++) idx.push(ring, ring + s - 1, ring + s);
  }
  return pack(vertices, idx, def);
}

/** Makes garments once for each sex; every character wears the same ones. */
export class CutGarments {
  private readonly made = new Map<string, GarmentData>();
  private readonly spots: Record<Sex, readonly BodySpot[]>;
  constructor(
    private readonly human: HumanAsset,
    private readonly shared: readonly BodySpot[],
  ) {
    const spots = this.shared;
    this.spots = { m: ownSpots(human, 'm', spots), f: ownSpots(human, 'f', spots) };
  }

  private model(sex: Sex): Model {
    const { leftUpperArm: shoulder, leftHand: wrist } = this.human.meta.bodies[`body.${STANDARD[sex]}`]!.joints;
    return { at: this.human.floats(`pos.${STANDARD[sex]}`), shoulder: shoulder!, wrist: wrist! };
  }

  get(name: string, sex: Sex): GarmentData | null {
    const key = `${name}.${sex}`;
    let data = this.made.get(key);
    if (!data) {
      const spots = this.spots[sex];
      const skin = () => new Set(this.human.raw('drape.idx'));
      if (CUTS[name]) data = tailor(this.human, CUTS[name], spots, this.model(sex));
      else if (PLEATED[name]) data = pleat(PLEATED[name], this.human, this.model(sex), sex);
      else if (KNOTS[name]) data = tie(KNOTS[name], spots, skin());
      else if (GUARDS[name]) data = guard(sex === 'f' && /^(knit|sweater|coat)/.test(name) ? onFemale(GUARDS[name]) : GUARDS[name], spots, skin());
      else if (SOLES[name]) data = sole(SOLES[name], spots, skin(), this.human.floats(`pos.${STANDARD[sex]}`));
      else return null;
      this.made.set(key, data);
    }
    return data;
  }

  /** Which triangles of the skin these garments cover, bit by bit. `seen` says where one shows, if not everywhere. */
  covered(names: readonly string[], sex: Sex, seen: Partial<Record<string, (s: BodySpot) => boolean>> = {}): Uint8Array | null {
    const hiding = names.filter((name) => CUTS[name]?.hides);
    const defs = hiding.map((name) => CUTS[name]);
    if (!defs.length) return null;
    const [src, ref, bary, idx] = ['src', 'ref', 'b', 'idx'].map((n) => this.human.raw(`skin.${sex}.${n}`)) as [Uint16Array, Uint16Array, Uint8Array, Uint16Array];
    // One cut from a garment covers no more than that one does.
    const masks = defs.map((def) => (this.human.has(`hide.${sex}.g.${def!.from}`) ? this.human.raw(`hide.${sex}.g.${def!.from}`) : null));
    const out = new Uint8Array(Math.ceil(idx.length / 24));
    for (let t = 0; t < idx.length / 3; t++) {
      const shown: BodySpot[] = [];
      const corners = [0, 1, 2].map((k) => {
        const mix = new Map<number, number>();
        const v = src[idx[t * 3 + k]!]! * 3;
        for (let r = v; r < v + 3; r++) if (bary[r]) mix.set(ref[r]!, (mix.get(ref[r]!) ?? 0) + bary[r]! / 255);
        shown.push(spotOf(mix, this.shared));
        return spotOf(mix, this.spots[sex]);
      });
      const mean = (...s: BodySpot[]): BodySpot => {
        const of = (get: (at: BodySpot) => number) => s.reduce((sum, at) => sum + get(at), 0) / s.length;
        return { x: of((at) => at.x), y: of((at) => at.y), z: of((at) => at.z), along: s.some((at) => at.along < 0) ? -1 : of((at) => at.along) };
      };
      // Outlines bend, so the middle is checked too.
      const [a, b, c] = corners as [BodySpot, BodySpot, BodySpot];
      const places = [a, b, c, mean(a, b), mean(b, c), mean(c, a), mean(a, b, c)];
      if (defs.some((def, i) => shown.every((s) => seen[hiding[i]!]?.(s) ?? true) && (!masks[i] || (masks[i][t >> 3]! >> (t & 7)) & 1) && places.every((at) => def!.keep(at, { z: at.z, up: 0, ahead: 0 }) > (typeof def!.hides === 'number' ? def!.hides : 0.007)))) out[t >> 3]! |= 1 << (t & 7);
    }
    return out;
  }
}
