/** Swimwear, and other clothes that leave skin bare: cut along outlines instead of wrapped in straight tubes. */
import type { CharacterData } from '../../core';
import { isFemale } from '../placeholder/bodies';
import { cut, strip, wrap, type Body, type Spot } from './body';
import { lerp, type Corner, type Paint, type Sculpt, type Vec3, type Weights } from './sculpt';

const main = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitPrimary', shade, tile });
const trim = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'outfitSecondary', shade, tile });
const pants = (shade = 1, tile?: Paint['tile']): Paint => ({ tint: 'pants', shade, tile });

/** 0 below `from`, 1 above `to`. */
const ramp = (at: number, from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));
type Outline = (at: Spot) => number;

/** Straight across above the chest and around under the arms. */
const band: Outline = ({ x, y }) => Math.min(y - 118.6, 135.2 - ramp(Math.abs(x), 7, 15) * 3.6 - y);

/** Two triangles joined in the middle, with a band below them. */
const bikini: Outline = ({ x, y, z }) => {
  const under = Math.min(y - 117.6, 120.8 - y);
  if (z < 0) return under;
  const cup = Math.min(y - 117.6, lerp(8.6, 1.2, ramp(y, 119, 138)) - Math.abs(Math.abs(x) - 8), 138.4 - y);
  return Math.max(under, cup);
};
/** From the cups to the back of the neck. */
const halter: Outline = ({ x, y, z }) => (z < 0 ? -1 : Math.min(y - 136, 0.9 - Math.abs(Math.abs(x) - lerp(8, 5.2, ramp(y, 137, 149)))));

/** Wide straps over the shoulders, a round neckline and a low back. */
const suit: Outline = ({ x, y, z }) => {
  const ax = Math.abs(x);
  const neck = z > 0 ? 132.5 + (ax / 8.4) ** 2 * 7 : 121 + (ax / 9) ** 2 * 9;
  const side = 132 + ramp(ax, 12, 17) * -1.5;
  const strap = Math.min(y - 122, 1.7 - Math.abs(ax - lerp(10.6, 8.4, ramp(y, 132, 149))));
  return Math.max(Math.min(neck - y, side + Math.max(0, 11 - ax) * 2.5 - y), strap);
};

const tank: Outline = ({ x, y, z }) => {
  const ax = Math.abs(x);
  const neck = (z > 0 ? 137.5 : 144) + (ax / 7) ** 2 * (z > 0 ? 9 : 5) - y;
  const arm = y < 128 ? 9 : lerp(18, 11.6, ramp(y, 128, 138)) - ax;
  return Math.min(neck, arm);
};

/** Where a leg opening runs, from the crotch up to the hip. */
const opening = ({ x, z }: Spot, hip: number) => lerp(83, hip, ramp(Math.abs(x), 2, 17) ** 0.8) - (z < 0 ? 3.4 * ramp(Math.abs(x), 0, 6) * (1 - ramp(Math.abs(x), 11, 17)) : 0);

/** Briefs up to `waist`, on the torso and the top of the legs. */
export function briefs(s: Sculpt, b: Body, paint: Paint, o: { waist: number; hip?: number; grow?: number }): void {
  const hip = o.hip ?? 92;
  const grow = o.grow ?? 0.7;
  const keep: Outline = (at) => Math.min(o.waist - at.y, at.y - opening(at, hip));
  wrap(s, b, 'torso', { from: 86.5, to: 88.4, grow: 0.5, paint, caps: true });
  cut(s, b, 'torso', { from: 86.5, to: 101, grow, paint, keep });
  s.both(() => cut(s, b, 'leg', { from: 73, to: 95, grow, paint, keep }));
}

/** What a chest is covered with where the clothes over it are open. */
export const swimBand = (s: Sculpt, b: Body, paint: Paint = main(1, 'knit')): void => cut(s, b, 'torso', { from: 115, to: 137, grow: 0.7, paint, keep: band });

/** A small lump, for knots. */
function knot(s: Sculpt, body: Body, at: Vec3, w: Weights, size: number, paint: Paint): void {
  s.piece(() => s.tube([[-1, 0.3], [-0.5, 1], [0.5, 1], [1, 0.3]].map(([d, k]) => ({ p: [at[0] + d! * size, at[1], at[2]], w, size: [size * 0.75 * k!, size * 0.6 * k!] })), [0, 0, 1], [[-1, -0.6], [0, -1], [1, -0.6], [1, 0.6], [0, 1], [-1, 0.6]], paint));
}

