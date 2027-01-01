/**
 * Hair around the whole head. A style is a shell (how far down the hair
 * reaches at every angle) and tapered locks lying on it. Both are placed
 * around the head, so they can be seen from any side, and lag behind its
 * movement without any images.
 */
import type { CharacterData } from '../../core/types';
import { CX, clothRamp, edges, ellipse, fill, hairRamp, inside, lerp, mix, pen, poly, rgba, spline, stroke, type Ctx, type Pt, type Ramp, type Shape } from './kit';
import { BAND, hairFill, hairPaint, hairSides, paintLock, paintShine, type HairPaint } from './paint';
import { Seen, around, curve, project, wrapAngle, type Surface, type Vec3, type View } from './space';

/** How far hair is pushed right now, in drawing units. */
export interface HairMotion {
  /** Sideways push along the lock and extra at its tip. */
  x: number;
  tip: number;
  /** Size of the ripple running through the locks, and its clock. */
  wave: number;
  clock: number;
  /** The same push for the fringe, which is short and settles sooner. */
  fringe?: number;
  /** Up and down, at the tips. */
  bob?: number;
  /** How far the tips lag behind a turn, in radians around the head. */
  spin: number;
  /** Soft shading instead of flat tones. */
  painted?: boolean;
}

interface Lock {
  /** Along the shell, root to tip: degrees around the head (0 the front, 90 the viewer's right), height, distance off the shell. */
  on?: (readonly [deg: number, y: number, lift?: number])[];
  /** Or places in space, for tails and spikes. */
  at?: Vec3[];
  w: number;
  /** How freely it swings: about 1 for a long lock, less for bangs. */
  free?: number;
  /** Straight-sided point that is widest at the root. */
  spike?: boolean;
  /** Starts as a point, growing out of the hair above. */
  fine?: boolean;
  /** Has lost its color. */
  gray?: boolean;
  /** Grows out of the hair around it: ink only toward the end. */
  layer?: boolean;
  /** Stays full almost to the tip. */
  sleek?: boolean;
  /** Blunt end, for straight-cut hair. */
  cut?: boolean;
}

interface HairStyle {
  /** Where the shell ends, by degrees from the front. The same on both sides unless `left` is given. */
  hem: readonly (readonly [deg: number, y: number])[];
  left?: readonly (readonly [deg: number, y: number])[];
  /** Thickness of the hair against the usual shell. */
  volume?: number;
  /** Locks over the forehead and beside the face. */
  locks: Lock[];
  /** Pointed ends along the hem: how long, how wide. */
  tips?: readonly [length: number, width: number];
  /** Sideways curl of the ends. */
  curl?: number;
  /** Where the hair parts, in degrees. */
  part?: number;
  /** Worn behind the ears, so they show from the side. */
  tuck?: boolean;
  /** Bobbles holding tails. */
  ties?: Vec3[];
  /** Single loose locks standing off the outline: degrees, height, how far off, how long. */
  wisps?: readonly (readonly [deg: number, y: number, off: number, length: number])[];
  /** Drawn on the shell instead of strands. */
  grain?: 'curls' | 'stubble';
  shell?: Surface;
}

const flip = (l: Lock): Lock => ({
  ...l,
  ...(l.on ? { on: l.on.map(([d, y, lift]) => [-d, y, lift] as const) } : {}),
  ...(l.at ? { at: l.at.map(([x, y, z]) => [-x, y, z] as const) } : {}),
});
const both = (...locks: Lock[]): Lock[] => locks.flatMap((l) => [l, flip(l)]);

/** A point standing off the skull: compass angle, how steep, how long. */
function spike(deg: number, up: number, length: number, w = 84): Lock {
  const [a, e] = [(deg * Math.PI) / 180, (up * Math.PI) / 180];
  const place = (r: number, bend: number): Vec3 => [
    r * Math.cos(e) * Math.sin(a), 232 - r * Math.sin(e + bend) * 0.98, -8 + r * Math.cos(e) * Math.cos(a),
  ];
  return { at: [place(84, 0), place(118 + length * 0.3, 0), place(130 + length * 0.7, 0.06), place(134 + length, 0.2)], w, free: 0.12, spike: true };
}

/** How much hair at a height swings: nothing on the skull, more toward the ends. */
const loose = (y: number): number => Math.min(1, Math.max(0, (y - 330) / 480));

/**
 * A ring of curved locks lying over each other. Each sweeps away from the face and its end lifts off the head,
 * so it breaks the outline at the sides and lies on the hair in front.
 */
function layer(degs: readonly number[], y0: number, y1: number, w: number, lift: number, sweep: number): Lock[] {
  return degs.map((d, i) => {
    const wild = Math.sin(d * 1.7 + y1) * 0.5 + 0.5;
    const s = sweep * (Math.abs(d) > 165 ? (i % 2 ? 1 : -1) : Math.sign(d)) * (0.7 + 0.6 * wild);
    const [a, b] = [y0 + 14 * wild, y1 + 30 * (wild - 0.5)];
    return {
      on: [[d - s * 0.5, a, 1], [d - s * 0.1, a + (b - a) * 0.42, 9], [d + s * 0.3, a + (b - a) * 0.8, 8 + lift * 0.3], [d + s, b, lift * (0.7 + 0.6 * wild)]],
      w: w * (0.85 + 0.3 * wild),
      free: 0.2,
      layer: true,
    };
  });
}

/** Large locks down the back of the head, from the crown to `y`. */
function backs(y: number, w: number, lift: number, wave = 0): Lock[] {
  return ([[122, 0.94], [-122, 0.9], [150, 1], [-154, 0.96], [178, 1.03]] as const).map(([d, k], i) => {
    const s = (i % 2 ? -1 : 1) * (4 + wave);
    const end = 110 + (y - 110) * k;
    const at = (t: number) => 110 + (end - 110) * t;
    return { on: [[d * 0.97, 108, 1], [d + s * 0.6, at(0.3), 4], [d - s, at(0.62), 5], [d + s * 0.8, at(0.86), 5 + lift * 0.5], [d - s * 0.4, end, lift]], w, free: loose(y) * 0.95, layer: true, sleek: true };
  });
}

/** Round from the crown down to the widest height, then through the given keys. */
const crowned = (top: number, wide: number, w: number, keys: [number, number][] = []) =>
  curve([
    ...[0, 0.12, 0.24, 0.36, 0.5, 0.64, 0.78, 0.9, 1].map((k) => [top + (wide - top) * (1 - Math.cos((k * Math.PI) / 2)), w * Math.sin((k * Math.PI) / 2) ** 0.94] as const),
    ...keys,
  ]);

const SHELL: Surface = {
  half: crowned(90, 270, 143, [[350, 148], [450, 158], [540, 176], [640, 192], [760, 198], [900, 196]]),
  front: crowned(90, 260, 132, [[350, 130], [450, 124], [540, 122], [600, 128], [660, 138], [730, 152], [800, 156], [900, 146]]),
  back: crowned(90, 270, -154, [[380, -150], [450, -140], [540, -140], [640, -156], [760, -160], [900, -150]]),
};

