/**
 * The low-poly body as surfaces: torso, arms, legs, neck and head, each a
 * function from (around, along, how far off the skin) to a corner. The skin
 * draws them at 0; clothes, armor, hair and beards draw the same surfaces a
 * little further out, so everything fits every body type.
 *
 * Bind pose and bones are the Humanoid rig's (`../humanoid/rig`), centimeters.
 * `around` is in turns: 0 in front (or on top of the arm), 0.25 to the
 * character's left.
 */
import type { SoftBone } from '../humanoid/rig';
import { humanoidWeights } from '../humanoid/rig';
import { ARM } from '../humanoid/planes';
import { BACK_COLUMNS, BACK_LINES, FACE_COLUMNS, FACE_LINES, HEAD_ROWS, HEAD_SIDES, faceDepth, skull } from './skull';
import { lerp, type Corner, type Paint, type Sculpt, type Vec3, type Weights } from './sculpt';

export type Reshape = (x: number, y: number, z: number) => Vec3;
export type Surface = (around: number, along: number, grow?: number) => Corner;

/** Rows of [along, half-width, front, back], ascending. */
type Table = readonly (readonly [number, number, number, number])[];

const TORSO: Table = [
  [86.5, 9, 6.5, -6], [90, 15.6, 10.4, -8.6], [94, 17.4, 11.8, -9.6], [101, 16, 12, -9.2], [108, 14.2, 12, -8], [115, 13.6, 12.6, -7.2],
  [122, 15, 13.8, -7.4], [130, 17, 14.4, -8.2], [137, 18, 13.8, -9], [143, 17.2, 11.8, -9.2], [147, 13.4, 9, -8.2], [150.5, 8.2, 6.6, -6.6],
];
const NECK: Table = [[147, 6.4, 5.4, -6.2], [152, 5.6, 4.6, -5.8], [160, 5.2, 4, -5.6]];
const NECK_FEMALE: Table = [[147, 5.6, 4.9, -5.8], [152, 4.5, 4, -5.3], [160, 4.2, 3.6, -5.1]];
const LEG: Table = [
  [7, 3.3, 3.5, -4.3], [14, 3.5, 3.6, -4.6], [24, 4.6, 4.4, -5.8], [35, 5.8, 5.4, -7.6], [44, 5.5, 6.2, -6.2], [48, 5.7, 7.4, -5.4],
  [54, 5.9, 7.7, -5.3], [62, 7, 8.6, -6.8], [73, 8.3, 9.7, -8.6], [84, 8.9, 10.4, -9.4], [89, 8.4, 10.2, -9], [95, 6.4, 8.4, -7.2],
];
/** Along the arm from the shoulder joint: [centimeters, up and down, forward, back]. */
const ARM_TABLE: Table = [
  [-6, 3.2, 5, -5], [-2.6, 4.4, 6.6, -6.8], [1, 5.2, 7.2, -7.4], [6, 6.2, 7, -7.4], [12, 6.2, 6, -6.4], [20, 5.5, 5.2, -5.4], [25.5, 4.7, 4.5, -4.7],
  [30, 4.9, 4.7, -4.9], [36, 5, 4.7, -4.9], [45, 4.1, 3.9, -4], [53.8, 3, 3.3, -3.3],
];

const row = (table: Table, at: number): [number, number, number] => {
  const i = Math.min(table.length - 1, Math.max(1, table.findIndex(([v]) => v >= at) === -1 ? table.length - 1 : table.findIndex(([v]) => v >= at)));
  const [a, b] = [table[i - 1]!, table[i]!];
  const k = Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0])));
  return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
};
/** Where the rows of a table are between two heights, both included. */
const stops = (table: Table, from: number, to: number): number[] => [from, ...table.map(([v]) => v).filter((v) => v > from + 1.2 && v < to - 1.2), to];

/** A point on a rounded box: `boxy` 1 is an ellipse, less is squarer. */
const superellipse = (turn: number, boxy: number): [number, number] => {
  const a = turn * Math.PI * 2;
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return [Math.sign(s) * Math.abs(s) ** boxy, Math.sign(c) * Math.abs(c) ** boxy];
};