/** A loose end hanging from a knot. */
function tail(s: Sculpt, at: Vec3, to: Vec3, w: Weights, wide: number, paint: Paint): void {
  const mid: Vec3 = [lerp(at[0], to[0], 0.5), lerp(at[1], to[1], 0.5), lerp(at[2], to[2], 0.5) + 0.5];
  s.piece(() => s.tube([[at, 0.5], [mid, 1], [to, 0.75]].map(([p, k]) => ({ p: p as Vec3, w, size: [wide * (k as number), 0.35] })), [0, 0, 1], [[-1, -1], [1, -1], [1, 1], [-1, 1]], paint));
}

export const SUMMER_TOPS: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  'top.none': (s, b, parts) => {
    if (isFemale(parts)) swimBand(s, b);
  },
  'top.bikini': (s, b) => {
    cut(s, b, 'torso', { from: 115, to: 143, grow: 0.7, paint: main(1, 'knit'), keep: bikini, fine: 4 });
    cut(s, b, 'torso', { from: 134, to: 150.5, grow: 0.7, paint: trim(1), keep: halter, fine: 4 });
    wrap(s, b, 'neck', { from: 149.4, to: 151, grow: 0.7, paint: trim(1), open: () => 0.13 });
    const back = b.torso(0.5, 119.2, 1.2);
    knot(s, b, back.p, back.w, 1.3, trim(1));
    for (const side of [1, -1]) tail(s, back.p, [side * 3, 111.5, back.p[2] - 0.2], back.w, 0.6, trim(0.9));
  },
  'top.swimsuit': (s, b) => {
    cut(s, b, 'torso', { from: 95, to: 150.5, grow: 0.7, paint: main(1, 'knit'), keep: suit });
  },
  'top.tank': (s, b) => {
    const grow = (y: number) => lerp(2.3, 0.9, ramp(y, 92, 124));
    wrap(s, b, 'torso', { from: 92, to: 94, grow, hem: 'from', paint: main(0.92, 'stitch') });
    cut(s, b, 'torso', { from: 94, to: 150.5, grow, paint: main(1, 'weave'), keep: tank });
    cut(s, b, 'torso', { from: 108, to: 132, grow: (y) => grow(y) + 0.2, paint: trim(1), keep: ({ x, y, z }) => (z < 0 ? -1 : 5.4 - Math.abs(x) - Math.abs(y - 121) * 0.75) });
  },
  'top.openShirt': (s, b, parts) => {
    if (isFemale(parts)) swimBand(s, b, trim(1, 'knit'));
    const gap = (y: number) => lerp(0.115, 0.085, ramp(y, 90, 146));
    const cloth = (y: number) => lerp(3.6, 1.7, ramp(y, 90, 126));
    wrap(s, b, 'torso', { from: 89, to: 149.5, grow: cloth, hem: 'from', open: gap, paint: (y) => (y < 92 ? main(0.92, 'stitch') : main(1, 'weave')) });
    for (const side of [1, -1]) {
      const at = (y: number, w: number): [number, number] => [side * (gap(y) + w), y];
      strip(s, b.torso, [[at(90, -0.006), at(90, 0.02)], [at(118, -0.006), at(118, 0.02)], [at(134, -0.006), at(134, 0.022)]], cloth, 0.5, main(0.88, 'stitch'));
      // A wide, flat collar.
      strip(s, b.torso, [[at(133, -0.012), at(135, 0.02)], [at(139, -0.02), at(137, 0.075)], [at(149, 0.0), at(148, 0.085)]], (y) => cloth(y) + 0.5, 0.6, main(0.94, 'weave'));
    }
    sleeves(s, b, 21, 2.5);
    wrap(s, b, 'torso', { from: 147.4, to: 150.8, grow: 2.2, open: () => 0.1, paint: main(0.94, 'weave') });
  },
  'top.tied': (s, b, parts) => {
    if (isFemale(parts)) swimBand(s, b, trim(1, 'knit'));
    const front = ({ x, y, z }: Spot) => (z < 0 || y < 121 ? 9 : Math.abs(x) - lerp(0, 7.5, ramp(y, 122, 149)));
    const keep: Outline = (at) => Math.min(at.y - (at.z > 0 ? lerp(117.4, 119.5, ramp(Math.abs(at.x), 0, 14)) : 119.5), front(at));
    const grow = (y: number) => lerp(1.4, 1.1, ramp(y, 118, 126));
    cut(s, b, 'torso', { from: 113, to: 150.5, grow, paint: main(1, 'weave'), keep });
    cut(s, b, 'torso', { from: 113, to: 150.5, grow: (y) => grow(y) + 0.2, paint: main(0.86, 'stitch'), keep: (at) => (at.z < 0 ? -1 : Math.min(keep(at), 1.8 - front(at))) });
    sleeves(s, b, 13, 1.7);
    const at = b.torso(0, 119.6, 2.2);
    knot(s, b, at.p, at.w, 1.9, main(0.96));
    for (const side of [1, -1]) tail(s, at.p, [side * 4.6, 111, at.p[2] - 0.4], at.w, 1.5, main(0.9));
  },
};
const sleeves = (s: Sculpt, b: Body, to: number, wide: number): void =>
  void s.both(() => wrap(s, b, 'arm', { from: -6, to, grow: (d) => lerp(0.9, wide, ramp(d, -6, to)), hem: 'to', rows: [-6, -1, 5, 12, 17, 21].filter((d) => d < to - 2).concat(to - 1.8, to), paint: (d) => main(d > to - 2 ? 0.9 : 1, d > to - 2 ? 'stitch' : 'weave') }));