/** Close to the skull, for shaved hair. */
const SKULL: Surface = {
  half: curve([[110, 0], [111.5, 24], [118, 48], [132, 76], [158, 98], [200, 113], [260, 118], [340, 118], [440, 96]]),
  front: curve([[110, 0], [111.5, 22], [118, 44], [132, 70], [158, 94], [200, 112], [260, 122], [340, 118], [440, 100]]),
  back: curve([[110, 0], [111.5, -26], [118, -54], [132, -84], [158, -108], [210, -128], [290, -138], [340, -130], [390, -100], [440, -60]]),
};

/** Cut close at the neck. */
const SHORT: Surface = {
  half: crowned(90, 260, 142, [[330, 136], [390, 122], [450, 104], [500, 98]]),
  front: crowned(90, 250, 132, [[350, 128], [450, 110], [500, 104]]),
  back: crowned(90, 260, -153, [[330, -144], [390, -116], [440, -88], [500, -78]]),
};

const ball = (cy: number, ry: number, rx: number, rz: number): Surface => {
  const r = (y: number) => Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2));
  return { half: (y) => rx * r(y), front: (y) => rz * 0.74 * r(y), back: (y) => -rz * r(y) };
};

const STYLES: Record<string, HairStyle> = {
  // Long and layered, parted in the middle, with curtain bangs.
  'hair.long': {
    hem: [[0, 134], [10, 152], [24, 190], [42, 232], [61, 290], [70, 350], [73, 450], [75, 560], [80, 640], [100, 690], [140, 730], [180, 740]],
    tips: [230, 104],
    tuck: true,
    locks: [
      ...backs(800, 92, 6),
      { on: [[34, 150, 2], [66, 262, 5], [80, 390, 6], [66, 540, 7], [50, 700, 7], [45, 880, 3]], w: 66, free: 0.8 },
      { on: [[-34, 150, 2], [-66, 262, 5], [-80, 390, 6], [-64, 540, 7], [-49, 690, 7], [-47, 860, 3]], w: 70, free: 0.8 },
      // Curtains from the parting: one large sweep on each side, a shorter one inside it.
      { on: [[2, 98, 1], [22, 150, 4], [44, 222, 7], [56, 310, 7], [52, 420, 3]], w: 66, free: 0.34 },
      { on: [[-2, 98, 1], [-20, 150, 4], [-42, 222, 7], [-55, 316, 7], [-54, 440, 3]], w: 70, free: 0.34 },
      { on: [[1, 98, 1], [13, 158, 4], [30, 228, 7], [41, 286, 6], [45, 346, 4]], w: 60, free: 0.3 },
      { on: [[-1, 98, 1], [-9, 158, 4], [-23, 226, 7], [-32, 276, 7], [-34, 332, 4]], w: 64, free: 0.3 },
      { on: [[-1, 120, 2], [-15, 190, 6], [-34, 256, 9], [-46, 308, 9], [-49, 366, 7]], w: 26, free: 0.36 },
    ],
    wisps: [[-84, 250, 34, 260], [102, 330, 26, 240]],
  },
  // One length to the jaw, with a full fringe.
  'hair.bob': {
    hem: [[0, 190], [20, 200], [34, 236], [44, 350], [50, 470], [60, 508], [90, 512], [180, 506]],
    volume: 1.04,
    tips: [104, 78],
    curl: -5,
    locks: [
      ...backs(560, 88, 8),
      { on: [[42, 200, 2], [53, 310, 5], [54, 420, 6], [45, 540, 5]], w: 62, free: 0.4 },
      { on: [[-42, 200, 2], [-53, 310, 5], [-54, 424, 6], [-46, 548, 5]], w: 62, free: 0.4 },
      { on: [[4, 100, 2], [27, 166, 5], [43, 244, 7], [46, 344, 4]], w: 60, free: 0.24 },
      { on: [[-4, 100, 2], [-27, 166, 5], [-42, 244, 7], [-47, 348, 4]], w: 60, free: 0.24 },
      { on: [[-1, 100, 2], [-10, 170, 5], [-23, 246, 7], [-27, 330, 4]], w: 66, free: 0.27 },
      { on: [[2, 100, 2], [16, 170, 5], [25, 246, 7], [23, 334, 4]], w: 66, free: 0.27 },
      { on: [[0, 100, 2], [3, 176, 6], [1, 250, 8], [-6, 326, 5]], w: 66, free: 0.28 },
    ],
  },
  // Shoulder length and wavy, swept over from a side part.
  'hair.swept': {
    hem: [[0, 176], [18, 164], [32, 214], [42, 330], [48, 470], [60, 560], [90, 580], [140, 600], [180, 604]],
    volume: 1.02,
    tuck: true,
    part: 20,
    tips: [170, 92],
    curl: 13,
    locks: [
      ...backs(660, 90, 14, 5),
      { on: [[46, 200, 3], [60, 320, 9], [54, 440, 7], [68, 560, 15], [58, 664, 10]], w: 66, free: 0.6 },
      { on: [[-46, 200, 3], [-60, 320, 9], [-54, 440, 7], [-67, 552, 15], [-56, 650, 10]], w: 68, free: 0.6 },
      // The short side, then two broad sweeps across the forehead.
      { on: [[20, 98, 3], [32, 156, 7], [46, 236, 9], [49, 326, 7], [60, 420, 13]], w: 58, free: 0.32 },
      { on: [[18, 98, 3], [-4, 146, 7], [-32, 212, 10], [-49, 304, 9], [-58, 396, 14]], w: 74, free: 0.32 },
      { on: [[18, 100, 3], [6, 162, 7], [-14, 232, 9], [-30, 292, 8], [-43, 346, 12]], w: 66, free: 0.3 },
      { on: [[19, 104, 3], [14, 168, 6], [4, 232, 8], [-6, 282, 7], [-14, 328, 8]], w: 40, free: 0.3 },
    ],
    wisps: [[-82, 300, 30, 250]],
  },
  // Combed back into a knot, loose strands at the temples and the rest behind the ears to the shoulders.
  'hair.halfup': {
    hem: [[0, 170], [20, 180], [42, 218], [58, 276], [70, 340], [90, 390], [110, 450], [140, 490], [180, 496]],
    tips: [140, 88],
    tuck: true,
    locks: [
      { at: [[0, 196, -120], [2, 158, -160], [2, 114, -168], [0, 78, -144]], w: 88, free: 0.05 },
      { at: [[0, 140, -144], [26, 80, -170], [58, 54, -190]], w: 34, free: 0.2 },
      { at: [[0, 140, -144], [-22, 76, -174], [-50, 62, -200]], w: 34, free: 0.2 },
      ...backs(560, 100, 10, 4),
      { on: [[-4, 98, 3], [-28, 154, 9], [-48, 246, 13], [-57, 350, 12], [-60, 458, 8]], w: 46, free: 0.45 },
      { on: [[4, 98, 3], [28, 154, 9], [48, 246, 13], [57, 350, 12], [60, 458, 8]], w: 46, free: 0.45, gray: true },
    ],
  },
  // Parted in the middle, a long lock to each cheek, the rest pinned into a full low bun.
  'hair.updo': {
    hem: [[0, 176], [20, 186], [42, 224], [58, 280], [70, 320], [84, 342], [110, 362], [140, 376], [180, 384]],
    tips: [34, 60],
    tuck: true,
    locks: [
      { at: [[0, 290, -150], [20, 312, -182], [18, 352, -190], [0, 372, -164]], w: 52, free: 0.04 },
      { at: [[0, 286, -150], [-20, 308, -182], [-18, 348, -190], [0, 374, -164]], w: 52, free: 0.04 },
      { at: [[-24, 302, -176], [0, 326, -212], [24, 346, -186]], w: 54, free: 0.04 },
      { on: [[-3, 98, 3], [-22, 142, 9], [-44, 218, 13], [-56, 310, 11], [-56, 404, 7]], w: 62, free: 0.35 },
      { on: [[3, 98, 3], [22, 142, 9], [44, 218, 13], [56, 310, 11], [56, 404, 7]], w: 62, free: 0.35 },
      { on: [[-2, 100, 3], [-14, 138, 7], [-30, 196, 10], [-41, 262, 8], [-46, 318, 8]], w: 38, free: 0.3 },
      { on: [[2, 100, 3], [14, 138, 7], [30, 196, 10], [41, 262, 8], [46, 318, 8]], w: 38, free: 0.3 },
    ],
  },
  'hair.crop': {
    hem: [[0, 190], [20, 200], [36, 232], [50, 268], [66, 306], [82, 322], [96, 372], [120, 424], [180, 440]],
    tips: [84, 62],
    shell: SHORT,
    part: 14,
    volume: 1.05,
    locks: [
      // Loose ends at the crown.
      { at: [[8, 110, 0], [6, 74, -14], [-22, 46, -40], [-74, 50, -84]], w: 34, free: 0.2, spike: true },
      { at: [[14, 112, 0], [26, 80, 8], [62, 62, 28], [104, 84, 56]], w: 34, free: 0.2, spike: true },
      { at: [[-4, 112, -4], [-30, 88, -20], [-74, 76, -52], [-116, 100, -92]], w: 32, free: 0.2, spike: true },
      // Rings of locks from the neck up, each lying over the one below.
      ...layer([-172, -138, -108, 108, 138, 172], 270, 452, 64, 46, 18),
      ...layer([-156, -122, -90, 90, 122, 156, 184], 196, 368, 72, 54, 22),
      { on: [[56, 190, 3], [62, 262, 9], [60, 334, 9], [52, 406, 4]], w: 50, free: 0.2 },
      { on: [[-54, 190, 3], [-62, 262, 9], [-63, 330, 9], [-57, 394, 5]], w: 50, free: 0.2 },
      ...layer([-176, -134, -96, -70, 70, 98, 140], 140, 294, 72, 56, 24),
      // Bangs of different length and direction, two on top.
      { on: [[14, 100, 2], [30, 164, 8], [42, 240, 12], [37, 330, 6]], w: 58, free: 0.2 },
      { on: [[9, 100, 2], [-22, 154, 8], [-42, 226, 12], [-50, 312, 9]], w: 56, free: 0.2 },
      { on: [[11, 100, 2], [-6, 160, 8], [-22, 244, 12], [-36, 344, 6]], w: 60, free: 0.22 },
      { on: [[14, 100, 2], [21, 172, 8], [24, 250, 12], [13, 346, 5]], w: 60, free: 0.22 },
      { on: [[12, 100, 2], [4, 168, 9], [-5, 256, 13], [2, 366, 6]], w: 62, free: 0.24 },
      { on: [[12, 104, 4], [18, 150, 14], [34, 206, 18], [56, 250, 22]], w: 50, free: 0.2 },
      { on: [[10, 104, 4], [-8, 146, 14], [-16, 208, 18], [-6, 268, 18]], w: 48, free: 0.22 },
      ...layer([-146, -104, -62, 72, 112, 164], 104, 212, 66, 54, 26),
    ],
  },
  // Clumps fall forward from the crown, longer and shorter in turn; the ears show.
  'hair.layered': {
    hem: [[0, 190], [20, 200], [36, 236], [50, 290], [66, 322], [82, 330], [96, 372], [120, 414], [180, 430]],
    tips: [84, 62],
    shell: SHORT,
    volume: 1.05,
    part: 6,
    locks: [
      ...layer([-172, -138, -112, 112, 138, 172], 262, 416, 62, 34, 14),
      ...layer([-156, -122, -92, 92, 122, 156, 184], 180, 330, 72, 44, 18),
      ...both(
        { on: [[50, 170, 3], [64, 240, 7], [72, 310, 9], [80, 366, 10]], w: 50, free: 0.2 },
        { on: [[48, 190, 3], [57, 262, 8], [60, 340, 9], [57, 414, 4]], w: 30, free: 0.24 },
      ),
      { on: [[8, 106, 3], [32, 164, 12], [48, 236, 17], [56, 322, 14], [52, 412, 8]], w: 50, free: 0.26 },
      { on: [[8, 106, 3], [26, 166, 12], [37, 234, 16], [44, 306, 12]], w: 56, free: 0.24 },
      { on: [[2, 106, 3], [-28, 160, 12], [-44, 232, 17], [-55, 318, 14], [-54, 400, 8]], w: 52, free: 0.26 },
      { on: [[3, 106, 3], [-18, 160, 12], [-31, 230, 16], [-42, 322, 12]], w: 60, free: 0.24 },
      { on: [[7, 106, 3], [16, 168, 12], [21, 240, 17], [29, 336, 13]], w: 58, free: 0.24 },
      { on: [[4, 106, 3], [-8, 164, 12], [-15, 236, 17], [-10, 352, 13]], w: 62, free: 0.24 },
      { on: [[4, 106, 3], [3, 168, 12], [1, 240, 16], [-2, 346, 13]], w: 50, free: 0.24 },
      ...layer([-150, -108, 104, 146, 178], 106, 222, 68, 40, 20),
    ],
  },
  'hair.spiky': {
    hem: [[0, 190], [20, 200], [36, 236], [50, 290], [66, 316], [82, 328], [96, 372], [120, 420], [180, 436]],
    tips: [84, 66],
    shell: SHORT,
    locks: [
      ...[-150, -105, -60, -20, 20, 60, 105, 150].map((d, i) => spike(d, 62, 78 + (i % 3) * 14)),
      ...[-175, -135, -98, -62, 62, 98, 135, 175].map((d, i) => spike(d, 30, 74 + (i % 2) * 16)),
      ...[-155, -118, -84, 84, 118, 155].map((d, i) => spike(d, 2, 62 + (i % 2) * 12, 74)),
      spike(0, 88, 92),
      ...layer([-172, -138, -106, 106, 138, 172], 270, 446, 66, 44, 16),
      ...layer([-156, -120, -82, 82, 120, 156, 184], 190, 358, 74, 54, 20),
      ...both(
        { on: [[54, 200, 3], [63, 272, 8], [64, 340, 8], [68, 404, 8]], w: 44, free: 0.2 },
        { on: [[10, 112, 3], [32, 172, 9], [45, 240, 12], [48, 330, 13]], w: 60, free: 0.18 },
      ),
      { on: [[7, 112, 3], [19, 178, 9], [27, 248, 11], [27, 336, 8]], w: 64, free: 0.21 },
      { on: [[-6, 112, 3], [-16, 178, 9], [-25, 246, 11], [-31, 322, 8]], w: 62, free: 0.21 },
      { on: [[0, 112, 3], [3, 184, 8], [0, 262, 10], [-7, 358, 7]], w: 66, free: 0.24 },
    ],
  },
  'hair.twintails': {
    hem: [[0, 190], [20, 200], [34, 236], [46, 320], [60, 372], [90, 396], [130, 416], [180, 424]],
    tips: [70, 60],
    shell: SHORT,
    locks: [
      ...backs(452, 72, 6),
      ...both(
        { at: [[126, 214, -34], [206, 226, -48], [262, 360, -46], [250, 540, -30], [274, 742, -26]], w: 82, free: 1 },
        { at: [[126, 222, -28], [190, 270, -20], [222, 430, -6], [202, 590, 2], [214, 704, 4]], w: 66, free: 1 },
        { at: [[126, 212, -44], [196, 236, -84], [230, 380, -104], [222, 540, -90], [244, 690, -92]], w: 72, free: 1 },
        { on: [[42, 206, 3], [54, 310, 7], [52, 430, 8], [55, 560, 6]], w: 44, free: 0.55 },
        { on: [[3, 100, 2], [27, 164, 5], [42, 236, 7], [46, 336, 5]], w: 60, free: 0.22 },
      ),
      { on: [[2, 100, 2], [15, 170, 5], [26, 246, 7], [25, 330, 4]], w: 64, free: 0.25 },
      { on: [[-1, 100, 2], [-12, 170, 5], [-23, 244, 7], [-29, 326, 4]], w: 64, free: 0.25 },
      { on: [[0, 100, 2], [2, 180, 6], [3, 254, 8], [-4, 342, 5]], w: 62, free: 0.28 },
    ],
    ties: [[-138, 216, -36], [138, 216, -36]],
  },
  'hair.afro': {
    hem: [[0, 206], [16, 211], [26, 232], [32, 280], [38, 340], [56, 384], [90, 398], [180, 410]],
    shell: ball(226, 194, 202, 206),
    locks: [],
    grain: 'curls',
  },
  'hair.buzz': {
    hem: [[0, 206], [36, 214], [46, 226], [54, 300], [68, 316], [96, 330], [116, 400], [180, 420]],
    shell: SKULL,
    locks: [],
    grain: 'stubble',
  },
};

