/**
 * Cutting the mesh with planes, for clothes and armor that end where they
 * should instead of at the nearest edge of a big triangle.
 *
 * Points are mesh centimeters before any reshaping for a body type, folded
 * onto the character's left (+x) side, so one description covers both sides.
 */
export type Vec3 = [number, number, number];

/** The half space a*x + b*y + c*z >= d. */
export type Plane = readonly [a: number, b: number, c: number, d: number];

export const above = (y: number): Plane => [0, 1, 0, y];
export const below = (y: number): Plane => [0, -1, 0, -y];
/** Further from / closer to the middle of the body than x. */
export const outside = (x: number): Plane => [1, 0, 0, x];
export const within = (x: number): Plane => [-1, 0, 0, -x];
export const frontOf = (z: number): Plane => [0, 0, 1, z];
export const behind = (z: number): Plane => [0, 0, -1, -z];

/** A line of the body to measure along: `past(d)` is beyond d centimeters from its start, `upTo(d)` before it. */
export function axis(from: Vec3, to: Vec3) {
  const dir = [0, 1, 2].map((i) => to[i]! - from[i]!) as Vec3;
  const length = Math.hypot(...dir);
  const [a, b, c] = dir.map((v) => v / length) as Vec3;
  const start = a * from[0] + b * from[1] + c * from[2];
  return {
    dir: [a, b, c] as Vec3,
    length,
    past: (d: number): Plane => [a, b, c, start + d],
    upTo: (d: number): Plane => [-a, -b, -c, -start - d],
  };
}

/** Shoulder to wrist (the arm bends a little; one line is close enough), and wrist to fingertips. */
export const ARM = axis([17.5, 141, 0], [64.1, 114.2, 0]);
export const HAND = axis([64.1, 114.2, 0], [80.6, 101, 0]);

export const distance = (p: ArrayLike<number>, [a, b, c, d]: Plane): number => a * Math.abs(p[0]!) + b * p[1]! + c * p[2]! - d;

/** The part of a convex polygon inside every plane. Points are x, y, z and then anything else to interpolate. */
export function clip(polygon: number[][], planes: readonly Plane[]): number[][] {
  let points = polygon;
  for (const plane of planes) {
    const next: number[][] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % points.length]!;
      const da = distance(a, plane);
      const db = distance(b, plane);
      if (da >= 0) next.push(a);
      if (da > 0 !== db > 0 && da !== 0 && db !== 0) next.push(mix(a, b, da / (da - db)));
    }
    points = next;
    if (points.length < 3) return [];
  }
  return points;
}

/** Where a convex polygon crosses a plane: the two ends of the cut, or null. */
export function crossing(polygon: number[][], plane: Plane): [number[], number[]] | null {
  const ends: number[][] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const da = distance(a, plane);
    const db = distance(b, plane);
    if (da >= 0 !== db >= 0) ends.push(mix(a, b, da / (da - db)));
  }
  return ends.length === 2 ? (ends as [number[], number[]]) : null;
}

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i]! - v) * k);