/** A skirt hangs from the hips and is carried by both legs. */
export function skirtWeights(x: number, y: number): Weights {
  const left = 0.5 + 0.5 * Math.max(-1, Math.min(1, x / 9));
  const upper = Math.min(0.8, Math.max(0, (96 - y) / 26));
  const lower = upper * Math.min(0.55, Math.max(0, (56 - y) / 60));
  return ([
    ['hips', 1 - upper], ['leftUpperLeg', (upper - lower) * left], ['rightUpperLeg', (upper - lower) * (1 - left)], ['leftLowerLeg', lower * left], ['rightLowerLeg', lower * (1 - left)],
  ] as [string, number][]).filter(([, k]) => k > 0).sort((p, q) => q[1] - p[1]).slice(0, 4);
}

/**
 * One skirt around both legs: it swings with them, less than they do. `slit`
 * leaves it open on the left side, by half its width in turns, or in `front`; `span` is the
 * stretch it covers instead, in turns from the front. `dip` is how many
 * centimeters its hem hangs lower behind.
 */
export function skirt(s: Sculpt, b: Body, rows: readonly (readonly [y: number, half: number, front: number, back: number])[], paint: (row: number) => Paint, o: { slit?: (y: number) => number; front?: boolean; span?: (y: number) => readonly [from: number, to: number]; dip?: number; pleat?: number; sides?: number } = {}): void {
  const [first, sides] = [rows[0]![0], o.sides ?? 16];
  const ring = ([y, w, front, back]: readonly [number, number, number, number]): Corner[] => {
    const gap = o.slit?.(y) ?? 0;
    const [from, to] = o.span?.(y) ?? [(o.slit && !o.front ? 0.13 : 0) + gap, (o.slit && !o.front ? 1.13 : 1) - gap];
    return Array.from({ length: sides + 1 }, (_, i) => {
      const turn = from + ((to - from) * i) / sides;
      const a = turn * Math.PI * 2;
      // Every other point sits in: folds, deeper toward the hem.
      const fold = i % 2 ? 1 - (o.pleat ?? 0.1) * ((first - y) / 90) : 1;
      const [x, z] = [Math.sin(a) * w * fold, Math.cos(a) * (Math.cos(a) > 0 ? front : -back) * fold];
      const drop = (o.dip ?? 0) * Math.max(0, -Math.cos(a)) * ramp(first - y, 0, 40);
      return b.corner([x, y - drop, z], undefined, 0, [(i / sides) * 120, y], skirtWeights(x, y));
    });
  };
  // The legs and hands close by would darken it in blotches.
  s.loft(rows.map(ring), (r) => ({ occlusion: 0.4, ...paint(r) }), { closed: false });
}

