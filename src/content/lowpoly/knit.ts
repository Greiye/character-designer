/** A ribbed sweater, a midi skirt in knife pleats, and penny loafers. */
import type { CharacterData } from '../../core';
import { feetPlace, type Body, type Surface } from './body';
import { along, lerp, sub, unit, type Corner, type Paint, type Sculpt, type Vec3 } from './sculpt';
import { HEM, skirtWeights } from './summer';

type Draw = (s: Sculpt, body: Body, parts: CharacterData['parts']) => void;
const wool = (shade = 1): Paint => ({ tint: 'outfitPrimary', shade, crease: 72 });
const RIB = 0.62;
/** Half the width of the lines, centimeters. */
const LINE = 0.12;

/** Rows of [along, off the skin], smoothly joined. */
type Shape = readonly (readonly [number, number])[];
const off = (shape: Shape, at: number): number => {
  for (let i = 1; i < shape.length; i++) {
    const [a, b] = [shape[i - 1]!, shape[i]!];
    if (at <= b[0]) return lerp(a[1], b[1], Math.max(0, (at - a[0]) / (b[0] - a[0])));
  }
  return shape[shape.length - 1]![1];
};

/** A knitted tube with a thin dark line in every fold between two ribs. */
function ribbed(s: Sculpt, surface: Surface, rows: readonly number[], grow: (at: number, around: number) => number, sides: number, paint: (at: number) => Paint): void {
  const rings = rows.map((at) => Array.from({ length: sides }, (_, i) => surface(i / sides, at, grow(at, i / sides))));
  const between = (r: number) => paint((rows[r]! + rows[r + 1]!) / 2);
  s.loft(rings, between);
  s.piece(() => {
    for (let i = 0; i < sides; i++) {
      const line = rings.map((ring) => {
        const [a, b, own] = [ring[(i + sides - 1) % sides]!.p, ring[(i + 1) % sides]!.p, ring[i]!];
        const across = unit(sub(b, a));
        const middle = ring.reduce((m, { p }) => [m[0] + p[0] / sides, m[1] + p[1] / sides, m[2] + p[2] / sides] as Vec3, [0, 0, 0] as Vec3);
        const lift = along(own.p, unit(sub(own.p, middle)), 0.07);
        return [-LINE, LINE].map((d): Corner => ({ p: along(lift, across, d), w: own.w }));
      });
      s.loft(line, (r) => ({ ...between(r), shade: RIB, crease: 80 }), { closed: false });
    }
  });
}

/** A tight band of small flutes: cuffs, collars, waistbands. */
function fluted(s: Sculpt, surface: Surface, rows: readonly (readonly [at: number, grow: number, flutes?: number])[], sides: number, depth: number, shade: number): void {
  const n = sides * 2;
  s.loft(
    rows.map(([at, grow, deep = 1]) => Array.from({ length: n }, (_, i): Corner => ({ ...surface(i / n, at, grow - (i % 2 ? depth * deep : 0)), k: i % 2 ? 1 - 0.2 * deep : 1 }))),
    { ...wool(shade), crease: 60 },
  );
}

/** Where the sweater's waistband ends: at a high waist it sits on the skirt. */
export const HIGH_WAIST = new Set(['bottom.midi']);