const line = (points: readonly Vec3[], at: number, distances: readonly number[]): Vec3 => {
  let i = 1;
  while (i < points.length - 1 && at > distances[i]!) i++;
  const k = (at - distances[i - 1]!) / (distances[i]! - distances[i - 1]!);
  return [0, 1, 2].map((c) => lerp(points[i - 1]![c]!, points[i]![c]!, k)) as Vec3;
};
const ARM_LINE: Vec3[] = [[17.5, 141.6, -1.1], [41.8, 128.4, -1.6], [64.1, 114.2, -1.2]];
const ARM_AT = [0, 27.6, 54];
const LEG_LINE: Vec3[] = [[16.3, 8.3, 0.1], [12.7, 50.8, 0.4], [9.6, 90, 0.8]];

export interface Proportions {
  hands: number;
  feet: number;
}

export const HEAD_CENTER: Vec3 = [0, 168.4, 0.4];
/** Bone weights of anything on the head. */
export const ON_HEAD: Weights = [['head', 1]];

export class Body {
  constructor(
    private readonly reshape: Reshape,
    private readonly soft: readonly SoftBone[] = [],
    readonly proportions: Proportions = { hands: 1, feet: 1 },
    /** Extra width of the face and the jaw. */
    private readonly face: { width: number; jaw: number } = { width: 0, jaw: 0 },
    readonly female = false,
  ) {}

  weights(x: number, y: number, z: number): Weights {
    const base = humanoidWeights(x, y, z);
    let left = 1;
    const soft = this.soft.map((def) => {
      const w = Math.min(left, def.weight(x, y, z));
      left -= w;
      return [def.name, w] as const;
    });
    return left === 1 ? base : [...soft.filter(([, w]) => w > 0), ...base.map(([b, w]) => [b, w * left] as const)];
  }

  /** A corner at a point of the average body, moved `grow` along `out`. */
  corner(p: Vec3, out: Vec3 = [0, 0, 0], grow = 0, uv?: [number, number], w: Weights = this.weights(...p)): Corner {
    const q = this.reshape(...p);
    return { p: [q[0] + out[0] * grow, q[1] + out[1] * grow, q[2] + out[2] * grow], w, ...(uv ? { uv } : {}) };
  }

  readonly torso: Surface = (around, y, grow = 0) => {
    const [half, front, back] = row(TORSO, y);
    const w = half * (1 - (this.female ? 0.14 : 0.06) * Math.min(1, Math.max(0, (y - 143) / 7.5)));
    const [s, c] = superellipse(around, 0.8);
    const depth = c >= 0 ? front : -back;
    // Shoulders slope: cloth lies on top of them.
    const up = y > 143 ? 0.75 : 0;
    const l = Math.hypot(s, c);
    return this.corner([s * w, y, c * depth], [s / l, up, c / l], grow, [around * 88, y]);
  };

  readonly neck: Surface = (around, y, grow = 0) => {
    const [w, front, back] = row(this.female ? NECK_FEMALE : NECK, y);
    const [s, c] = superellipse(around, 1);
    return this.corner([s * w, y, c * (c >= 0 ? front : -back)], [s, 0, c], grow, [around * 36, y]);
  };

