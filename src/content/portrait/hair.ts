/**
 * Hair around the whole head. A style is a shell (how far down the hair
 * reaches at every angle) and tapered locks lying on it. Both are placed
 * around the head, so they can be seen from any side, and lag behind its
 * movement without any images.
 */
import type { CharacterData } from '../../core/types';
import { CX, clothRamp, edges, ellipse, fill, hairRamp, inside, lerp, mix, pen, poly, rgba, spline, stroke, vertical, type Ctx, type Pt, type Ramp, type Shape } from './kit';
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
    hem: [[0, 186], [20, 200], [42, 232], [61, 290], [70, 350], [73, 450], [75, 560], [80, 640], [100, 672], [140, 704], [180, 720]],
    tips: [190, 70],
    tuck: true,
    locks: both(
      { on: [[34, 170, 2], [63, 262, 4], [77, 380, 5], [63, 520, 5], [48, 680, 6], [46, 866, 3]], w: 54, free: 0.8 },
      { on: [[30, 164, 2], [61, 250, 4], [73, 360, 6], [58, 520, 6], [35, 670, 7], [31, 812, 4]], w: 50, free: 0.75 },
      { on: [[8, 112, 1], [32, 172, 3], [51, 244, 5], [64, 320, 5], [74, 408, 4]], w: 38, free: 0.34 },
      { on: [[5, 110, 1], [25, 172, 3], [41, 236, 5], [49, 288, 5], [55, 338, 4]], w: 40, free: 0.32 },
      { on: [[3, 109, 1], [18, 172, 3], [29, 236, 5], [35, 288, 5], [37, 334, 4]], w: 40, free: 0.3 },
      { on: [[2, 108, 1], [11, 170, 3], [20, 230, 5], [26, 282, 5], [28, 324, 4]], w: 38, free: 0.3 },
      { on: [[1, 108, 1], [6, 160, 3], [13, 222, 5], [18, 272, 5], [20, 310, 4]], w: 28, free: 0.3 },
      { on: [[8, 190, 4], [19, 250, 6], [30, 306, 6], [36, 352, 5]], w: 6, free: 0.36 },
      { on: [[4, 176, 4], [11, 236, 6], [16, 290, 6], [15, 338, 5]], w: 6, free: 0.36 },
    ),
  },
  // One length to the jaw, with a full fringe.
  'hair.bob': {
    hem: [[0, 190], [20, 200], [34, 236], [44, 350], [50, 470], [60, 508], [90, 512], [180, 506]],
    volume: 1.04,
    tips: [92, 40],
    curl: -4,
    locks: [
      ...both(
        { on: [[40, 210, 2], [49, 320, 4], [51, 430, 5], [45, 536, 4]], w: 44, free: 0.4 },
        { on: [[4, 108, 2], [26, 170, 5], [39, 244, 6], [43, 326, 4]], w: 40, free: 0.24 },
        { on: [[3, 108, 2], [19, 172, 5], [29, 246, 6], [31, 318, 4]], w: 40, free: 0.26 },
        { on: [[2, 108, 2], [11, 172, 5], [17, 246, 6], [18, 320, 4]], w: 40, free: 0.28 },
      ),
      { on: [[0, 108, 2], [4, 176, 5], [6, 250, 6], [2, 322, 4]], w: 38, free: 0.28 },
      { on: [[0, 108, 2], [-3, 180, 5], [-7, 250, 6], [-6, 330, 4]], w: 26, free: 0.3 },
    ],
  },
  // Shoulder length and wavy, swept over from a side part.
  'hair.swept': {
    hem: [[0, 186], [18, 186], [32, 224], [42, 330], [48, 470], [60, 560], [90, 580], [140, 600], [180, 604]],
    volume: 1.02,
    tuck: true,
    part: 20,
    tips: [150, 54],
    curl: 13,
    locks: [
      ...both(
        { on: [[40, 210, 3], [50, 330, 8], [45, 440, 6], [55, 540, 12], [47, 640, 8]], w: 46, free: 0.55 },
        { on: [[52, 230, 4], [62, 360, 10], [57, 480, 8], [69, 580, 16], [62, 660, 12]], w: 48, free: 0.6 },
      ),
      { on: [[20, 108, 3], [32, 160, 7], [44, 240, 9], [47, 330, 7], [57, 410, 14]], w: 40, free: 0.32 },
      { on: [[20, 108, 3], [28, 164, 7], [35, 238, 8], [41, 304, 9], [52, 350, 15]], w: 36, free: 0.32 },
      { on: [[18, 108, 3], [-2, 150, 7], [-26, 214, 10], [-41, 298, 9], [-55, 372, 15]], w: 50, free: 0.32 },
      { on: [[18, 110, 3], [2, 158, 7], [-16, 222, 9], [-29, 290, 8], [-42, 342, 13]], w: 48, free: 0.3 },
      { on: [[18, 112, 3], [7, 166, 6], [-6, 228, 8], [-16, 286, 7], [-27, 328, 10]], w: 42, free: 0.3 },
      { on: [[18, 114, 3], [12, 170, 5], [4, 226, 7], [-4, 276, 6], [-9, 318, 7]], w: 32, free: 0.3 },
      { on: [[17, 130, 5], [13, 200, 8], [3, 262, 9], [2, 330, 8]], w: 8, free: 0.36 },
    ],
  },
  'hair.crop': {
    hem: [[0, 190], [20, 200], [36, 232], [50, 268], [66, 306], [82, 322], [96, 372], [120, 424], [180, 440]],
    tips: [74, 34],
    shell: SHORT,
    part: 14,
    locks: [
      { on: [[14, 108, 2], [30, 168, 6], [41, 236, 8], [43, 312, 5]], w: 40, free: 0.2 },
      { on: [[14, 108, 2], [21, 172, 6], [28, 240, 8], [27, 306, 5]], w: 40, free: 0.22 },
      { on: [[13, 108, 2], [11, 172, 6], [12, 242, 8], [7, 314, 5]], w: 42, free: 0.24 },
      { on: [[12, 108, 2], [0, 166, 6], [-6, 236, 8], [-12, 304, 5]], w: 44, free: 0.24 },
      { on: [[11, 108, 2], [-12, 160, 6], [-22, 230, 8], [-28, 306, 5]], w: 44, free: 0.22 },
      { on: [[10, 108, 2], [-24, 158, 6], [-37, 226, 8], [-43, 304, 5]], w: 42, free: 0.2 },
      ...both(
        { on: [[52, 200, 3], [58, 270, 6], [60, 330, 6], [56, 384, 2]], w: 30, free: 0.2 },
        { on: [[62, 190, 3], [70, 260, 7], [74, 316, 7], [73, 356, 5]], w: 32, free: 0.2 },
      ),
    ],
  },
  'hair.spiky': {
    hem: [[0, 190], [20, 200], [36, 236], [50, 290], [66, 316], [82, 328], [96, 372], [120, 420], [180, 436]],
    tips: [70, 40],
    shell: SHORT,
    locks: [
      ...[-150, -105, -60, -20, 20, 60, 105, 150].map((d, i) => spike(d, 62, 78 + (i % 3) * 14)),
      ...[-175, -135, -98, -62, 62, 98, 135, 175].map((d, i) => spike(d, 30, 74 + (i % 2) * 16)),
      ...[-155, -118, -84, 84, 118, 155].map((d, i) => spike(d, 2, 62 + (i % 2) * 12, 74)),
      spike(0, 88, 92),
      ...both(
        { on: [[10, 116, 3], [32, 176, 9], [44, 240, 12], [48, 314, 14]], w: 42, free: 0.18 },
        { on: [[8, 116, 3], [22, 180, 9], [31, 246, 11], [34, 322, 9]], w: 42, free: 0.2 },
        { on: [[6, 116, 3], [13, 180, 8], [17, 250, 10], [21, 330, 7]], w: 42, free: 0.22 },
        { on: [[56, 210, 3], [64, 280, 8], [66, 340, 8], [70, 396, 8]], w: 32, free: 0.2 },
      ),
      { on: [[0, 116, 3], [2, 186, 8], [-2, 262, 9], [3, 350, 7]], w: 42, free: 0.24 },
    ],
  },
  'hair.twintails': {
    hem: [[0, 190], [20, 200], [34, 236], [46, 320], [60, 372], [90, 396], [130, 416], [180, 424]],
    tips: [54, 30],
    shell: SHORT,
    locks: [
      ...both(
        { at: [[126, 214, -34], [206, 226, -48], [262, 360, -46], [250, 540, -30], [274, 742, -26]], w: 82, free: 1 },
        { at: [[126, 222, -28], [190, 270, -20], [222, 430, -6], [202, 590, 2], [214, 704, 4]], w: 66, free: 1 },
        { at: [[126, 212, -44], [196, 236, -84], [230, 380, -104], [222, 540, -90], [244, 690, -92]], w: 72, free: 1 },
        { on: [[40, 220, 3], [50, 320, 7], [48, 430, 8], [51, 548, 6]], w: 30, free: 0.55 },
        { on: [[3, 108, 2], [25, 168, 5], [38, 236, 6], [43, 318, 5]], w: 42, free: 0.22 },
        { on: [[2, 108, 2], [17, 172, 5], [27, 244, 6], [27, 320, 4]], w: 42, free: 0.24 },
        { on: [[1, 108, 2], [8, 176, 5], [15, 248, 6], [13, 322, 4]], w: 38, free: 0.26 },
      ),
      { on: [[0, 108, 2], [1, 182, 5], [3, 256, 6], [-3, 338, 4]], w: 34, free: 0.28 },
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

const styleOf = (c: CharacterData): HairStyle | undefined => (c.parts.hair ? STYLES[c.parts.hair] : undefined);

/** Hats that sit over the head flatten the hair under them. */
const COVERING = new Set(['hat.cap', 'hat.capBack', 'hat.sun', 'hat.beanie', 'hat.wizard', 'hat.helmet']);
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

/** How much hair at a height swings: nothing on the skull, more toward the ends. */
const loose = (y: number): number => Math.min(1, Math.max(0, (y - 330) / 480));

const taper = (lock: Lock) => (t: number) => {
  if (lock.spike) return lock.w * Math.max(0.02, 1 - t * t * 0.35 - t * 0.65);
  if (t < 0.45) return lock.w * (lock.fine ? Math.sin((t / 0.45) * (Math.PI / 2)) ** 1.5 : 0.4 + 0.6 * Math.sin((t / 0.45) * (Math.PI / 2)));
  const u = (t - 0.45) / 0.55;
  return lock.w * (lock.cut ? 1 - 0.18 * u : Math.max(0.03, (1 - u) ** 0.72));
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
      put(around(surface, a, y, 1 + lifts[i]![0] / r), facing, 0.38 + 0.62 * Math.abs(facing), i);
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
  for (let i = 0; i < 34; i++) {
    const wild = Math.sin(i * 7.31 + 1) * 0.5 + 0.5;
    const over = i % 2;
    const d = wrapAngle((first + 4 + ((356 - 2 * first) * (i + 0.5 * wild)) / 34) * RAD) / RAD;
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
  const seen = (d: Drawn) => (tone === 'far' ? 1 : Math.min(1, Math.max(0, (d.near + 0.04) / fade), Math.max(0, d.long * 5 - 2.4)));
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
    const from = d.lock.at ? 0 : Math.floor(d.line.length * 0.34);
    const rim = [...d.left.slice(from), ...d.right.slice(from).reverse()];
    stroke(ctx, poly(rim, false), color.line, d.lock.w < 12 ? 2.4 : 3.6);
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
    // Shadow side, widening toward the tip.
    const from = Math.floor(n * 0.5);
    const strip: Pt[] = [];
    for (let i = from; i < n; i++) {
      const k = (i - from) / (n - from);
      const [ex, ey] = d.right[i]!;
      const [mx, my] = d.line[i]!;
      strip.push([ex + (mx - ex) * k * 0.7, ey + (my - ey) * k * 0.7]);
    }
    if (!soft) fill(ctx, poly([...d.right.slice(from), ...strip.reverse()]), color.shade);
    const side = (e: Pt[], a: number, width: number) => pen(ctx, [e[Math.floor(n * a)]!, e[Math.floor(n * (a + 1) * 0.5)]!, e[n - 1]!], width, color.line);
    side(d.right, 0.3, 1.9);
    side(d.left, 0.46, 1.6);
  });
}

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
  for (let i = 0; i < 24; i++) {
    const a = wrapAngle((i * 15 + 6 * Math.sin(i * 3.3)) * RAD);
    const wild = Math.sin(i * 12.7) * 0.5 + 0.5;
    const end = p.hem(a);
    if (top < 150) {
      // From the crown.
      const from = 98 + 22 * wild;
      line(a, from, Math.min(end - 6, from + 60 + 70 * wild), 1.8, rgba(r.line, 0.75));
      // Soft light, broken by strands.
      const y = 176 + 22 * wild;
      if (!soft) for (const o of [0.05, 0.11, 0.16]) if (i % 4 && y < end) line(a + o + 0.03 * wild, y + o * 160 * (wild - 0.3), y + 20 + 40 * wild + o * 120 * (wild - 0.5), 3.4, rgba(r.light, 0.62));
    }
    if (end < 340) continue;
    const y0 = 270 + 130 * wild;
    if (i % 2) line(a, y0, lerp(y0, end + 40, 0.75 + 0.25 * wild), 1.9, rgba(r.line, 0.7), 2 * Math.sin(i));
    // Hair underneath, showing between the strands lower down.
    if (i % 3 === 0) {
      const y1 = lerp(300, end, 0.35 + 0.3 * wild);
      const left = down(a, y1, end + 90, -3);
      const right = down(a, y1, end + 90, 5);
      if (left && right) fill(ctx, poly([...left, ...right.reverse()]), soft ? rgba(soft.paint.under, 0.28) : r.shade);
    }
  }
}