export const PORTRAIT_HAIR = Object.keys(STYLES);

const LAYERED = new Set(Object.values(STYLES).filter((s) => s.locks.some((l) => l.layer)));

const styleOf = (c: CharacterData): HairStyle | undefined => (c.parts.hair ? STYLES[c.parts.hair] : undefined);

/** Hats that sit over the head flatten the hair under them. */
const COVERING = new Set(['hat.cap', 'hat.capBack', 'hat.sun', 'hat.beanie', 'hat.wizard', 'hat.helmet', 'hat.flaps', 'hat.boonie']);
export const hatCovers = (c: CharacterData): boolean => COVERING.has(c.parts.hat ?? '');

const hems = new Map<HairStyle, [Curve, Curve]>();
type Curve = ReturnType<typeof curve>;
function hemOf(style: HairStyle): [Curve, Curve] {
  let hem = hems.get(style);
  if (!hem) {
    const right = curve(style.hem);
    hems.set(style, (hem = [style.left ? curve(style.left) : right, right]));
  }
  return hem;
}

const RAD = Math.PI / 180;

/** A hairstyle placed for one picture. */
interface Placed {
  style: HairStyle;
  seen: Seen;
  /** Height where the shell ends, by angle around the head. */
  hem(a: number): number;
  top: number;
  spin: number;
  /** Locks already worked out for this picture. */
  built: Map<Lock, Drawn>;
  tips?: Lock[];
  wisps?: Lock[];
  push(x: number, y: number, t: number, free: number, phase: number, fringe?: boolean): Pt;
  paint: HairPaint | null;
}