/** How far the hems of longer tops stand off the hips: skirts go over them, so they look tucked in. */
export const HEM: Record<string, number> = { 'top.tee': 2.5, 'top.jacket': 3, 'top.field': 3.1, 'top.vest': 2.9, 'top.padded': 2.5, 'top.robe': 3, 'top.shirt': 2.9, 'top.sweater': 2.2, 'top.hoodie': 3.6, 'top.tank': 2.3, 'top.openShirt': 3.6, 'top.camisole': 1.5, 'top.halter': 1.5, 'top.suit': 0, 'top.tuxedo': 2.6, 'top.coat': 0 };
type Rows = Parameters<typeof skirt>[2];
export const over = (parts: CharacterData['parts'], rows: Rows): Rows => {
  const lift = HEM[parts.top ?? ''] ?? 0;
  return rows.map(([y, half, front, back]) => {
    const k = lift ? (lift + 0.7) * ramp(y, 66, 88) + 1.2 * ramp(y, 92, 98) : 0;
    return [y, half + k, front + k, back - k] as const;
  });
};

export const SUMMER_BOTTOMS: Record<string, (s: Sculpt, body: Body, parts: CharacterData['parts']) => void> = {
  'bottom.briefs': (s, b, parts) => {
    // Under a one-piece they are its lower half.
    const suited = parts.top === 'top.swimsuit';
    const paint = suited ? main(1, 'knit') : pants(1, 'knit');
    briefs(s, b, paint, { waist: suited ? 101 : 98.5 });
    if (!suited) wrap(s, b, 'torso', { from: 96.6, to: 98.8, grow: 0.95, paint: pants(0.82, 'stitch') });
  },
  'bottom.sarong': (s, b, parts) => {
    briefs(s, b, parts.top === 'top.swimsuit' ? main(1, 'knit') : pants(0.8, 'knit'), { waist: 98 });
    const slit = (y: number) => lerp(0.004, 0.11, ramp(100 - y, 2, 50));
    skirt(s, b, over(parts, [[100, 16.9, 13.6, -10.8], [94, 19.3, 14, -12.4], [84, 20.6, 14.8, -13.2], [70, 21.4, 15, -13.6], [54, 22.2, 15.2, -14], [38, 23, 15.6, -14.4], [35.5, 23.1, 15.7, -14.5]]), (i) => (i === 5 ? trim(1, 'stitch') : i === 0 ? pants(0.86, 'weave') : pants(1, 'weave')), { slit });
    const at = b.torso(0.13, 98.4, 2.4 + (HEM[parts.top ?? ''] ?? 0));
    knot(s, b, at.p, at.w, 2, pants(0.94));
    for (const side of [1, -1]) tail(s, at.p, [at.p[0] + side * 2.6, 87, at.p[2] + 1.8], at.w, 1.5, pants(side > 0 ? 0.92 : 0.84));
  },
  'bottom.skirt': (s, b, parts) => {
    briefs(s, b, parts.top === 'top.swimsuit' ? main(1, 'knit') : pants(0.6, 'knit'), { waist: 98 });
    skirt(s, b, over(parts, [[102.5, 16.3, 13.3, -10.6], [98.5, 17.7, 13.8, -11.8], [94, 19.6, 14.4, -12.6], [84, 21.6, 15.8, -14], [70, 24, 17.6, -16], [59, 26, 19, -17.6], [56.5, 26.4, 19.2, -17.9]]), (i) => (i === 0 ? pants(0.84, 'belt') : pants(i === 5 ? 0.88 : 1, i === 5 ? 'stitch' : 'weave')), { pleat: 0.3, sides: 24 });
  },
};

/** Two ends of a cord at the waist. */
export function drawstring(s: Sculpt, b: Body, y: number, grow: number): void {
  const cord: Paint = { color: '#f2efe6', shade: 0.95 };
  for (const side of [1, -1]) {
    strip(s, b.torso, [[[side * 0.004, y], [side * 0.014, y]], [[side * 0.012, y - 4], [side * 0.022, y - 4]], [[side * 0.017, y - 8.5], [side * 0.027, y - 8.5]]], grow, 0.5, cord);
  }
  const at = b.torso(0, y, grow + 0.5);
  knot(s, b, at.p, at.w, 0.9, cord);
}