export const sweater: Draw = (s, b, parts) => {
  const low = HIGH_WAIST.has(parts.bottom ?? '') ? 107.4 : 96;
  const tuck = low + 4.6;
  // Falls loose over the band.
  const body: Shape = [[tuck - 0.6, 0.9], [tuck + 0.3, 2.3], [tuck + 2, 3], [tuck + 3.8, 2.7], [tuck + 7, 0.9], [tuck + 11, 0.5], [128, 0.6], [138, 1], [144, 1.1], [150.5, 1.2]];
  const rows = [tuck - 0.6, tuck + 0.3, tuck + 2, tuck + 3.8, tuck + 7, tuck + 11, 127, 132, 137, 142, 146, 147.4, 149.1].filter((y, i, all) => !i || y > all[i - 1]! + 0.9);
  /** Hangs from the bust and closes up to the collar. */
  const over: Surface = (a, y, g = 0) => {
    // The shoulders are square: the last centimeters of the body are stretched up to the seam.
    const own = b.torso(a, y < 136 ? y : 136 + Math.min(1, (y - 136) / 10) * 7.4, g);
    if (y > 136) own.p = [own.p[0] * (1 + 0.02 * Math.min(1, (y - 136) / 8)), own.p[1] + Math.min(1, (y - 136) / 10) * 1.5, own.p[2]];
    if (y > 146) {
      const k = (y - 146) / 3.1;
      const top = b.neck(a, 148.9 - 0.7 * Math.cos(a * Math.PI * 2), 1.7);
      return { ...own, p: [lerp(own.p[0], top.p[0], k), lerp(own.p[1], top.p[1], k), lerp(own.p[2], top.p[2], k)], w: k > 0.7 ? top.w : own.w };
    }
    const side = Math.min(a, 1 - a);
    if (side > 0.13) return own;
    const [l, r] = [b.torso(0.13, y, g).p, b.torso(-0.13, y, g).p];
    return { ...own, p: [own.p[0], own.p[1], Math.max(own.p[2], (l[2] + r[2]) / 2 + 2 * (1 - (side / 0.13) ** 2))] };
  };
  ribbed(s, over, rows, (y, a) => off(body, y) - 2.6 * Math.min(1, Math.max(0, Math.cos(a * Math.PI * 2)) * 1.6) * Math.exp(-(((y - 122) / 7) ** 2)), 26, (y) => wool(y < tuck ? 0.84 : 1));
  fluted(s, b.torso, [[low + 1, -0.5], [low, 0.5], [low + 0.5, 1], [tuck - 1, 1], [tuck + 0.6, 0.6]], 34, 0.28, 0.9);
  // The mock neck stands a little higher behind.
  const neck: Surface = (a, y, g) => b.neck(a, y - 0.8 * Math.cos(a * Math.PI * 2), g);
  fluted(s, neck, [[147.2, 1.4], [148.2, 2.5, 1.6], [149, 1.9, 1], [150.7, 1.15, 0.2], [151, 0.85, 0], [150.2, 0.1, 0]], 22, 0.3, 0.84);
  s.both(() => {
    // Gathered into the shoulder and again above the cuff.
    const sleeve: Shape = [[-6, -4], [-4.6, -1.2], [-2.4, 0], [1, 0.2], [6, 0.5], [14, 0.8], [21, 0.5], [25, 1], [28, 1.7], [31, 0.8], [36, 0.7], [41, 1.5], [45, 2.8], [47, 2.2], [48, 0.8]];
    const raised: Surface = (a, d, g) => b.arm(a, d - 5.8 * Math.max(0, 1 - (d + 6) / 18), g);
    ribbed(s, raised, [-6, -4.6, -2.4, 0.5, 3.4, 7, 13, 21, 25, 28, 31, 36, 41, 45, 47, 48], (d, a) => off(sleeve, d) - 1.6 * Math.cos(a * Math.PI * 2) ** 2 * Math.min(1, (d + 6) / 5) * Math.max(0, 1 - Math.max(0, d) / 16), 14, () => wool());
    fluted(s, b.arm, [[47, 0.9], [48, 1.25], [53.6, 1.2], [54, 0.9], [53, 0.2]], 16, 0.22, 0.88);
  });
};