  /** `d` centimeters from the shoulder, down the left arm. `around` 0 is on top. */
  readonly arm: Surface = (around, d, grow = 0) => {
    const [r, front, back] = row(ARM_TABLE, d);
    const at = line(ARM_LINE, Math.max(0, d), ARM_AT);
    if (d < 0) at[0] += d * 0.9; // straight into the shoulder
    const [s, c] = superellipse(around, 0.92);
    // Across the arm, turning at the elbow.
    const k = Math.min(1, Math.max(0, (d - 22) / 11));
    const dir: Vec3 = [lerp(0.879, 0.844, k), lerp(-0.477, -0.537, k), 0];
    const up: Vec3 = [-dir[1], dir[0], 0];
    const depth = s >= 0 ? front : -back;
    const p: Vec3 = [at[0] + up[0] * c * r, at[1] + up[1] * c * r, at[2] + s * depth];
    // Weights by the arm's own line, so a wide sleeve bends where the arm does.
    const w = d < 4 ? this.weights(...p) : this.weights(at[0], at[1], at[2]);
    // The shoulder stands up round over the edge of the chest, also when the arm hangs down.
    if (c > 0) p[1] += 3 * c * Math.exp(-(((d + 4) / 4) ** 2));
    return this.corner(p, [up[0] * c, up[1] * c, s], grow, [around * 40, d], w);
  };

  readonly leg: Surface = (around, y, grow = 0) => {
    const slim = this.female ? lerp(0.86, 1, Math.min(1, Math.max(0, (y - 12) / 22))) : 1;
    const [w, front, back] = row(LEG, y).map((v) => v * slim) as [number, number, number];
    const at = line(LEG_LINE, y, [8.3, 50.8, 90]);
    const [s, c] = superellipse(around, 0.88);
    const p: Vec3 = [at[0] + s * w, y, at[2] + c * (c >= 0 ? front : -back)];
    // Stay on this side of the middle: the legs must not weld together.
    return this.corner([Math.max(0.15, p[0]), p[1], p[2]], [s, 0, c], grow, [around * 46, y], this.weights(Math.max(2, p[0]), y, p[2]));
  };

  /** Skull, face and jaw. Off the skin it grows away from the middle of the head, and the features fade. */
  readonly head: Surface = (around, y, grow = 0) => {
    const p = skull(around, y, this.female, Math.max(0, 1 - grow / 2));
    const out: Vec3 = [p[0], (p[1] - HEAD_CENTER[1]) * (y > 169 ? 1 : 0.4), p[2] - HEAD_CENTER[2]];
    const l = Math.hypot(...out) || 1;
    return this.onHead([p[0] + (out[0] / l) * grow, p[1] + (out[1] / l) * grow, p[2] + (out[2] / l) * grow], [around * 52, y]);
  };

  /** A corner fixed to the head, widened with the face. */
  onHead(p: Vec3, uv?: [number, number], w: Weights = ON_HEAD): Corner {
    const low = Math.min(1, Math.max(0, (166 - p[1]) / 5));
    return { p: [p[0] * (1 + this.face.width + this.face.jaw * low), p[1], p[2]], w, ...(uv ? { uv } : {}) };
  }

  /** How far forward the face is at a point seen from the front. */
  faceZ(x: number, y: number): number {
    return faceDepth(x, y, this.female);
  }
}

export { HEAD_ROWS, HEAD_SIDES } from './skull';
export const TORSO_SIDES = 16;
export const ARM_SIDES = 8;
export const LEG_SIDES = 10;
const TABLES = { torso: [TORSO, TORSO_SIDES], neck: [NECK, 8], arm: [ARM_TABLE, ARM_SIDES], leg: [LEG, LEG_SIDES], head: [HEAD_ROWS.map((y) => [y, 0, 0, 0] as const), HEAD_SIDES] } as const;
export type SurfaceName = keyof typeof TABLES;

export interface Sleeve {
  from: number;
  to: number;
  /** Centimeters off the skin, or by height. */
  grow: number | ((along: number, around: number) => number);
  paint: Paint | ((along: number) => Paint);
  /** Fold the edge back in, so the cloth has a thickness. */
  hem?: 'from' | 'to' | 'both';
  /** Leave out a gap in front: half its width in turns. */
  open?: (along: number) => number;
  /** More rows, for bulges. */
  rows?: readonly number[];
  sides?: number;
  caps?: boolean;
}