/** The hair is drawn in several goes; what they share is worked out once per picture. */
const placed = new WeakMap<HairMotion, Placed>();

function place(c: CharacterData, view: View, m: HairMotion): Placed | null {
  const before = placed.get(m);
  if (before) return before;
  const style = styleOf(c);
  if (!style) return null;
  const covered = hatCovers(c);
  const base = covered && style.grain === 'curls' ? SHELL : (style.shell ?? SHELL);
  const v = covered ? Math.min(1, style.volume ?? 1) : (style.volume ?? 1);
  const surface: Surface = v === 1 ? base : { half: (y) => base.half(y) * v, front: (y) => base.front(y) * v, back: (y) => base.back(y) * v };
  const [left, right] = hemOf(style);
  const p: Placed = {
    style,
    built: new Map(),
    seen: new Seen(surface, view),
    hem: (a) => {
      const d = wrapAngle(a) / RAD;
      return d < 0 ? left(-d) : right(d);
    },
    spin: m.spin,
    top: covered ? 205 : style.shell === SKULL ? 110 : style.grain === 'curls' ? 33 : 90,
    paint: m.painted ? hairPaint(hairRamp(c.tints.hair!).base) : null,
    push: (x, y, t, free, phase, fringe) => {
      const own = fringe && m.fringe !== undefined ? m.fringe * (t + t * t) : m.x * t + m.tip * t * t;
      const by = (own + m.wave * Math.sin(m.clock * 1.9 + phase - t * 1.7) * t * t) * free;
      return [x + by, y - Math.abs(by) * 0.08 * t + (m.bob ?? 0) * t * t * free];
    },
  };
  placed.set(m, p);
  return p;
}

/** Width of the ink around hair. The fill covers the inner half. */
const OUTLINE = 6.5;


const taper = (lock: Lock) => (t: number) => {
  if (lock.spike) return lock.w * Math.max(0.02, 1 - t * t * 0.35 - t * 0.65);
  if (t < 0.45) return lock.w * (lock.fine ? Math.sin((t / 0.45) * (Math.PI / 2)) ** 1.5 : 0.16 + 0.84 * Math.sin((t / 0.45) * (Math.PI / 2)));
  const u = (t - 0.45) / 0.55;
  return lock.w * (lock.cut ? 1 - 0.18 * u : Math.max(0.03, (1 - u) ** (lock.layer && !lock.sleek ? 1.05 : 0.72)));
};

/** Same direction for every outline, so shapes that overlap in one path add up instead of cutting holes. */
function clockwise(points: Pt[]): Pt[] {
  let area = 0;
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    area += x * ny - nx * y;
  });
  return area < 0 ? points.reverse() : points;
}

interface Drawn {
  lock: Lock;
  line: Pt[];
  left: Pt[];
  right: Pt[];
  shape: Shape;
  /** 1 facing the viewer, 0 at the edge, -1 on the far side. */
  near: number;
  /** Share of its length that shows; little when it points at the viewer. */
  long: number;
}

function build(p: Placed, lock: Lock): Drawn {
  let d = p.built.get(lock);
  if (!d) p.built.set(lock, (d = shapeLock(p, lock)));
  return d;
}