/** Knife pleats: each one lies flat, then steps in under the next. */
export const midi: Draw = (s, b, parts) => {
  const cloth = (shade = 1): Paint => ({ tint: 'pants', shade, crease: 34 });
  // [height, half-width, front, back, depth of a pleat]
  const rows = [[108.2, 13.6, 11.4, -8.6, 0.15], [106.8, 13.8, 11.5, -8.8, 0.35], [101, 15, 11.9, -9.4, 0.7], [95, 16, 12.2, -11, 0.9], [89, 17.3, 12.9, -13.1, 1.1], [76, 20.8, 15.6, -19.4, 1.4], [62, 25.3, 18.4, -21.4, 1.7], [50, 28, 20.6, -23.2, 1.9], [40.6, 29.8, 22, -24, 2]] as const;
  const hem = HEM[parts.top ?? ''];
  // Thin tops go inside it, the others hang over it.
  const tucked = hem === undefined ? 2.8 : hem > 0 && hem < 2 ? hem + 2.6 : Math.max(0, hem - 1.1) * 0.58;
  const PLEATS = 22;
  const ring = ([y, w, front, back, deep]: readonly [number, number, number, number, number], r: number): Corner[] =>
    Array.from({ length: PLEATS * 4 }, (_, i) => {
      const [n, step] = [Math.floor(i / 4), i % 4];
      const uneven = 1 + 0.14 * Math.sin(n * 2.3 + 1);
      const turn = (n + [0, 0.7 * uneven, 0.75 * uneven, 0.97][step]!) / PLEATS + 0.01;
      const a = turn * Math.PI * 2;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const depth = deep * uneven * [0, 0.1, 1, 0.8][step]!;
      const [x, z] = [sin * (w + tucked - depth), cos * ((cos > 0 ? front : -back) + tucked - depth)];
      const hem = r === rows.length - 1 ? 0.45 * Math.sin(n * 1.7) + (step ? 0.3 : -0.25) : 0;
      return { ...b.corner([x, y + hem, z], undefined, 0, [turn * 120, y], skirtWeights(x, y)), k: [1.02, 1, 0.66, 0.8][step]! };
    });
  const rings = rows.map(ring);
  // The cloth is taut from the waist over the hips to the hem: each pleat hangs straight, whatever the body under it does.
  for (let i = 0; i < PLEATS * 4; i++) {
    const at = rings.map((r) => r[i]!.p);
    const reach = at.map(([x, , z]) => Math.hypot(x, z));
    const taut = reach.map((own, r) => {
      let most = own;
      for (let a = 0; a < r; a++) for (let b = r + 1; b < at.length; b++) most = Math.max(most, lerp(reach[a]!, reach[b]!, (at[a]![1] - at[r]![1]) / (at[a]![1] - at[b]![1])));
      return most;
    });
    rings.forEach((r, k) => {
      const [w, front, back] = [rows[k]![1], rows[k]![2], rows[k]![3]];
      const turn = Math.atan2(at[0]![0] / rows[0]![1], at[0]![2] / (at[0]![2] > 0 ? rows[0]![2] : -rows[0]![3]));
      const [x, z] = [Math.sin(turn) * w, Math.cos(turn) * (Math.cos(turn) > 0 ? front : -back)];
      const far = Math.hypot(x, z) || 1;
      // In front it falls closer.
      const hang = lerp(reach[k]!, taut[k]!, Math.cos(turn) > 0 ? 1 - 0.7 * Math.cos(turn) : 1);
      r[i] = { ...r[i]!, p: [(x / far) * hang, at[k]![1], (z / far) * hang] };
    });
  }
  // Bare legs, in the shade of the hem.
  s.both(() => s.loft([7, 14, 24, 32, 38, 44, 48.5, 54, 65, 76].map((y) => Array.from({ length: 14 }, (_, i) => ({ ...b.leg(i / 14, y), k: 1 - 0.24 * Math.min(1, Math.max(0, (y - 26) / 16)) }))), { tint: 'skin' }));
  // Closed inside, above the knees.
  s.fan(Array.from({ length: 16 }, (_, i) => {
    const a = (-i / 16) * Math.PI * 2;
    return b.corner([Math.sin(a) * 17.6, 78, Math.cos(a) * 13], undefined, 0, undefined, skirtWeights(Math.sin(a) * 17.6, 78));
  }), cloth(0.5));
  s.loft([...rings].reverse(), (r) => cloth(r === rows.length - 2 ? 0.84 : 1));
};

/** Along the shoe from heel to toe: [z, half-width, top of the sole, top]. */
const SHOE = [
  [-7.2, 3, 5.2, 10], [-6.5, 3.7, 5.2, 10.6], [-4.6, 4.1, 5.2, 10.2], [-1.6, 4.1, 5, 9.1], [1.4, 4.2, 4.6, 8.5], [3.4, 4.4, 4.2, 9], [4.9, 4.6, 3.9, 9.7], [7.6, 5, 3.4, 9.3],
  [10.8, 5.2, 3.1, 8.7], [13.6, 5.1, 3.2, 8.1], [15.8, 4.6, 3.6, 7.4], [17, 3.5, 3.9, 6.6],
] as const;
const OPENING = 3.4;