/** Wraps a stretch of the body: skin, or a tube of cloth around it. */
export function wrap(s: Sculpt, body: Body, name: SurfaceName, o: Sleeve): void {
  const [table, n] = TABLES[name];
  const sides = o.sides ?? n;
  const surface = body[name];
  const rows = o.rows ? [...o.rows] : stops(table, o.from, o.to);
  const grow = typeof o.grow === 'function' ? o.grow : () => o.grow as number;
  const paint = typeof o.paint === 'function' ? o.paint : () => o.paint as Paint;
  const ring = (y: number, off = 0) => {
    const gap = o.open?.(y) ?? 0;
    // A closed ring repeats its first corner, so the pattern runs through to the seam.
    return Array.from({ length: sides + 1 }, (_, i) => {
      const a = gap + ((1 - 2 * gap) * i) / sides;
      return surface(a, y, grow(y, a) + off);
    });
  };
  const list = rows.map((y) => ring(y));
  const paints = rows.slice(1).map((y, i) => paint((y + rows[i]!) / 2));
  const dark = (p: Paint): Paint => ({ ...p, shade: (p.shade ?? 1) * 0.55, tile: 'plain' });
  if (o.hem === 'from' || o.hem === 'both') {
    list.unshift(ring(rows[0]! + 1.5, -1.1));
    paints.unshift(dark(paints[0]!));
  }
  if (o.hem === 'to' || o.hem === 'both') {
    list.push(ring(rows[rows.length - 1]! - 1.5, -1.1));
    paints.push(dark(paints[paints.length - 1]!));
  }
  s.loft(list, (i) => paints[i]!, { closed: false, start: o.caps, end: o.caps });
}

/** A place on the body: turns around it, and centimeters on the average body. */
export interface Spot {
  a: number;
  x: number;
  y: number;
  z: number;
}

/** The body everything is measured on. */
const NEUTRAL = new Body((x, y, z) => [x, y, z]);

export interface Cut {
  from: number;
  to: number;
  /** What to keep: centimeters to the edge, negative outside. */
  keep(at: Spot): number;
  /** Centimeters off the skin, or by height. */
  grow: number | ((along: number) => number);
  paint: Paint;
  /** Every triangle of the skin is split into this many squared, for rounder edges. */
  fine?: number;
}

const blend = (corners: readonly Corner[], k: readonly number[]): Corner => {
  const mixed = new Map<string, number>();
  corners.forEach(({ w }, i) => w.forEach(([bone, v]) => mixed.set(bone, (mixed.get(bone) ?? 0) + v * k[i]!)));
  const sum = (get: (c: Corner) => number) => corners.reduce((total, c, i) => total + get(c) * k[i]!, 0);
  return { p: [sum((c) => c.p[0]), sum((c) => c.p[1]), sum((c) => c.p[2])], w: [...mixed], uv: [sum((c) => c.uv![0]), sum((c) => c.uv![1])] };
};

/**
 * Cloth cut out of the skin along any outline, for what `wrap` can't do with
 * straight hems: necklines, armholes, swimwear. It lies on the skin's own
 * facets, so nothing pokes through.
 */