function shapeLock(p: Placed, lock: Lock): Drawn {
  const { view, surface } = p.seen;
  const n = 22;
  const line: Pt[] = [];
  const turn: number[] = [];
  const lag = (i: number) => -p.spin * (i / n) ** 1.5 * (lock.free ?? 0.5) * (lock.fine ? 0.35 : 1);
  let near = 0;
  const fringe = !!lock.on && !lock.fine && (lock.free ?? 0.5) < 0.4;
  const put = (v3: Vec3, facing: number, broad: number, i: number) => {
    const [x, y] = project(view, v3);
    const first = lock.on?.[0]?.[0] ?? lock.at![0]![0];
    line.push(p.push(x, y, i / n, lock.free ?? 0.5, first * 0.03 + lock.w * 0.05, fringe));
    turn.push(broad);
    near += facing / (n + 1);
  };
  if (lock.on) {
    const along = spline(lock.on.map(([d, y]) => [d, y] as Pt), n);
    const lifts = spline(lock.on.map(([, y, lift]) => [lift ?? 0, y] as Pt), n);
    along.forEach(([deg, y], i) => {
      const a = deg * RAD + lag(i);
      const r = Math.max(60, surface.half(y));
      const facing = Math.cos(a + view.yaw);
      // Lying on the shell, a lock is seen edge-on at the outline.
      // A hat presses the hair flat.
      const lift = lifts[i]![0] * (p.top > 150 ? Math.min(1, Math.max(0, (y - 200) / 80)) : 1);
      put(around(surface, a, y, 1 + lift / r), facing, 0.38 + 0.62 * Math.abs(facing), i);
    });
  } else {
    const flat = spline(lock.at!.map(([x, y]) => [x, y] as Pt), n);
    const deep = spline(lock.at!.map(([, y, z]) => [z, y] as Pt), n);
    flat.forEach(([x, y], i) => {
      const z = deep[i]![0];
      const [cos, sin] = [Math.cos(lag(i)), Math.sin(lag(i))];
      const at: Vec3 = [x * cos + z * sin, y, z * cos - x * sin];
      put(at, project(view, at)[2] / 150, 1, i);
    });
  }
  const width = taper(lock);
  const { left, right } = edges(line, (t) => width(t) * turn[Math.round(t * n)]!);
  // Both sides end in one point, so the ink runs out sharp.
  if (!lock.cut) left[n] = right[n] = line[n]!;
  const outline = [...left, ...[...right].reverse()];
  const [a, z] = [line[0]!, line[n]!];
  const full = lock.at ? Math.hypot(...lock.at[0]!.map((v, i) => v - lock.at![lock.at!.length - 1]![i]!)) : 1;
  const long = lock.at ? Math.hypot(a[0] - z[0], a[1] - z[1]) / full : 1;
  return { lock, line, left, right, shape: poly(clockwise(outline)), near, long };
}

/** Pointed ends all along the hem. */
function tipsOf(p: Placed): Lock[] {
  const { style } = p;
  if (!style.tips) return [];
  if (p.tips) return p.tips;
  const [length, w] = style.tips;
  const locks: Lock[] = [];
  const first = style.hem.find(([, y]) => y >= 390)?.[0] ?? 60;
  // Two layers: broad ends, then narrower ones between them.
  const count = 16;
  for (let i = 0; i < count; i++) {
    const wild = Math.sin(i * 7.31 + 1) * 0.5 + 0.5;
    const over = i % 2;
    const d = wrapAngle((first + 4 + ((356 - 2 * first) * (i + 0.5 * wild)) / count) * RAD) / RAD;
    const end = p.hem(d * RAD);
    const curl = (style.curl ?? 0) * (over ? 1 : -0.6);
    // Ends turn toward the middle of the back.
    const lean = Math.sign(d) * 5 * Math.sin((d * RAD) * 1) ** 2;
    const reach = end + length * (over ? 0.1 + 0.4 * wild : 0.36 + 0.34 * wild);
    const root = end - length * (over ? 0.75 : 0.5);
    locks.push({
      on: [[d, root, 1], [d + curl * 0.4, lerp(root, reach, 0.38), 2], [d + curl * 0.2 + lean * 0.4, lerp(root, reach, 0.7), 3 + Math.abs(curl) * 0.4], [d + curl + lean, reach, 2 + Math.abs(curl)]],
      w: w * (over ? 0.6 + 0.3 * wild : 0.95 + 0.4 * wild),
      free: loose(end) * 0.95,
      fine: true,
    });
  }
  return (p.tips = locks);
}

/** Edge of the shell on the near or far side, from the viewer's left to right. */
function hemLine(p: Placed, side: 'near' | 'far'): Pt[] {
  const { seen } = p;
  const { yaw } = seen.view;
  const points: Pt[] = [];
  const add = (b: number) => {
    const y = Math.max(p.top + 1, p.hem(b - yaw));
    const row = seen.row(y);
    // Folded to the outline where the hem dips under it.
    const at = side === 'near' ? Math.min(row.r, Math.max(row.l, b)) : b;
    const [x, py] = seen.at(at, y);
    points.push(p.push(x, py, loose(y), 0.9, 0));
  };
  const n = 60;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    add(side === 'near' ? lerp(-Math.PI / 2, Math.PI / 2, t) : lerp(-Math.PI / 2, (-3 * Math.PI) / 2, t));
  }
  return points;
}

/** Outline of the shell's near or far half. */
function shellShape(p: Placed, side: 'near' | 'far'): Shape {
  const { seen, top } = p;
  const end = (b: number) => p.hem(b - seen.view.yaw);
  const swing = (points: Pt[]) => points.map(([x, y]) => p.push(x, y, loose(y), 0.9, 0));
  const left = swing(seen.sides(top, Math.max(top + 2, end(-Math.PI / 2)), 6).left);
  const right = swing(seen.sides(top, Math.max(top + 2, end(Math.PI / 2)), 6).right);
  return poly(clockwise([...left, ...hemLine(p, side), ...right.reverse()]));
}

/** Bumps along the outline, for tight curls, as far down as the hair reaches there. */
function curlEdge(p: Placed): Pt[] {
  const all: Pt[] = [];
  for (let i = -100; i <= 100; i++) {
    const y = p.top + 1 + (391 - p.top) * (i / 100) ** 2;
    const row = p.seen.row(y);
    const b = i < 0 ? row.l : row.r;
    if (y < p.hem(b - p.seen.view.yaw) - 12) all.push(p.seen.at(b, y));
  }
  const out: Pt[] = [];
  let from: Pt | null = null;
  for (const at of all) {
    if (from && Math.hypot(at[0] - from[0], at[1] - from[1]) < 30) continue;
    out.push(at);
    from = at;
  }
  return out;
}

/** What the painted finish needs to know about the head it is on. */
interface Soft {
  paint: HairPaint;
  sides: CanvasGradient;
  /** Heights of the bands of light. */
  bands: number[];
}