export const pennyLoafers: Draw = (s, b) => {
  const leather = (shade = 1): Paint => ({ tint: 'shoes', shade, crease: 40, occlusion: 0.4 });
  const place = feetPlace(b);
  s.both(() => {
    const w = [['leftFoot', 1]] as const;
    // The foot inside.
    s.loft([[-2, 2.8, 10], [0.6, 3.1, 11.6], [3, 3, 10.4], [5, 2.6, 8.8]].map(([z, half, top]) => [[-1, 6], [-0.9, top! * 0.86], [-0.5, top! * 0.98], [0, top!], [0.5, top! * 0.98], [0.9, top! * 0.86], [1, 6]].map(([x, y]): Corner => ({ p: place(x! * half!, y!, z!), w }))), { tint: 'skin', crease: 70 }, { closed: false });
    // Sides up to the rim and a little way in; closed over the toes.
    const upper = SHOE.map(([z, half, low, top]): Corner[] => {
      const open = z < OPENING && z > -6;
      const over = open
        ? [[-0.95, low], [-1.04, lerp(low, top, 0.5)], [-0.93, top - 0.3], [-0.84, top], [-0.7, top - 1.6], [0.7, top - 1.6], [0.84, top], [0.93, top - 0.3], [1.04, lerp(low, top, 0.5)], [0.95, low]]
        : [[-0.95, low], [-1.05, lerp(low, top, 0.42)], [-0.9, lerp(low, top, 0.76)], [-0.55, lerp(low, top, 0.95)], [-0.2, top], [0.2, top], [0.55, lerp(low, top, 0.95)], [0.9, lerp(low, top, 0.76)], [1.05, lerp(low, top, 0.42)], [0.95, low]];
      return over.map(([x, y], i) => ({ p: place(x! * half, y!, z), w, k: open && (i === 4 || i === 5) ? 0.4 : 1 }));
    });
    s.loft(upper, leather(), { start: true, end: true });
    // A welt standing out over the sole.
    const edge = (grow: number, dy: number) => (rows: readonly (readonly number[])[]) => rows.map(([z, half, low]) => [-1, 1].map((x): Corner => ({ p: place(x * (half! + grow), low! + dy, z! + Math.sign(z!) * 0.45), w })));
    const band = (grow: number, hi: number, lo: number, rows: readonly (readonly number[])[], paint: Paint) => {
      const [top, bottom] = [edge(grow, hi)(rows), edge(grow, lo)(rows)];
      s.loft(top.map((t, i) => [t[0]!, t[1]!, bottom[i]![1]!, bottom[i]![0]!]), paint, { start: true, end: true });
    };
    band(0.5, 0.3, -0.6, SHOE, leather(1.12));
    // The sole: a heel block, an arch and a rocker under the toes.
    const ground = (z: number) => (z < 1.4 ? 2.9 : z < 7 ? lerp(2.7, 0.5, (z - 1.4) / 5.6) : z < 12.4 ? 0 : lerp(0, 2, (z - 12.4) / 4.6));
    const sole = SHOE.filter(([z]) => z > -5).map(([z, half, low]) => [-1, -0.92, 0.92, 1].map((x, i): Corner => ({ p: place(x * (half + 0.35), i % 3 ? ground(z) : low - 0.4, z + Math.sign(z) * 0.2), w, k: i % 3 ? 0.8 : 1 })));
    s.loft(sole, leather(0.72), { start: true, end: true });
    const block = [[-7.3, 3.1], [-6.5, 3.8], [-4.6, 4.2], [-1.4, 4.3], [0.8, 4.3]].map(([z, half]) => [-1, -0.94, 0.94, 1].map((x, i): Corner => ({ p: place(x * half!, i % 3 ? 0 : 4.8, z!), w })));
    s.loft(block, leather(0.72), { start: true, end: true });
    // Strap across the vamp, and the tongue coming out from under it.
    const saddle = (z: number, half: number, lift: number) => [[-1.1, 5.8], [-1, 7.9], [-0.62, 9.35], [-0.2, 9.75], [0.2, 9.75], [0.62, 9.35], [1, 7.9], [1.1, 5.8]].map(([x, y]): Corner => ({ p: place(x! * half, y! + lift - Math.max(0, z - 5.4) * 0.16, z), w }));
    s.loft([saddle(4.9, 4.55, -0.3), saddle(5, 4.8, 0.35), saddle(7.7, 5.1, 0.35), saddle(7.8, 4.9, -0.3)], leather(1.06), { closed: false });
    s.loft([[5.4, 3.1, 9.7], [4, 3.2, 10.3], [2.7, 2.7, 10.9], [2.3, 2, 11]].map(([z, half, y]) => [[-1, -0.7], [-0.6, 0], [0.6, 0], [1, -0.7], [0.6, -0.8], [-0.6, -0.8]].map(([x, dy]): Corner => ({ p: place(x! * half!, y! + dy!, z!), w }))), leather(0.96), { start: true, end: true });
  });
};