export function cut(s: Sculpt, body: Body, name: 'torso' | 'arm' | 'leg', o: Cut): void {
  const [table, sides] = TABLES[name];
  const rows = stops(table, o.from, o.to);
  const grow = typeof o.grow === 'function' ? o.grow : () => o.grow as number;
  const fine = o.fine ?? 2;
  const edge: Paint = { ...o.paint, shade: (o.paint.shade ?? 1) * 0.62, tile: 'plain' };
  interface Point { k: [number, number, number]; keep: number }
  s.piece(() => {
    for (let r = 1; r < rows.length; r++) {
      for (let i = 0; i < sides; i++) {
        const [a0, a1, y0, y1] = [i / sides, (i + 1) / sides, rows[r - 1]!, rows[r]!];
        for (const at of [[[a0, y0], [a1, y0], [a1, y1]], [[a0, y0], [a1, y1], [a0, y1]]] as const) {
          const top = at.map(([a, y]) => body[name](a, y, grow(y)));
          const under = at.map(([a, y]) => body[name](a, y, -0.4));
          const places = at.map(([a, y]) => NEUTRAL[name](a, y).p);
          const point = (k: Point['k']): Point => {
            const mix = (get: (n: number) => number) => k[0] * get(0) + k[1] * get(1) + k[2] * get(2);
            return { k, keep: o.keep({ a: mix((n) => at[n]![0]), x: mix((n) => places[n]![0]), y: mix((n) => places[n]![1]), z: mix((n) => places[n]![2]) }) };
          };
          const grid = (u: number, v: number) => point([1 - (u + v) / fine, u / fine, v / fine]);
          const draw = (...corners: Point[]) => {
            if (corners.every((c) => c.keep <= 0)) return;
            // Clip the corners outside; the new side is where the cloth ends.
            const out: Point[] = [];
            const ends: Point[] = [];
            corners.forEach((c, n) => {
              const next = corners[(n + 1) % 3]!;
              if (c.keep > 0) out.push(c);
              if (c.keep > 0 === next.keep > 0) return;
              const t = c.keep / (c.keep - next.keep);
              const mid: Point = { k: c.k.map((v, j) => lerp(v, next.k[j]!, t)) as Point['k'], keep: 0 };
              out.push(mid);
              ends.push(mid);
            });
            const lifted = out.map(({ k }) => blend(top, k));
            for (let n = 2; n < lifted.length; n++) s.tri(o.paint, lifted[0]!, lifted[n - 1]!, lifted[n]!);
            if (ends.length === 2) {
              const [p, q] = ends as [Point, Point];
              s.quad(edge, blend(top, p.k), blend(under, p.k), blend(under, q.k), blend(top, q.k));
            }
          };
          for (let u = 0; u < fine; u++) {
            for (let v = 0; u + v < fine; v++) {
              draw(grid(u, v), grid(u + 1, v), grid(u, v + 1));
              if (u + v < fine - 1) draw(grid(u + 1, v), grid(u + 1, v + 1), grid(u, v + 1));
            }
          }
        }
      }
    }
  });
}

/**
 * A raised strip lying on a surface: straps, lapels, pockets, patches. Its
 * rows run from one end to the other, each from `a` to `b` (around, along).
 */
export function strip(s: Sculpt, surface: Surface, rows: readonly (readonly [a: readonly [number, number], b: readonly [number, number]])[], grow: number | ((along: number) => number), thick: number, paint: Paint): void {
  // Enough columns to follow the curve under it.
  const columns = Math.max(1, Math.ceil(Math.max(...rows.map(([a, b]) => Math.abs(a[0] - b[0]))) / 0.045));
  const off = typeof grow === 'function' ? grow : () => grow;
  const top = (r: number, lift: number) => {
    const [a, b] = rows[r]!;
    return Array.from({ length: columns + 1 }, (_, i) => {
      const k = i / columns;
      return surface(lerp(a[0], b[0], k), lerp(a[1], b[1], k), off(lerp(a[1], b[1], k)) + lift);
    });
  };
  const n = rows.length;
  const edge: Paint = { ...paint, shade: (paint.shade ?? 1) * 0.72, tile: 'plain' };
  s.piece(() => {
    const upper = rows.map((_, r) => top(r, thick));
    const lower = rows.map((_, r) => top(r, -0.6));
    s.loft(upper, paint, { closed: false });
    s.loft([upper[0]!, lower[0]!], edge, { closed: false });
    s.loft([upper[n - 1]!, lower[n - 1]!], edge, { closed: false });
    for (const c of [0, columns]) s.loft([upper.map((r) => r[c]!), lower.map((r) => r[c]!)], edge, { closed: false });
  });
}