/** Light where a lock passes a band. It lies along the lock, so it swings with it. */
function shineOn(ctx: Ctx, d: Drawn, soft: Soft): void {
  const n = d.line.length;
  const seed = (d.lock.on?.[0]?.[0] ?? d.lock.at![0]![0]) + d.lock.w;
  for (const y of soft.bands) {
    const i = d.line.findIndex(([, py], k) => k > 1 && py >= y + 9 * Math.sin(seed * 1.7));
    if (i < 2 || i > n - 4) continue;
    const step = Math.max(2, Math.hypot(d.line[i + 1]![0] - d.line[i]![0], d.line[i + 1]![1] - d.line[i]![1]));
    const w = Math.hypot(d.right[i]![0] - d.left[i]![0], d.right[i]![1] - d.left[i]![1]);
    paintShine(ctx, soft.paint, (u, v) => {
      const k = Math.min(n - 1.001, Math.max(0, i + v / step));
      const [j, t] = [Math.floor(k), k % 1];
      const at = (e: Pt[], c: 0 | 1) => lerp(e[j]![c], e[j + 1]![c], t);
      return [lerp(at(d.left, 0), at(d.right, 0), u), lerp(at(d.left, 1), at(d.right, 1), u)];
    }, seed, Math.min(1, w / 34));
  }
}

/** Locks share one outline: all lines first, all fills over them, then strands. Roots melt into the hair under them. */
function drawLocks(ctx: Ctx, drawn: Drawn[], r: Ramp, paint: string | CanvasGradient, tone: 'near' | 'far', color = r, fade = 0.06, soft: Soft | null = null): void {
  // A lock passing the edge of the head fades over to the other side.
  const seen = (d: Drawn) => (tone === 'far' ? 1 : Math.min(1, Math.max(0, (d.near + 0.04) / fade), Math.max(0, d.long * 30 - 20.5)));
  const each = (draw: (d: Drawn) => void) => {
    for (const d of drawn) {
      const alpha = seen(d);
      if (alpha <= 0) continue;
      if (alpha < 1) (ctx.save(), (ctx.globalAlpha = alpha));
      draw(d);
      if (alpha < 1) ctx.restore();
    }
  };
  each((d) => {
    const from = d.lock.spike ? Math.floor(d.line.length * 0.3) : d.lock.at ? 0 : Math.floor(d.line.length * (d.lock.layer ? 0.4 : d.lock.fine ? 0.3 : 0.2));
    const rim = [...d.left.slice(from), ...d.right.slice(from, d.lock.cut ? undefined : -1).reverse()];
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 7;
    stroke(ctx, poly(rim, false), color.line, OUTLINE);
    ctx.lineJoin = 'round';
  });
  each((d) => {
    fill(ctx, d.shape, paint);
    const n = d.line.length;
    if (d.lock.w < 12) return;
    if (soft) {
      paintLock(ctx, soft.paint, d, d.shape);
      // The hem's ends get this together with the shell.
      if (d.lock.on && !d.lock.fine) fill(ctx, d.shape, soft.sides);
      if (!d.lock.spike) shineOn(ctx, d, soft);
    }
    if (!soft) {
      // One hard shadow down the side away from the light. It starts as a point and takes over toward the tip.
      // The ends of the hem come out from under the shell halfway down.
      const from = Math.floor(n * (d.lock.fine ? 0.55 : 0.22));
      const strip: Pt[] = [];
      for (let i = from; i < n; i++) {
        const k = Math.min(1, ((i - from) / (n - from)) * 1.7);
        const [lx, ly] = d.left[i]!;
        const [ex, ey] = d.right[i]!;
        strip.push([lerp(ex, lx, 0.46 * k), lerp(ey, ly, 0.46 * k)]);
      }
      fill(ctx, poly([...d.right.slice(from), ...strip.reverse()]), color.shade);
      if (d.lock.on && d.lock.w > 50 && tone === 'near') flecks(ctx, lockPoint(d, 218), d.lock.w / 60, color.light, d.lock.w);
    }
    const side = (e: Pt[], a: number, width: number) => pen(ctx, e.slice(Math.floor(n * a)), width, color.line, 'root');
    side(d.right, d.lock.spike ? 0.3 : d.lock.layer ? 0.16 : 0.24, 4);
    side(d.left, d.lock.spike ? 0.3 : d.lock.layer ? 0.28 : 0.12, 4);
    // One line inside, where a big lock splits.
    if (!soft && d.lock.w > 50 && !d.lock.fine && !d.lock.spike && (d.lock.free ?? 0.5) > 0.32) pen(ctx, d.line.slice(Math.floor(n * 0.3), Math.floor(n * 0.82)).map(([x, y], i, all): Pt => {
      const l = d.left[Math.floor(n * 0.3) + i]!;
      return [lerp(x, l[0], 0.35 - (0.2 * i) / all.length), lerp(y, l[1], 0.35 - (0.2 * i) / all.length)];
    }), 3, color.line);
  });
}

/** Where a lock passes a height: a point `u` across it (-0.5 to 0.5) and `v` further down. */
function lockPoint(d: Drawn, y: number): ((u: number, v: number) => Pt) | null {
  const n = d.line.length;
  const at = d.line.findIndex(([, py]) => py >= y);
  if (at < 3 || at > n * 0.75) return null;
  const step = Math.max(2, Math.hypot(d.line[at]![0] - d.line[at - 1]![0], d.line[at]![1] - d.line[at - 1]![1]));
  return (u, v) => {
    const i = Math.min(n - 1.001, Math.max(0, at + v / step));
    const [k, t] = [Math.floor(i), i % 1];
    const side = (e: Pt[]): Pt => [lerp(e[k]![0], e[k + 1]![0], t), lerp(e[k]![1], e[k + 1]![1], t)];
    const [l, r] = [side(d.left), side(d.right)];
    return [lerp(l[0], r[0], u + 0.5), lerp(l[1], r[1], u + 0.5)];
  };
}

/** Light on hair: a few slanted flecks of uneven length, joined near the middle. */
function flecks(ctx: Ctx, at: ((u: number, v: number) => Pt) | null, size: number, color: string, seed: number): void {
  if (!at) return;
  const lean = 0.12;
  FLECKS.forEach(([u, v0, v1, w], i) => {
    const [a, b] = [v0 * size * (0.8 + 0.4 * Math.abs(Math.sin(seed + i * 2.1))), v1 * size * (0.8 + 0.4 * Math.abs(Math.cos(seed + i * 1.7)))];
    const m = lerp(a, b, 0.45);
    fill(ctx, poly([at(u - lean, a), at(u + w, m), at(u + lean, b), at(u - w, m + 3)]), color);
  });
}
const FLECKS = [[-0.3, -8, 20, 0.05], [-0.19, -17, 30, 0.07], [-0.08, -24, 14, 0.06], [0.03, -12, 34, 0.07], [0.14, -26, 8, 0.055]] as const;

