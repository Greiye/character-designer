/** Hair and beards as chunky solids: a cap over the skull, and thick pointed locks, some on spring bones. */
import type { SpringParams } from '../../renderers/three/springs';
import { HEAD_CENTER, HEAD_SIDES, ON_HEAD, type Body } from './body';
import { lerp, unit, type Corner, type Paint, type Sculpt, type Vec3, type Weights } from './sculpt';

/** A stop of a lock: around the head (turns), height, how far off the skin, half-width and thickness. */
type Stop = readonly [around: number, y: number, off: number, width: number, thick: number];

const hair = (shade = 1): Paint => ({ tint: 'hair', shade, tile: 'hair' });
const CHUNK = [[-1, 0], [-0.55, 1], [0.55, 1], [1, 0], [0.5, -0.5], [-0.5, -0.5]] as const;

/** On the skull, or hanging straight down below the jaw. */
const place = (body: Body, around: number, y: number, off: number): Vec3 => {
  const p = body.head(around, Math.max(162, y), off).p;
  return [p[0], y, p[2]];
};

interface LockOptions {
  shade?: number;
  /** Stops where a spring bone starts. Everything above the first is fixed to the head. */
  bend?: readonly number[];
  spring?: SpringParams;
}
let serial = 0;

function lock(s: Sculpt, body: Body, stops: readonly Stop[], o: LockOptions = {}): void {
  const points = stops.map(([a, y, off]) => place(body, a, y, off));
  const middle = points[Math.floor(points.length / 2)]!;
  const out = unit([middle[0], (middle[1] - HEAD_CENTER[1]) * 0.5, middle[2] - HEAD_CENTER[2]]);
  strand(s, points, stops.map(([, , , w, t]) => [w, t]), out, o);
}

/** A lock through given points. */
function strand(s: Sculpt, points: readonly Vec3[], sizes: readonly (readonly [number, number])[], out: Vec3, o: LockOptions): void {
  const id = `hair${serial++}_`;
  const breaks = o.bend ?? [];
  const holder: Weights[] = points.map(() => ON_HEAD);
  let parent = 'head';
  breaks.forEach((from, j) => {
    const to = breaks[j + 1] ?? points.length - 1;
    parent = s.joint(`${id}${j}`, parent, points[from]!, points[to]!, {
      hitRadius: 0.012, ...o.spring, stiffness: (o.spring?.stiffness ?? 14) * 0.75 ** j,
    });
    for (let i = from; i < points.length; i++) holder[i] = [[parent, 1]];
  });
  s.tube(points.map((p, i) => ({ p, w: holder[i]!, size: [...sizes[i]!] as [number, number] })), out, CHUNK, hair(o.shade));
}

/**
 * Hair lying on the skull down to the hairline: `front` over the forehead,
 * `side` before the ears, `back` at the nape.
 */
function cap(s: Sculpt, body: Body, o: { front?: number; side?: number; back: number; grow?: number; shade?: number }): void {
  const { front = 175.6, side = 170.5, back, grow = 1.5 } = o;
  const edge = (a: number) => {
    const t = Math.min(a, 1 - a) * 2; // 0 in front, 1 at the back
    return t < 0.36 ? front : t < 0.52 ? side : lerp(side, back, Math.min(1, (t - 0.5) / 0.22));
  };
  const rows = [0, 0.3, 0.62, 0.86, 1].map((k) =>
    Array.from({ length: HEAD_SIDES }, (_, i) => {
      const a = i / HEAD_SIDES;
      return body.head(a, lerp(edge(a), 180.6, k), grow * (0.75 + 0.5 * k));
    }),
  );
  const under = Array.from({ length: HEAD_SIDES }, (_, i) => body.head(i / HEAD_SIDES, edge(i / HEAD_SIDES) + 0.6, -0.3));
  s.loft([under, ...rows], (r) => hair((o.shade ?? 0.94) * (r ? 1 : 0.6)), { end: true });
}