/** The parting, over the crown. */
function drawPart(ctx: Ctx, p: Placed, r: Ramp): void {
  if (!p.style.locks.some((l) => l.on)) return;
  for (const [a, y0, y1] of [[(p.style.part ?? 0) * RAD, 95, 128], [Math.PI, 96, 150]] as const) {
    if (Math.cos(a + p.seen.view.yaw) < 0.15) continue;
    pen(ctx, [0, 0.35, 0.7, 1].map((t) => p.seen.at(a + p.seen.view.yaw, lerp(y0, y1, t))), 2.2, r.line);
  }
}

/** A few loose hairs standing off the outline. */
function drawStrays(ctx: Ctx, p: Placed, r: Ramp): void {
  if (!p.style.tips || p.hem(Math.PI) < 480) return;
  for (const [deg, y0, off, len] of [[78, 300, 26, 330], [-82, 330, 30, 310], [168, 320, 24, 300], [-120, 360, 22, 280]] as const) {
    if (Math.cos(deg * RAD + p.seen.view.yaw) < -0.5) continue;
    const end = Math.min(p.hem(deg * RAD) + 20, y0 + len);
    const d = build(p, { on: [[deg, y0, 0], [deg, lerp(y0, end, 0.4), off], [deg, lerp(y0, end, 0.8), off * 0.9], [deg, end, off * 0.3]], w: 4, free: 1 });
    pen(ctx, [d.line[0]!, d.line[7]!, d.line[15]!, d.line[22]!], 1.7, rgba(r.deep, 0.9));
  }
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
  if (hatCovers(c)) inside(ctx, (p) => p.rect(-200, c.parts.hat === 'hat.wizard' || c.parts.hat === 'hat.sun' ? 236 : 200, 1300, 1000), draw);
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
    for (const [x, y] of curlEdge(p)) stroke(ctx, ellipse(x, y, 19, 19), r.line, 3.8);
    for (const [x, y] of curlEdge(p)) fill(ctx, ellipse(x, y, 19, 19), r.shade);
  }
  const inner = p.paint ? mix(p.paint.under, r.shade, 0.35) : mix(r.shade, r.deep, 0.12);
  stroke(ctx, mass, r.line, 3.6);
  for (const d of rest) stroke(ctx, d.shape, r.line, 3.6);
  drawLocks(ctx, rest, r, inner, 'far', { ...r, shade: inner });
  fill(ctx, mass, inner);
  // Tails and spikes stand clear of the head, in the light.
  const soft = softOf(ctx, p);
  drawLocks(ctx, tails, r, soft ? hairFill(ctx, soft.paint, 700) : vertical(ctx, 40, 760, [[0, r.base], [0.7, r.base], [1, r.shade]]), 'far', r, 0.06, soft);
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
  const paint = soft ? hairFill(ctx, soft.paint, end) : vertical(ctx, 95, end + 40, [[0, mix(r.base, r.light, 0.35)], [0.25, r.base], [0.7, r.base], [1, mix(r.base, r.shade, 0.45)]]);
  const near = (l: Lock) => {
    const d = build(p, l);
    return d.near > (l.at ? 0.02 : -0.04) ? [d] : [];
  };
  const shell = shellShape(p, 'near');
  const tips = tipsOf(p).flatMap(near);
  const locks = p.style.locks.filter((l) => !(covered && l.spike)).flatMap(near);
  if (grain === 'curls' && !covered) {
    const bumps = curlEdge(p);
    for (const [x, y] of bumps) stroke(ctx, ellipse(x, y, 19, 19), r.line, 3.8);
    stroke(ctx, shell, r.line, 3.8);
    for (const [x, y] of bumps) fill(ctx, ellipse(x, y, 19, 19), r.base);
  }
  // Ends first, then the shell over their roots, then what lies on top.
  if (!(grain === 'curls' && !covered)) stroke(ctx, shell, r.line, 3.6);
  for (const d of locks) if (d.lock.on && d.lock.w > 12 && d.near > 0.1) stroke(ctx, d.shape, r.line, 3.6);
  for (const d of tips) if (d.near > -0.03) stroke(ctx, d.shape, r.line, 3.6);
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
  drawLocks(ctx, locks, r, paint, 'near', r, 0.06, soft);
  if (!covered) drawPart(ctx, p, r);
  drawStrays(ctx, p, r);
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
  const g = ctx.createRadialGradient(CX - 30, 150, 6, CX - 30, 150, 120);
  g.addColorStop(0, rgba(mix(r.light, '#ffffff', 0.25), 0.55));
  g.addColorStop(1, rgba(r.light, 0));
  ctx.fillStyle = g;
  ctx.fillRect(CX - 170, 100, 340, 230);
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