/** Lines, shadows and light that run down the shell on the near side. */
function drawStrands(ctx: Ctx, p: Placed, r: Ramp, soft: Soft | null): void {
  const { seen, style, top } = p;
  const { yaw } = seen.view;
  const part = (style.part ?? 0) * RAD;
  /** Points at one angle around the head, where they face the viewer. */
  const down = (a: number, y0: number, y1: number, drift = 0): Pt[] | null => {
    const out: Pt[] = [];
    for (let i = 0; i <= 5; i++) {
      const y = lerp(y0, y1, i / 5);
      const b = wrapAngle(a + (drift * RAD * i) / 5 + yaw);
      if (Math.abs(b) > 1.45) return null;
      const [x, py] = seen.at(b, y);
      out.push(p.push(x, py, loose(y), 0.9, 0));
    }
    return out;
  };
  const line = (a: number, y0: number, y1: number, width: number, color: string, drift = 0, taper: 'both' | 'end' = 'both') => {
    const points = down(a, y0, y1, drift);
    if (points) pen(ctx, points, width, color, taper);
  };
  if (soft) {
    fill(ctx, (q) => q.rect(-200, 0, 1300, 1000), soft.sides);
    for (const [k, y] of soft.bands.entries()) for (let i = 0; i < 30; i++) {
      const [a, b] = [i * 12 * RAD, (i * 12 + 11 + 2.5 * Math.sin(i * 2.9)) * RAD].map((v) => wrapAngle(v + yaw)) as [number, number];
      if (Math.max(Math.abs(a), Math.abs(b)) > 1.42 || a > b || y > p.hem(a - yaw) - 20) continue;
      const mid = y + 8 * Math.sin(i * 4.3 + k);
      paintShine(ctx, soft.paint, (u, v) => {
        const [x, py] = seen.at(lerp(a, b, u), mid + v);
        return p.push(x, py, loose(mid + v), 0.9, 0);
      }, i + k * 7, 0.55 + 0.45 * Math.cos((a + b) / 2));
    }
  }
  const plain = !LAYERED.has(style);
  if (!soft && plain && top < 150) for (let i = 0; i < 9; i++) {
    // The band of light, broken into clusters, where no lock lies over it.
    const a = wrapAngle((i * 40 + 20) * RAD);
    const b = wrapAngle(a + yaw);
    if (Math.abs(b) > 1.05 || Math.abs(a) < 0.7 || p.hem(a) < 250) continue;
    const y = 206 + 12 * Math.sin(i * 2.4);
    flecks(ctx, (u, v) => p.push(...seen.at(b + u * 0.42, y + v), loose(y), 0.9, 0), 1.15, r.light, i);
  }
  if (soft || plain) for (let i = 0; i < 12; i++) {
    const a = wrapAngle((i * 30 + 9 * Math.sin(i * 3.3)) * RAD);
    const wild = Math.sin(i * 12.7) * 0.5 + 0.5;
    const end = p.hem(a);
    // A few long tapered lines from the crown, and from under the band of light.
    if (top < 150 && (soft || Math.abs(a) > 1)) line(a, 100 + 16 * wild, Math.min(end - 6, 170 + 50 * wild), soft ? 1.8 : 3, r.line, 0, 'end');
    if (end < 340) continue;
    const y0 = 262 + 90 * wild;
    if (i % 2 || end > 560) line(a, y0, lerp(y0, end + 40, 0.7 + 0.3 * wild), soft ? 1.9 : 3.4, r.line, 3 * Math.sin(i));
    // Hair underneath, showing between the big locks lower down.
    if (i % 2 === 0) {
      const y1 = lerp(300, end, 0.3 + 0.3 * wild);
      const left = down(a, y1, end + 90, -5);
      const right = down(a, y1, end + 90, 8);
      if (left && right) fill(ctx, poly([...left, ...right.reverse()]), soft ? rgba(soft.paint.under, 0.28) : r.shade);
    }
  }
}

/** The parting, over the crown. */
function drawPart(ctx: Ctx, p: Placed, r: Ramp): void {
  if (!p.style.locks.some((l) => l.on)) return;
  for (const [a, y0, y1] of [[(p.style.part ?? 0) * RAD, 95, 128], [Math.PI, 96, 150]] as const) {
    if (Math.cos(a + p.seen.view.yaw) < 0.15) continue;
    pen(ctx, [0, 0.35, 0.7, 1].map((t) => p.seen.at(a + p.seen.view.yaw, lerp(y0, y1, t))), 4.2, r.line);
  }
}

/** Loose locks standing off the outline. */
function wispsOf(p: Placed): Lock[] {
  return (p.wisps ??= (p.style.wisps ?? []).map(([deg, y, off, length]) => ({
    on: [[deg, y, 0], [deg, y + length * 0.3, off * 0.8], [deg, y + length * 0.68, off], [deg, y + length, off * 0.35]],
    w: 15,
    free: 0.9,
    fine: true,
  })));
}

function softOf(ctx: Ctx, p: Placed): Soft | null {
  if (!p.paint || p.style.grain) return null;
  const row = p.seen.row(300);
  const end = p.hem(Math.PI);
  return {
    paint: p.paint,
    sides: hairSides(ctx, p.paint, p.seen.at(row.l, 300)[0], p.seen.at(row.r, 300)[0]),
    bands: end > 560 || p.style.locks.some((l) => l.at && !l.spike) ? [BAND, lerp(BAND, Math.max(end, 640), 0.72)] : [BAND],
  };
}

/** The far side: hair behind the face and body. */
export function drawHairBack(ctx: Ctx, c: CharacterData, m: HairMotion, view: View): void {
  underHat(ctx, c, () => farHair(ctx, c, m, view));
}

/** Nothing sticks out above a hat. */
function underHat(ctx: Ctx, c: CharacterData, draw: () => void): void {
  const y = c.parts.hat === 'hat.wizard' || c.parts.hat === 'hat.sun' ? 236 : 200;
  if (hatCovers(c)) inside(ctx, (p) => {
    p.rect(-200, y, 1300, 1000);
    // Bunches beside the head stay whole, unless a wide brim covers them.
    if (y > 200) return;
    p.rect(-200, 0, CX + 50, y);
    p.rect(CX + 150, 0, 800, y);
  }, draw);
  else draw();
}

function farHair(ctx: Ctx, c: CharacterData, m: HairMotion, view: View): void {
  const p = place(c, view, m);
  if (!p) return;
  const r = hairRamp(c.tints.hair!);
  if (p.style.grain === 'stubble') return;
  const covered = hatCovers(c);
  const locks = [...p.style.locks.filter((l) => !(covered && l.spike)), ...tipsOf(p)].map((l) => build(p, l));
  const tails = locks.filter((d) => d.lock.at && d.near <= 0.02);
  const rest = locks.filter((d) => !d.lock.at && d.near <= 0.1);
  const mass = shellShape(p, 'far');
  if (p.style.grain === 'curls' && !covered) {
    for (const [x, y] of curlEdge(p)) stroke(ctx, ellipse(x, y, 19, 19), r.line, OUTLINE);
    for (const [x, y] of curlEdge(p)) fill(ctx, ellipse(x, y, 19, 19), r.shade);
  }
  const inner = p.paint ? mix(p.paint.under, r.shade, 0.35) : mix(r.shade, r.deep, 0.25);
  stroke(ctx, mass, r.line, OUTLINE);
  for (const d of rest) stroke(ctx, d.shape, r.line, OUTLINE);
  drawLocks(ctx, rest, r, inner, 'far', { ...r, shade: inner });
  fill(ctx, mass, inner);
  // Tails and spikes stand clear of the head, in the light.
  const soft = softOf(ctx, p);
  drawLocks(ctx, tails, r, soft ? hairFill(ctx, soft.paint, 700) : r.base, 'far', r, 0.06, soft);
}