const BANG: SpringParams = { stiffness: 24, gravity: 0.1, maxAngle: 0.35 };
/** Bangs from the top of the forehead: [around, tip around, tip height, width]. */
function bangs(s: Sculpt, body: Body, list: readonly (readonly [number, number, number, number])[], flat: boolean): void {
  list.forEach(([a, b, tip, w], i) => {
    const lift = 1.5 + (i % 2) * 0.5;
    if (flat) lock(s, body, [[lerp(a, b, 0.4), 175.6, 0.6, w * 0.8, 0.7], [lerp(a, b, 0.8), 173.6, 1.1, w * 0.8, 0.9], [b, tip + 0.6, 1, 0, 0]], { shade: 0.92 + (i % 3) * 0.04, bend: [0], spring: BANG });
    else lock(s, body, [[a * 0.7, 180, lift, w * 0.7, 1.4], [lerp(a, b, 0.4), 177.2, lift + 0.7, w, 1.8], [lerp(a, b, 0.75), 174, lift + 0.8, w * 0.85, 1.5], [b, tip, lift, 0, 0]], { shade: 0.92 + (i % 3) * 0.04, bend: [1], spring: BANG });
  });
}
const FRINGE = [[-0.13, -0.15, 170.6, 2.5], [-0.045, -0.06, 171.4, 2.6], [0.05, 0.035, 171, 2.6], [0.13, 0.15, 170.4, 2.5]] as const;

/** Locks side by side from the ears round the back. Every other one lies a little deeper and darker. */
function curtain(s: Sculpt, body: Body, count: number, from: number, stops: (around: number, under: boolean) => readonly Stop[], o: LockOptions): void {
  for (let i = 0; i < count; i++) {
    const a = from + ((1 - 2 * from) * i) / (count - 1);
    const under = i % 2 === 1;
    lock(s, body, stops(a, under), { ...o, shade: under ? 0.84 : 0.96 });
  }
}