/** Palm, four fingers and a thumb, on both sides. `glove` covers all of it or leaves the fingertips. */
export function hands(s: Sculpt, body: Body, glove: { paint: Paint; tips: boolean } | null): void {
  const skin: Paint = { tint: 'skin', crease: 58, occlusion: 0.4 };
  const k = body.proportions.hands;
  const wrist = body.corner(ARM_LINE[2]!).p;
  const grow = glove ? 0.3 : 0;
  const f: Vec3 = [0.784, -0.619, 0];
  const back: Vec3 = [0.619, 0.784, 0];
  const w: Weights = [['leftHand', 1]];
  /** Along the fingers, out of the back of the hand, toward the thumb. */
  const at = (x: number, y: number, z: number): Vec3 => [0, 1, 2].map((c) => wrist[c]! + k * (x * f[c]! + y * back[c]! + (c === 2 ? z : 0))) as Vec3;
  const slab = (x: number, half: number, thick: number, z = 0, y = 0): Corner[] =>
    ([[-half, 0], [-half * 0.7, thick * 0.9], [half * 0.7, thick * 0.9], [half, 0], [half * 0.7, -thick * 0.9], [-half * 0.7, -thick * 0.9]] as const).map(([u, v]) => ({ p: at(x, y + v, z + u), w }));
  const round = [[-1, 0], [0, -1.05], [1, 0], [0.62, 0.9], [-0.62, 0.9]] as const;
  s.both(() => {
    const palm = glove?.paint ?? skin;
    s.loft([slab(-1.6, 2.7 + grow, 2.4 + grow), slab(2.4, 3.6 + grow, 2.3 + grow, 0.18), slab(6.2, 4 + grow, 1.7 + grow, 0.05), slab(8, 3.75 + grow, 1.15 + grow, 0, -0.1)], palm, { start: true, end: true });
    const finger = (path: Vec3[], size: number, out: Vec3) =>
      s.loft(
        path.map((p, i) => {
          const taper = size * [1, 0.98, 0.84, 0.42][i]! + (glove && (glove.tips || i < 2) ? 0.15 : 0);
          return round.map(([u, v]): Corner => ({ p: at(p[0] + out[0] * u * taper, p[1] + out[1] * u * taper + v * taper * 0.9, p[2] + out[2] * u * taper), w }));
        }),
        (i) => (glove && (glove.tips || i < 1) ? glove.paint : skin),
        { end: true },
      );
    for (const [z, length] of [[2.95, 7.2], [0.98, 8], [-1, 7.5], [-2.9, 6]] as const) {
      // Relaxed: each joint bends a little more toward the palm.
      finger([[6.8, 0, z], [7 + length * 0.38, -0.3, z * 1.05], [7 + length * 0.72, -1.4, z * 1.04], [7 + length * 0.95, -3.1, z * 1.02]], 1, [0, 0, 1]);
    }
    finger([[1.6, -0.9, 2.3], [4.2, -1.7, 3.9], [7.4, -2.7, 5], [10.2, -3.4, 5.2]], 1.3, [0.75, 0, -0.66]);
    if (glove) {
      const cuff = (x: number, r: number) => slab(x, 3.5 * r, 2.9 * r);
      s.loft([cuff(-3.4, 1.12), cuff(-0.6, 1.06), cuff(-0.4, 0.9)], { ...glove.paint, shade: 0.72, tile: 'stitch' });
    }
  });
}

/** Places points of a left shoe: across from its middle line, height above the floor, toward the toes. */
export const feetPlace = (body: Body) => {
  const k = body.proportions.feet;
  const [x, , z] = body.corner([15.9, 0, 0]).p;
  return (across: number, y: number, forward: number): Vec3 => [x + (Math.max(0, forward) * 0.1 - 0.2 + across) * k, y, z + forward * k];
};