/** Shadow the hair throws on the face. Call it clipped to the face. */
export function castHair(ctx: Ctx, c: CharacterData, m: HairMotion, view: View, color: string): void {
  const p = place(c, view, m);
  if (!p || p.style.grain === 'stubble') return;
  ctx.save();
  ctx.translate(2, 10);
  fill(ctx, shellShape(p, 'near'), color);
  for (const l of p.style.locks) {
    const d = build(p, l);
    if (d.near > 0.05 && l.w > 12) fill(ctx, d.shape, color);
  }
  ctx.restore();
}

/** The near side: over the face, the shoulders or the back. */
export function drawHairFront(ctx: Ctx, c: CharacterData, m: HairMotion, view: View, ears: (tucked: boolean) => void): void {
  underHat(ctx, c, () => nearHair(ctx, c, m, view, ears));
}

function nearHair(ctx: Ctx, c: CharacterData, m: HairMotion, view: View, ears: (tucked: boolean) => void): void {
  const p = place(c, view, m);
  if (!p) return ears(false);
  const r = hairRamp(c.tints.hair!);
  const covered = hatCovers(c);
  const { grain } = p.style;
  const end = Math.max(420, p.hem(Math.PI));
  const soft = softOf(ctx, p);
  const paint = soft ? hairFill(ctx, soft.paint, end) : r.base;
  const near = (l: Lock) => {
    const d = build(p, l);
    return d.near > (l.at ? 0.02 : -0.04) ? [d] : [];
  };
  const shell = shellShape(p, 'near');
  const tips = tipsOf(p).flatMap(near);
  const locks = [...wispsOf(p), ...p.style.locks.filter((l) => !(covered && l.spike))].flatMap(near);
  if (grain === 'curls' && !covered) {
    const bumps = curlEdge(p);
    for (const [x, y] of bumps) stroke(ctx, ellipse(x, y, 19, 19), r.line, OUTLINE);
    stroke(ctx, shell, r.line, OUTLINE);
    for (const [x, y] of bumps) fill(ctx, ellipse(x, y, 19, 19), r.base);
  }
  // Ends first, then the shell over their roots, then what lies on top.
  if (!(grain === 'curls' && !covered)) stroke(ctx, shell, r.line, OUTLINE);
  for (const d of locks) if (d.lock.on && d.lock.w > 12 && d.near > 0.1) stroke(ctx, d.shape, r.line, OUTLINE);
  for (const d of tips) if (d.near > -0.03) stroke(ctx, d.shape, r.line, OUTLINE);
  drawLocks(ctx, tips, r, paint, 'near', r, 0.01, soft);
  fill(ctx, shell, paint);
  inside(ctx, (q) => { shell(q); for (const d of tips) d.shape(q); }, () => {
    if (grain === 'curls') drawCurls(ctx, p, r);
    else if (grain === 'stubble') drawStubble(ctx, p, r);
    else drawStrands(ctx, p, r, soft);
  });
  ears(!!p.style.tuck);
  if (grain) return;
  locks.sort((a, b) => Number(!!a.lock.on) - Number(!!b.lock.on) || (a.lock.at && b.lock.at ? a.near - b.near : 0));
  drawLocks(ctx, locks.filter((d) => !d.lock.gray), r, paint, 'near', r, 0.015, soft);
  const gray = locks.filter((d) => d.lock.gray);
  if (gray.length) {
    const faded = hairRamp(mix(r.base, '#e9e6f2', 0.6));
    drawLocks(ctx, gray, faded, faded.base, 'near', faded, 0.015, soft);
  }
  if (!covered) drawPart(ctx, p, r);
}

/** Small coils, lit from above. */
function drawCurls(ctx: Ctx, p: Placed, r: Ramp): void {
  for (let row = 0; row < 11; row++) {
    const y = 48 + row * 34;
    const n = Math.max(5, Math.round((p.seen.surface.half(y) * Math.PI * 2) / 36));
    for (let i = 0; i < n; i++) {
      const b = wrapAngle(((i + (row % 2) * 0.5) / n) * Math.PI * 2 + p.seen.view.yaw);
      if (Math.abs(b) > 1.4) continue;
      const [x, py] = p.seen.at(b, y);
      const s = ((i + row) % 2 ? 1 : -1) * Math.cos(b);
      const dy = py + 5 * Math.sin(i * 3.7 + row);
      pen(ctx, [[x - 11 * s, dy + 3], [x - 3 * s, dy - 8], [x + 9 * s, dy - 3], [x + 6 * s, dy + 8]], 3, row < 4 ? rgba(r.light, 0.9) : r.shade);
    }
  }
}

/** Short, even hair: a soft light on the skull and fine dots. */
function drawStubble(ctx: Ctx, p: Placed, r: Ramp): void {
  if (p.paint) {
    const g = ctx.createRadialGradient(CX - 30, 150, 6, CX - 30, 150, 120);
    g.addColorStop(0, rgba(mix(r.light, '#ffffff', 0.25), 0.55));
    g.addColorStop(1, rgba(r.light, 0));
    ctx.fillStyle = g;
    ctx.fillRect(CX - 170, 100, 340, 230);
  }
  for (let row = 0; row < 27; row++) {
    const y = 116 + row * 11;
    const n = Math.round(p.seen.surface.half(y) * 0.5);
    for (let i = 0; i < n; i++) {
      const b = wrapAngle(((i + (row % 2) * 0.5) / n) * Math.PI * 2 + p.seen.view.yaw);
      if (Math.abs(b) > 1.5) continue;
      const [x, py] = p.seen.at(b, y);
      fill(ctx, poly([[x - 1, py], [x + 1.2, py], [x + 0.6, py + 5], [x - 0.6, py + 5]]), rgba(r.line, 0.3));
    }
  }
}

/** Bows holding the tails, those nearer or further than the head. */
export function drawHairTies(ctx: Ctx, c: CharacterData, view: View, near: boolean): void {
  const ties = styleOf(c)?.ties;
  if (!ties || hatCovers(c)) return;
  const r = clothRamp(c.tints.accent!);
  for (const at of ties) {
    const [x, y, z] = project(view, at);
    if (z > -40 !== near) continue;
    const s = Math.sign(x - CX) || 1;
    const k = 0.55 + 0.45 * Math.abs(view.cos);
    for (const dy of [-1, 1]) {
      const wing: Shape = (p) => {
        p.moveTo(x, y);
        p.quadraticCurveTo(x - s * 10 * k, y + dy * 44, x + s * 8 * k, y + dy * 50);
        p.quadraticCurveTo(x + s * 36 * k, y + dy * 36, x, y);
      };
      fill(ctx, wing, dy < 0 ? r.base : r.shade);
      stroke(ctx, wing, r.line, 2);
    }
    fill(ctx, ellipse(x, y, 9 * k, 11), r.light);
    stroke(ctx, ellipse(x, y, 9 * k, 11), r.line, 2);
  }
}