/** A stiff point standing off the head. */
function spike(s: Sculpt, dir: Vec3, length: number, width: number, shade: number): void {
  const d = unit(dir);
  const from: Vec3 = [d[0] * 6.4, HEAD_CENTER[1] + 1 + d[1] * 8.4, HEAD_CENTER[2] - 1 + d[2] * 7.6];
  const at = (k: number, droop: number): Vec3 => [from[0] + d[0] * length * k, from[1] + d[1] * length * k - droop, from[2] + d[2] * length * k];
  strand(s, [at(0, 0), at(0.45, 0), at(1, 1.2)], [[width, width], [width * 0.72, width * 0.72], [0, 0]], Math.abs(d[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1], { shade, bend: [0], spring: { stiffness: 40, gravity: 0.05, maxAngle: 0.25, collide: false } });
}

type Barber = (s: Sculpt, body: Body, hat: boolean) => void;
const STYLES: Record<string, Barber> = {
  'hair.buzz': (s, b) => cap(s, b, { front: 175, side: 170.5, back: 161.5, grow: 0.55, shade: 0.9 }),
  // One big faceted ball, open at the face, a little uneven like curls.
  'hair.afro': (s, b, hat) => {
    cap(s, b, { back: 161.5, grow: hat ? 0.8 : 1.4 });
    if (hat) return;
    const sides = 14;
    const [cy, cz] = [HEAD_CENTER[1] + 5, HEAD_CENTER[2] - 1.6];
    const ring = (k: number, r: number) =>
      Array.from({ length: sides }, (_, i): Corner => {
        const a = i / sides;
        const face = Math.min(a, 1 - a) < 0.19;
        const up = face ? Math.max(k, 0.24) : k; // up to the hairline in front
        const [flat, size] = [Math.sqrt(1 - up * up), (i + r) % 2 ? 1.05 : 0.97];
        return { p: [Math.sin(a * Math.PI * 2) * flat * 13.6 * size, cy + up * 13.6 * size, cz + Math.cos(a * Math.PI * 2) * flat * 13.4 * size], w: ON_HEAD };
      });
    const heights = [-0.72, -0.36, 0, 0.34, 0.64, 0.86, 0.97];
    const inner = Array.from({ length: sides }, (_, i) => {
      const a = i / sides;
      return b.head(a, Math.min(a, 1 - a) < 0.19 ? 175.6 : 164, 0.2);
    });
    s.loft([inner, ...heights.map(ring)], (r) => hair(0.8 + 0.03 * r), { end: true });
  },
  'hair.crop': (s, b, hat) => {
    cap(s, b, { back: 161.5, grow: hat ? 0.7 : 1.5 });
    bangs(s, b, hat ? FRINGE : [[0.14, 0.17, 171.6, 2.4], [0.09, 0.09, 172, 2.6], [0.02, 0, 172.2, 2.6], [-0.05, -0.09, 172, 2.6], [-0.13, -0.16, 171.4, 2.4]], hat);
    if (hat) return;
    // The top is brushed up and back in three thick waves.
    for (const [a, w] of [[0.07, 3], [-0.07, 3], [0, 3.4]] as const) lock(s, b, [[a, 176.6, 1.4, w * 0.8, 1.6], [a, 179.6, 2.4, w, 2.3], [a + 0.5, 179.4, 2.1, w, 2], [a + 0.5, 175, 1.4, 0, 0]], { shade: a ? 0.94 : 1 });
  },
  'hair.spiky': (s, b, hat) => {
    cap(s, b, { back: 161, grow: hat ? 0.7 : 1.4 });
    bangs(s, b, [[-0.12, -0.17, 169.6, 2.7], [-0.03, -0.075, 170.6, 2.6], [0.05, 0.03, 169.8, 2.8], [0.13, 0.17, 169.4, 2.6]], hat);
    if (hat) return; // the hat flattens the spikes
    for (const [x, y, z, l] of [[0.3, 1, 0.5, 10], [-0.35, 1, 0.45, 9.5], [0, 1, 0, 12], [0.85, 0.75, 0.1, 10], [-0.85, 0.75, 0.1, 10], [0.45, 0.8, -0.65, 11], [-0.45, 0.8, -0.65, 11], [0.8, 0.2, -0.65, 9], [-0.8, 0.2, -0.65, 9], [0, 0.45, -1, 11], [0, -0.1, -1, 8]] as const) {
      spike(s, [x, y, z], l, 3.7, 0.9 + 0.1 * Math.max(0, y));
    }
  },
  'hair.bob': (s, b, hat) => {
    cap(s, b, { back: 164, grow: hat ? 0.8 : 1.7 });
    curtain(s, b, 8, 0.19, (a, under) => [[a, 176.5, hat ? 0.5 : 1, 2.6, 1.2], [a, 170, under ? 1.6 : 2.2, 3.3, 1.7], [a, 163, under ? 2 : 2.7, 3.5, 1.9], [a, 157, under ? 1.2 : 1.7, 2.7, 1.5], [a, 154.6, 0.4, 1, 0.6]], { bend: [1], spring: { stiffness: 15, drag: 0.25, maxAngle: 0.45 } });
    bangs(s, b, FRINGE, hat);
  },
  'hair.long': (s, b, hat) => {
    cap(s, b, { back: 164, grow: hat ? 0.8 : 1.7 });
    curtain(s, b, 7, 0.27, (a, under) => {
      const out = under ? 0 : 0.7;
      // Behind the shoulders, so the ends lie on the back.
      const back = 1 - Math.min(1, Math.abs(a - 0.5) / 0.23) * 0.45;
      return [[a, 176.5, hat ? 0.5 : 1, 2.7, 1.2], [a, 168, 1.8 + out, 3.6, 1.8], [lerp(a, 0.5, 0.1), 158, 2.2 + out, 3.7, 1.9], [lerp(a, 0.5, 0.35), 147, 4.6 + out, 3.4, 1.8], [lerp(a, 0.5, 0.42), 147 - 13 * back, 6 + out, 2.8, 1.5], [lerp(a, 0.5, 0.42), 143 - 19 * back, 5.6 + out, 0, 0]];
    }, { bend: [1, 3], spring: { stiffness: 12, drag: 0.25, gravity: 0.5 } });
    // One lock before each ear.
    for (const side of [1, -1]) lock(s, b, [[side * 0.17, 176, 1.2, 2, 1.1], [side * 0.18, 168, 1.7, 2.3, 1.3], [side * 0.18, 160, 1.7, 2, 1.2], [side * 0.17, 152.5, 1.4, 0, 0]], { shade: 0.98, bend: [1], spring: { stiffness: 13, maxAngle: 0.5 } });
    bangs(s, b, FRINGE, hat);
  },
  // Uncombed: spikes on the crown, ragged locks down the back and two in front of the shoulders.
  'hair.mane': (s, b, hat) => {
    cap(s, b, { back: 162, grow: hat ? 0.8 : 1.8 });
    curtain(s, b, 9, 0.24, (a, under) => {
      const out = under ? 0.4 : 1.8;
      const back = 1 - Math.min(1, Math.abs(a - 0.5) / 0.26) * 0.45;
      const tip = (under ? 116 : 121) + 17 * (1 - back);
      return [[a, 177, hat ? 0.5 : 1.4, 2.6, 1.4], [a, 168, 1.8 + out, 3.6, 2], [lerp(a, 0.5, 0.1), 157, 3.2 + out, 3.7, 2.1], [lerp(a, 0.5, 0.3), 145, 7.6 + out, 3.4, 2], [lerp(a, 0.5, 0.36), lerp(145, tip, 0.5), 8.6 + out, 2.5, 1.6], [lerp(a, 0.5, 0.36), tip, 8 + out, 0, 0]];
    }, { bend: [1, 3], spring: { stiffness: 14, drag: 0.25, gravity: 0.4 } });
    for (const side of [1, -1]) lock(s, b, [[side * 0.17, 176, 1.4, 2.1, 1.2], [side * 0.18, 166, 2.6, 2.6, 1.6], [side * 0.16, 155, 3.4, 2.2, 1.5], [side * 0.12, 144, 6.4, 1.7, 1.2], [side * 0.12, 133, 6.6, 0, 0]], { shade: 0.98, bend: [1, 3], spring: { stiffness: 16, maxAngle: 0.4 } });
    bangs(s, b, [[-0.13, -0.17, 167.4, 2.6], [-0.05, -0.085, 166.6, 2.7], [0.02, -0.02, 168.4, 2.4], [0.12, 0.15, 168.6, 2.6]], hat);
    if (hat) return;
    for (const [x, y, z, l] of [[0.4, 1, 0.3, 9], [-0.5, 1, 0.2, 9.5], [0.1, 1, -0.4, 9], [1, 0.5, 0, 10.5], [-1, 0.5, 0, 10.5], [1, -0.1, -0.3, 11.5], [-1, -0.1, -0.3, 11.5], [0.6, 0.5, -0.8, 10], [-0.6, 0.5, -0.8, 10], [0.9, -0.7, -0.6, 11], [-0.9, -0.7, -0.6, 11]] as const) spike(s, [x, y, z], l, 3.3, 0.92 + 0.08 * y);
  },
  'hair.twintails': (s, b, hat) => {
    cap(s, b, { back: 162, grow: hat ? 0.7 : 1.5 });
    bangs(s, b, FRINGE, hat);
    s.both(() => {
      const [x, y, z] = b.head(0.3, 173, 2.4).p;
      const id = `tail${serial++}_`;
      const path: Vec3[] = [[x - 0.8, y, z], [x + 3.6, y + 0.8, z - 0.6], [x + 6.4, y - 6, z - 1.4], [x + 7, y - 14, z - 1.8], [x + 6.2, y - 22, z - 1.4], [x + 4.8, y - 29, z - 0.8]];
      const first = s.joint(`${id}0`, 'head', path[1]!, path[3]!, { stiffness: 10, drag: 0.2, gravity: 0.5, hitRadius: 0.03 });
      const second = s.joint(`${id}1`, first, path[3]!, path[5]!, { stiffness: 7, drag: 0.2, gravity: 0.6, hitRadius: 0.03 });
      const sizes = [1.5, 2.3, 3.8, 3.9, 2.8, 0];
      s.tube(path.map((p, i) => ({ p, w: i < 1 ? ON_HEAD : [[i < 3 ? first : second, 1]], size: [sizes[i]!, sizes[i]! * 0.85] })), [0, 0, 1], [[-1, 0], [-0.5, 0.9], [0.5, 0.9], [1, 0], [0.5, -0.9], [-0.5, -0.9]], hair());
      s.tube([[0.2, 2.3], [2.2, 2.5]].map(([k, r]) => ({ p: [x + k!, y + k! * 0.18, z - k! * 0.14], w: ON_HEAD, size: [r!, r!] })), [0, 0, 1], [[-1, 0], [-0.5, 0.87], [0.5, 0.87], [1, 0], [0.5, -0.87], [-0.5, -0.87]], { tint: 'accent', tile: 'knit' });
    });
  },
  // A big wave from a side parting, tucked behind the ears.
  'hair.swept': (s, b, hat) => {
    cap(s, b, { back: 160.5, grow: hat ? 0.8 : 1.6 });
    const sway = { bend: [2], spring: BANG };
    if (hat) return bangs(s, b, [[0.1, 0.02, 171, 2.8], [0.02, -0.08, 170, 2.8], [-0.06, -0.17, 168.6, 2.6]], true);
    lock(s, b, [[0.11, 178, 1.6, 2.6, 1.7], [0.02, 178.4, 3, 3.6, 2.4], [-0.09, 175.8, 3.4, 3.7, 2.3], [-0.17, 171.4, 2.6, 2.7, 1.7], [-0.215, 166.6, 1.8, 0, 0]], { ...sway, shade: 1 });
    lock(s, b, [[0.09, 179.6, 1.8, 3, 1.8], [-0.06, 179.8, 3, 3.6, 2.4], [-0.2, 177, 2.8, 3.8, 2.2], [-0.29, 171, 2, 3, 1.7], [-0.33, 165, 1.4, 0, 0]], { ...sway, shade: 0.93 });
    lock(s, b, [[0.12, 178.4, 1.5, 2.4, 1.4], [0.19, 175.4, 2, 3, 1.8], [0.24, 171, 1.8, 2.7, 1.6], [0.29, 166, 1.3, 0, 0]], { ...sway, shade: 0.95 });
    for (const [a, w] of [[0.36, 3.4], [-0.38, 3.4], [0.48, 3.8]] as const) lock(s, b, [[a, 179, 1.8, w * 0.8, 1.6], [a, 174, 2.4, w, 2], [a, 166, 2, w * 0.9, 1.7], [a, 158.5, 1.5, 0, 0]], { shade: a > 0.45 ? 0.96 : 0.86, bend: [2], spring: { stiffness: 18, maxAngle: 0.35 } });
  },
};
export const HAIR_PARTS: readonly string[] = Object.keys(STYLES);

export function hairdo(s: Sculpt, body: Body, id: string, hat: boolean): void {
  serial = 0;
  STYLES[id]?.(s, body, hat);
}

const BEARDS: Record<string, { grow: number; drop: number; paint: Paint }> = {
  'beard.stubble': { grow: 0.12, drop: 0, paint: { tint: 'skin', shade: 0.74 } },
  'beard.short': { grow: 1, drop: 0, paint: hair(0.9) },
  'beard.full': { grow: 1.8, drop: 5.5, paint: hair(0.92) },
};
export const BEARD_PARTS: readonly string[] = Object.keys(BEARDS);

export function beard(s: Sculpt, body: Body, id: string): void {
  const b = BEARDS[id];
  if (!b) return;
  // From one sideburn under the mouth to the other. Points are at the head's own corners, so it lies flat on it.
  const turns = [-0.25, -1 / 6, -1 / 12, 0, 1 / 12, 1 / 6, 0.25];
  const upper = [169, 163.6, 160.4, 159.9, 160.4, 163.6, 169];
  const lower = [163, 158.8, 157.4, 156.9, 157.4, 158.8, 163];
  const ring = (at: (i: number) => number, off: number, down = 0): Corner[] =>
    turns.map((a, i) => {
      const c = body.head(a, at(i), off * (i === 0 || i === 6 ? 0.5 : 1));
      const chin = [0, 0.4, 0.88, 1][3 - Math.abs(i - 3)]!;
      return { ...c, p: [c.p[0] * (1 - 0.25 * (down / 6) * chin), c.p[1] - down * chin, c.p[2]] };
    });
  const rows = [ring((i) => upper[i]! + 0.3, -0.2), ring((i) => upper[i]!, b.grow), ring((i) => (upper[i]! + lower[i]!) / 2, b.grow * 1.15, b.drop * 0.3), ring((i) => lower[i]!, b.grow * 0.9, b.drop)];
  s.loft([...rows, ring((i) => lower[i]!, -1.2, b.drop * 0.5)], b.paint, { closed: false });
  // Mustache.
  const lip = (x: number, y: number, off: number) => body.onHead([x, y, body.faceZ(x, y) + off]);
  const [half, tip] = [3.5, b.drop ? 160.6 : 161.2];
  s.piece(() => {
    for (const side of [1, -1]) {
      const [a, c, d, e] = [lip(0, 164, b.grow * 0.9), lip(0, 162.7, b.grow * 0.9), lip(side * half, tip, b.grow * 0.6), lip(side * half * 0.8, 163.6, b.grow * 0.7)];
      s.quad(b.paint, a, c, d, e);
      s.quad({ ...b.paint, shade: (b.paint.shade ?? 1) * 0.8 }, c, lip(0, 162.9, -0.1), lip(side * half, tip + 0.2, -0.1), d);
      s.quad(b.paint, a, e, lip(side * half * 0.8, 163.8, -0.1), lip(0, 164.2, -0.1));
    }
  });
}