/** Shoe (or bare foot) along +z, with a sole of its own. */
export function feet(s: Sculpt, body: Body, paint: Paint, o: { grow: number; toe?: Paint; laces?: boolean; heel?: boolean; open?: { paint: Paint; thong: boolean } }): void {
  const k = body.proportions.feet;
  const w: Weights = [['leftFoot', 1]];
  const g = o.grow;
  // [z, half-width, height]
  const rows = [[-7.4, 2.4, 6.2], [-4.6, 3.8, 9.4], [2.6, 4, 9.2], [6.4, 4.5, 6.9], [11, 5, 5.2], [15, 4.6, 4.2], [18, 2.7, 3.2]] as const;
  const section = (z: number, half: number, y0: number, y1: number): Corner[] => {
    const x = 15.7 + Math.max(0, z) * 0.1;
    const place = (dx: number, y: number): Corner => {
      const p = body.corner([15.9, 0, 0]).p;
      return { p: [p[0] + (x - 15.9 + dx) * k, p[1] + y, p[2] + z * k], w };
    };
    return [place(-half, y0), place(-half, lerp(y0, y1, 0.5)), place(-half * 0.62, y1), place(half * 0.62, y1), place(half, lerp(y0, y1, 0.5)), place(half, y0)];
  };
  s.both(() => {
    s.loft(rows.map(([z, half, h]) => section(z, half + g, 1.2, h + g)), (i) => (o.toe && i >= 4 ? o.toe : paint), { start: true, end: true });
    if (o.open) {
      // A sole and straps on a bare foot.
      const { paint: strap, thong } = o.open;
      s.loft(rows.map(([z, half]) => section(z * 1.05, half + 0.6, 0, 1.9)), { ...strap, shade: 0.62, tile: 'sole' }, { start: true, end: true });
      const height = (z: number) => {
        const i = Math.max(1, rows.findIndex(([at]) => at >= z));
        const [p, q] = [rows[i - 1]!, rows[i]!];
        const t = (z - p[0]) / (q[0] - p[0]);
        return [lerp(p[1], q[1], t), lerp(p[2], q[2], t)] as const;
      };
      const over = (z: number, lift: number) => {
        const [half, h] = height(z);
        return section(z, half + lift, 1, h + lift);
      };
      const bandOver = (z0: number, z1: number) => s.loft([over(z0, 0.1), over(z0, 0.6), over(z1, 0.6), over(z1, 0.1)], strap, { closed: false });
      if (thong) {
        // From between the toes to both sides.
        const toe = over(12.6, 0.5);
        const [middle, side] = [{ ...toe[2]!, p: [0, 1, 2].map((c) => lerp(toe[2]!.p[c]!, toe[3]!.p[c]!, 0.35)) as Vec3 }, over(4.6, 0.5)];
        const across = over(8.4, 0.75);
        for (const [i, j] of [[0, 2], [5, 3]] as const) {
          const path = [middle.p, across[j]!.p, side[i === 0 ? 1 : 4]!.p, side[i]!.p];
          s.piece(() => s.tube(path.map((p, n) => ({ p, w, size: [n ? 0.75 : 0.45, 0.4] })), [0, 1, 0], [[-1, -1], [1, -1], [1, 1], [-1, 1]], strap));
        }
      } else {
        bandOver(8.2, 11.6);
        bandOver(1.6, 4);
      }
      return;
    }
    if (!g) return;
    const sole: Paint = { tint: paint.tint, shade: 0.42, tile: 'sole' };
    s.loft(rows.map(([z, half]) => section(z * 1.04, half + g + 0.45, 0, z < 0 && o.heel ? 2.8 : 1.9)), sole, { start: true, end: true });
    if (o.laces) {
      const tongue = [[1.6, 9.8], [6.2, 7.7], [10, 6.1]].map(([z, y]) => {
        const p = body.corner([15.9, 0, 0]).p;
        return [-1.5, 1.5].map((dx): Corner => ({ p: [p[0] + (0.1 * z! + dx) * k, p[1] + y! + g * 0.9, p[2] + z! * k + 0.5], w, uv: [dx * 2, z!] }));
      });
      s.loft(tongue, { tint: paint.tint, shade: 0.85, tile: 'laces' }, { closed: false });
    }
  });
}

/** An ear's rim seen from the side: [forward, up], from the front of the lobe. */
const EAR = [[0.4, -2.7], [-0.7, -2.4], [-1.2, -1], [-1.65, 0.9], [-1, 2.55], [0.2, 2.8], [1.05, 1.5], [0.95, -1]] as const;
const earRing = (body: Body, k: number, x: number, lean: number, shade = 1): Corner[] => EAR.map(([z, y]) => ({ ...body.onHead([x - z * lean, 166 + y * k, 0.9 + z * k]), k: shade }));

