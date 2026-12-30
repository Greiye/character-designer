/** What low-poly hairstyles are made of: a cap over the skull and thick pointed locks, some on spring bones. */
import type { SpringParams } from '../../renderers/three/springs';
import { HEAD_CENTER, HEAD_SIDES, ON_HEAD, type Body } from './body';
import { onSkull } from './skull';
import { lerp, unit, type Corner, type Paint, type Sculpt, type Vec3, type Weights } from './sculpt';

/** A stop of a lock: around the head (turns), height, how far off the skin, half-width and thickness. */
type Stop = readonly [around: number, y: number, off: number, width: number, thick: number];

export const hair = (shade = 1): Paint => ({ tint: 'hair', shade, tile: 'hair', occlusion: 0.5 });
const CHUNK = [[-1, 0], [-0.55, 1], [0.55, 1], [1, 0], [0.5, -0.5], [-0.5, -0.5]] as const;

/** On the skull, or hanging straight down below the jaw. */
const place = (body: Body, around: number, y: number, off: number): Vec3 => {
  const high = onSkull(y);
  const p = body.head(around, Math.max(162, high), off).p;
  return [p[0], high + (y > 171 ? off * 0.5 : 0), p[2]];
};

interface LockOptions {
  shade?: number;
  /** Hair that has lost its color. */
  gray?: boolean;
  /** Stops where a spring bone starts. Everything above the first is fixed to the head. */
  bend?: readonly number[];
  spring?: SpringParams;
}
let serial = 0;
/** A name for a new lock's joints. */
export const lockName = (kind = 'hair'): string => `${kind}${serial++}_`;
/** Names start over with each hairdo. */
export const restart = (): void => void (serial = 0);

export function lock(s: Sculpt, body: Body, stops: readonly Stop[], o: LockOptions = {}): void {
  const points = stops.map(([a, y, off]) => place(body, a, y, off));
  const middle = points[Math.floor(points.length / 2)]!;
  const out = unit([middle[0], (middle[1] - HEAD_CENTER[1]) * 0.5, middle[2] - HEAD_CENTER[2]]);
  strand(s, points, stops.map(([, , , w, t]) => [w, t]), out, o);
}

/** A lock through given points. */
export function strand(s: Sculpt, points: readonly Vec3[], sizes: readonly (readonly [number, number])[], out: Vec3, o: LockOptions): void {
  const id = lockName();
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
  s.tube(points.map((p, i) => ({ p, w: holder[i]!, size: [...sizes[i]!] as [number, number] })), out, CHUNK, o.gray ? { color: '#a9a5b2', shade: o.shade, tile: 'hair' } : hair(o.shade));
}

/**
 * Hair lying on the skull down to the hairline: `front` over the forehead,
 * `side` before the ears, `back` at the nape.
 */
export function cap(s: Sculpt, body: Body, o: { front?: number; side?: number; back: number; grow?: number; shade?: number }): void {
  const { front = 175.6, side = 170.5, back, grow = 1.5 } = o;
  const edge = (a: number) => {
    const t = Math.min(a, 1 - a) * 2; // 0 in front, 1 at the back
    return t < 0.36 ? front : t < 0.52 ? side : lerp(side, back, Math.min(1, (t - 0.5) / 0.22));
  };
  const rows = [0, 0.3, 0.62, 0.86, 1].map((k) =>
    Array.from({ length: HEAD_SIDES }, (_, i) => {
      const a = i / HEAD_SIDES;
      return body.head(a, onSkull(lerp(edge(a), 180.6, k)), grow * (0.75 + 0.5 * k));
    }),
  );
  const under = Array.from({ length: HEAD_SIDES }, (_, i) => body.head(i / HEAD_SIDES, onSkull(edge(i / HEAD_SIDES) + 0.6), -0.3));
  s.loft([under, ...rows], (r) => hair((o.shade ?? 0.94) * (r ? 1 : 0.6)), { end: true });
}

export const BANG: SpringParams = { stiffness: 24, gravity: 0.1, maxAngle: 0.35 };
/** Bangs from the top of the forehead: [around, tip around, tip height, width]. */
export function bangs(s: Sculpt, body: Body, list: readonly (readonly [number, number, number, number])[], flat: boolean): void {
  list.forEach(([a, b, tip, w], i) => {
    const lift = 1.5 + (i % 2) * 0.5;
    if (flat) lock(s, body, [[lerp(a, b, 0.4), 175.6, 0.6, w * 0.8, 0.7], [lerp(a, b, 0.8), 173.6, 1.1, w * 0.8, 0.9], [b, tip + 0.6, 1, 0, 0]], { shade: 0.92 + (i % 3) * 0.04, bend: [0], spring: BANG });
    else lock(s, body, [[a * 0.7, 180, lift, w * 0.7, 1.4], [lerp(a, b, 0.4), 177.2, lift + 0.7, w, 1.8], [lerp(a, b, 0.75), 174, lift + 0.8, w * 0.85, 1.5], [b, tip, lift, 0, 0]], { shade: 0.92 + (i % 3) * 0.04, bend: [1], spring: BANG });
  });
}
export const FRINGE = [[-0.13, -0.15, 170.6, 2.5], [-0.045, -0.06, 171.4, 2.6], [0.05, 0.035, 171, 2.6], [0.13, 0.15, 170.4, 2.5]] as const;

/** Locks side by side from the ears round the back. Every other one lies a little deeper and darker. */
export function curtain(s: Sculpt, body: Body, count: number, from: number, stops: (around: number, under: boolean) => readonly Stop[], o: LockOptions): void {
  for (let i = 0; i < count; i++) {
    const a = from + ((1 - 2 * from) * i) / (count - 1);
    const under = i % 2 === 1;
    lock(s, body, stops(a, under), { ...o, shade: under ? 0.84 : 0.96 });
  }
}

export type Barber = (s: Sculpt, body: Body, hat: boolean) => void;