/** The hollow of a round ear, redder than the skin around it. */
export function earHollow(s: Sculpt, body: Body, color: string): void {
  s.both(() => s.loft([earRing(body, 0.68, 7.88, 0.36), earRing(body, 0.5, 7.7, 0.32, 0.86)], { color, crease: 20 }, { end: true }));
}

/** Close-set corners over the face, few behind it; along the ears each strip of the back fans out to the face's lines. */
function skullMesh(s: Sculpt, body: Body, skin: Paint): void {
  const front = FACE_LINES.map((y) => FACE_COLUMNS.map((a) => body.head(a, y)));
  const back = BACK_LINES.map((y) => BACK_COLUMNS.map((a) => body.head(a, y)));
  const last = FACE_COLUMNS.length - 1;
  s.piece(() => {
    s.loft(front, skin, { closed: false });
    s.loft(back, skin, { closed: false });
    for (let r = 1; r < back.length; r++) {
      const [lo, hi] = [back[r - 1]!, back[r]!];
      const [from, to] = [FACE_LINES.indexOf(BACK_LINES[r - 1]!), FACE_LINES.indexOf(BACK_LINES[r]!)];
      for (let i = from; i < to; i++) {
        s.tri(skin, front[i]![last]!, lo[0]!, front[i + 1]![last]!);
        s.tri(skin, lo[lo.length - 1]!, front[i]![0]!, front[i + 1]![0]!);
      }
      s.tri(skin, front[to]![last]!, lo[0]!, hi[0]!);
      s.tri(skin, lo[lo.length - 1]!, front[to]![0]!, hi[hi.length - 1]!);
    }
    for (const [f, b] of [[front[0]!, back[0]!], [front[front.length - 1]!, back[back.length - 1]!]] as const) s.fan([...f, ...b], skin);
  });
}

/** Head, ears and neck. The features are painted on by `features.ts`. */
export function head(s: Sculpt, body: Body, ears?: Vec3 | null): void {
  const skin: Paint = { tint: 'skin', crease: 70, occlusion: 0.55 };
  wrap(s, body, 'neck', { from: 145.5, to: 163, grow: 0, sides: 10, rows: [145.5, 149, 152, 157.5, 163], paint: skin });
  skullMesh(s, body, skin);
  if (ears) {
    // Pointed: a leaf from the side of the head to the tip.
    const [out, up, back] = ears;
    s.both(() => {
      const at = (k: number, lift = 0): Vec3 => body.onHead([6.7 + out * k + lift, 165.4 + (up + 1.4) * k, 0.6 + back * k]).p;
      const leaf = [[-1, 0], [-0.3, 0.8], [0.7, 0.8], [1, 0], [0, -0.7]] as const;
      const across: Vec3 = [0.9, 0, 0.45];
      s.tube([[0, 2.3, 1], [0.28, 2.6, 0.95], [0.62, 1.7, 0.7], [1, 0, 0]].map(([k, w, t]) => ({ p: at(k!), w: ON_HEAD, size: [w!, t!] })), across, leaf, skin);
    });
  } else if (ears !== null) {
    s.both(() => {
      const ring = (k: number, x: number, lean: number, shade = 1) => earRing(body, k, x, lean, shade);
      s.loft([ring(0.8, 6.3, 0.1), ring(1, 7.75, 0.4), ring(0.82, 7.8, 0.4)], { ...skin, occlusion: 0.2 });
      s.loft([ring(0.82, 7.8, 0.4, 0.92), ring(0.62, 7.35, 0.3, 0.72)], { ...skin, crease: 20, occlusion: 0.2 }, { end: true });
    });
  }
}

/** Distance along the arm of a point `d` past the shoulder on the straight line armor is cut by. */
export const armReach = (d: number): number => (d / ARM.length) * 54;
