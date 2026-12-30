/**
 * Parts both PSX characters are built from. The shapes only carry the
 * silhouette; folds, lacing, trim and faces are painted. Tables are in
 * centimeters on the Humanoid rig's bind pose.
 */
import { ARM_SPAN, BODY, EAR_X, FACE_SCALE, FACE_TOP, HAIR, LEG_SPAN, TORSO_SPAN, type Region } from './regions';
import type { PsxMesh, Vec3, Vertex, Weights } from './mesh';

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const ease = (v: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
/** A point of a region, 0..1 across and down, half a pixel clear of its neighbors. */
export const spot = ([x, y, w, h]: Region, u: number, v: number): [number, number] => [x + 0.5 + clamp(u) * (w - 1), y + 0.5 + clamp(v) * (h - 1)];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Weights along bones, blending `half` centimeters around each joint. */
export function blend(v: number, bones: string[], at: number[], half: number[]): Weights {
  for (let i = 0; i < at.length; i++) {
    if (v >= at[i]! + half[i]!) continue;
    const k = ease(v, at[i]! - half[i]!, at[i]! + half[i]!);
    return [[bones[i]!, 1 - k], [bones[i + 1]!, k]];
  }
  return [[bones[bones.length - 1]!, 1]];
}
export const trunk = (y: number): Weights => blend(y, ['hips', 'spine', 'chest', 'neck', 'head'], [101, 119, 149, 156], [5, 6, 2.5, 2]);
export const ON_HEAD: Weights = [['head', 1]];

/** Height, half width, depth in front, depth behind. Bottom to top. */
export type TorsoTable = readonly (readonly [y: number, w: number, front: number, back: number])[];

/** The half ring from the front to the back at a height, `grow` centimeters out. With `bust` the chest is fullest to the sides of the middle. */
export function torsoAt(TORSO: TorsoTable, y: number, around: number, grow = 0, bust = false): Vec3 {
  let i = 1;
  while (i < TORSO.length - 1 && TORSO[i]![0] < y) i++;
  const [a, b] = [TORSO[i - 1]!, TORSO[i]!];
  const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  const [w, f, back] = [1, 2, 3].map((n) => lerp(a[n]!, b[n]!, k) + grow) as Vec3;
  return ringAt([y, w, f, back], around, bust);
}

export function ringAt([y, w, f, back]: TorsoTable[number], around: number, bust: boolean): Vec3 {
  const angle = around * Math.PI;
  const c = Math.cos(angle);
  let z = Math.sign(c) * Math.abs(c) ** 0.8 * (c > 0 ? f : back);
  if (bust && around < 0.4) z += 1.3 * Math.exp(-(((around - 0.17) / 0.09) ** 2) - ((y - 127) / 5) ** 2) - 0.9 * Math.exp(-((around / 0.07) ** 2) - ((y - 128) / 6) ** 2);
  return [Math.sin(angle) ** 0.82 * w, y, z];
}

export const TORSO_HALF = 6;
export function torso(m: PsxMesh, TORSO: TorsoTable, bust = false): void {
  const [top, bottom] = TORSO_SPAN;
  m.both(() =>
    m.loft(
      TORSO.map((row) =>
        Array.from({ length: TORSO_HALF + 1 }, (_, i): Vertex => {
          const u = i / TORSO_HALF;
          return { p: ringAt(row, u, bust), t: spot(BODY.torso, u, (top - row[0]) / (top - bottom)), w: trunk(row[0]) };
        }),
      ),
    ),
  );
}

export function neck(m: PsxMesh, NECK: TorsoTable): void {
  m.both(() =>
    m.loft(
      NECK.map(([y, w, f, b], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (i / 4) * Math.PI;
          return { p: [Math.sin(a) * w, y, Math.cos(a) * (a < 1.6 ? f : b) + 0.2], t: spot(BODY.neck, i / 4, 1 - r / 2), w: trunk(y) };
        }),
      ),
    ),
  );
}

/** An arm of the rig: its joints, and how far apart they are. */
export class Limb {
  readonly upper: number;
  readonly lower: number;
  constructor(
    readonly shoulder: Vec3,
    readonly elbow: Vec3,
    readonly wrist: Vec3,
  ) {
    this.upper = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
    this.lower = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
  }

  /** The point this far from the shoulder, and which way is up there. */
  at(d: number): { at: Vec3; up: Vec3 } {
    const { shoulder, elbow, wrist, upper, lower } = this;
    const [a, b, along, length] = d > upper ? [elbow, wrist, d - upper, lower] : [shoulder, elbow, d, upper];
    const dir: Vec3 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
    return { at: add(a, dir, along), up: [-dir[1], dir[0], 0] };
  }
}

const ARM_SIDES = 6;
/** Distance from the shoulder joint, half height, half depth. */
export type ArmTable = readonly (readonly [d: number, h: number, z: number])[];
/** Height, center x, half width, half depth, center z. */
export type LegTable = readonly (readonly [y: number, x: number, w: number, d: number, z: number])[];

export function arms(m: PsxMesh, limb: Limb, ARM: ArmTable): void {
  const [from, to] = ARM_SPAN;
  m.both(() =>
    m.loft(
      ARM.map(([d, h, z]) => {
        const { at, up } = limb.at(d);
        const w = blend(d, ['chest', 'leftUpperArm', 'leftLowerArm', 'leftHand'], [0, limb.upper, limb.upper + limb.lower], [5, 4, 2.5]);
        return Array.from({ length: ARM_SIDES + 1 }, (_, i): Vertex => {
          const a = (i / ARM_SIDES) * Math.PI * 2;
          const p = add(at, up, Math.cos(a) * h);
          p[2] += Math.sin(a) * z;
          return { p, t: spot(BODY.arm, i / ARM_SIDES, (d - from) / (to - from)), w };
        });
      }),
    ),
  );
}

export function hands(m: PsxMesh, limb: Limb, size = 1): void {
  const { at: wrist, up } = limb.at(limb.upper + limb.lower - 1.5);
  const dir: Vec3 = [up[1], -up[0], 0];
  const w: Weights = [['leftHand', 1]];
  /** Along the hand: distance, half thickness, half width, sideways shift, curl toward the palm. */
  const PALM: [number, number, number, number, number][] = [[0, 2.1, 2.5, 0, 0], [6.5, 1.5, 4.1, 0.2, 0.2], [11.5, 1.1, 3.5, 0, 1.1], [17, 0.6, 1.7, -0.2, 3]];
  m.both(() => {
    const rows = PALM.map(([d, h, z, shift, curl], r) =>
      Array.from({ length: 7 }, (_, i): Vertex => {
        const a = (i / 6) * Math.PI * 2;
        const p = add(add(wrist, dir, d * size), up, (Math.cos(a) * h - curl) * size);
        p[2] += (shift + Math.sin(a) * z) * size;
        return { p, t: spot(BODY.hand, i / 6, r / 3), w };
      }),
    );
    m.loft(rows);
    m.cap(rows[3]!.slice(0, 6));
    const THUMB: [number, number, number, number][] = [[1.5, 1.6, 1.3, -0.3], [6, 4.7, 1.05, -1], [10, 6, 0.5, -1.9]];
    m.loft(
      THUMB.map(([d, z, thick, drop], r) =>
        Array.from({ length: 4 }, (_, i): Vertex => {
          const a = (i / 3) * Math.PI * 2;
          const p = add(add(wrist, dir, (d + Math.sin(a) * thick * 0.8) * size), up, (drop + Math.cos(a) * thick) * size);
          p[2] += (z - Math.sin(a) * thick * 0.5) * size;
          return { p, t: spot(BODY.hand, 0.1 + 0.27 * (i / 3), 0.35 + 0.3 * r), w };
        }),
      ),
    );
  });
}

const LEG_SIDES = 8;
/** A corner of the leg at any height; 0 is in front, 2 outside. */
export function legPoint(LEG: LegTable, y: number, side: number): Vec3 {
  // From the hip down.
  let i = 1;
  while (i < LEG.length - 1 && LEG[i]![0] > y) i++;
  const [a, b] = [LEG[i - 1]!, LEG[i]!];
  const k = (y - a[0]) / (b[0] - a[0] || 1);
  const [x, w, d, z] = [1, 2, 3, 4].map((n) => lerp(a[n]!, b[n]!, k)) as [number, number, number, number];
  const angle = (side / LEG_SIDES) * Math.PI * 2;
  return [x + Math.sin(angle) * w, y, z + Math.cos(angle) * d];
}
export interface LegShape {
  leg: LegTable;
  /** Along the foot: z, half width, height, sole. */
  foot: readonly (readonly [number, number, number, number])[];
  footX: number;
}

export function legs(m: PsxMesh, { leg: LEG, foot: FOOT, footX }: LegShape): void {
  const [top, bottom] = LEG_SPAN;
  m.both(() =>
    m.loft(
      LEG.map(([y, x, w, d, z]) =>
        Array.from({ length: LEG_SIDES + 1 }, (_, i): Vertex => {
          const a = (i / LEG_SIDES) * Math.PI * 2;
          return {
            p: [x + Math.sin(a) * w, y, z + Math.cos(a) * d],
            t: spot(BODY.leg, i / LEG_SIDES, (top - y) / (top - bottom)),
            w: blend(-y, ['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot'], [-91, -50.8, -9], [4, 5, 3]),
          };
        }),
      ),
    ),
  );
  m.both(() => {
    const rows = FOOT.map(([z, w, h, low], r) => {
      const x = footX + 0.03 * z;
      const outline: [number, number][] = [[-w, low], [-w * 1.03, low + 2], [-w * 0.45, h], [w * 0.45, h], [w * 1.03, low + 2], [w, low]];
      return outline.map(([dx, y], i): Vertex => ({ p: [x + dx, y, z], t: spot(BODY.foot, r / 3, [1, 0.72, 0.12, 0.12, 0.72, 1][i]!), w: [['leftFoot', 1]] }));
    });
    m.loft(rows);
    m.loft(rows.map((row, r) => [row[5]!, row[0]!].map((v, i): Vertex => ({ ...v, t: spot(BODY.sole, i, r / 3) }))));
    for (const row of [rows[0]!, rows[3]!]) m.cap(row.map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, row === rows[0] ? 0.02 : 0.98, 1 - i / 7) })));
  });
}

/** Height, half width, how far the middle and the side stand forward. Chin to forehead, always nine rows. */
export type HeadTable = readonly (readonly [y: number, w: number, front: number, side: number])[];
/** Columns from the middle to the side. The second one is the side of the nose. */
const TURN = [0, 0.13, 0.4, 0.66, 1];
/** The jaw rises toward the ear, per row. */
const JAW = [4, 4.4, 4, 2.4, 0.8];

function headPoint(HEAD: HeadTable, row: number, column: number): Vec3 {
  const [y, w, front, side] = HEAD[row]!;
  const a = (TURN[column]! * Math.PI) / 2;
  // The nose only lifts the middle column.
  const nose = row === 5 ? 1.9 : row === 4 ? 0.2 : 0;
  const flat = front - nose;
  let z = side + (flat - side) * Math.cos(a) ** 0.72;
  if (!column) z += nose;
  // Eye sockets.
  if (row === 6 && column === 2) z -= 0.35;
  return [Math.sin(a) * w, y + (JAW[row] ?? 0) * TURN[column]! ** 2.4, z];
}

/** `ears`: how far their tips go out, up and back, for pointed ones. */
export function head(m: PsxMesh, HEAD: HeadTable, ears: Vec3 | null = null): void {
  const [x0] = BODY.face;
  const axis = x0 + BODY.face[2] / 2;
  m.both(
    () =>
      m.loft(
        HEAD.map((_, r) => {
          let u = 0;
          const row = TURN.map((_, c): Vertex => {
            const p = headPoint(HEAD, r, c);
            if (c) {
              const q = headPoint(HEAD, r, c - 1);
              // Straight from the front over the features, unrolled along the cheek.
              u += c < 4 ? p[0] - q[0] : 0.85 * Math.hypot(p[0] - q[0], p[2] - q[2]);
            }
            return { p, t: [axis + u * FACE_SCALE, r ? Math.min(231.5, 0.5 + (FACE_TOP - p[1]) * FACE_SCALE) : 231.5], w: ON_HEAD };
          });
          // Past the ear, under the hair.
          const [x, y, z] = row[4]!.p;
          return [...row, { p: [x * 0.92, y + (JAW[r] ?? 0) * 0.7, z - 5], t: [Math.min(248, row[4]!.t[0] + 4.2 * FACE_SCALE), row[4]!.t[1] - (JAW[r] ?? 0) * 0.7 * FACE_SCALE], w: ON_HEAD }];
        }),
      ),
    axis,
  );
  // Ears, over the painted ones.
  const ear = (p: Vec3, u: number, point = 0): Vertex => ({ p: ears ? add(p, ears, point) : p, t: [axis + EAR_X + u, (FACE_TOP - p[1]) * FACE_SCALE], w: ON_HEAD });
  m.both(() => m.loft([[ear([6.8, 163.4, 0.6], -5), ear([7.4, 164.2, -1], 6)], [ear([6.9, 166.4, 1], -8), ear([8.7, 167, -1.9], 10, 0.35)], [ear([7, 168.8, 0.4], -7), ear([8.3, 169.6, -1.5], 7, 0.9)]]), axis);
}

/** Hair over the skull. `line` is the hairline on one side: forehead, temple, over the ear, nape. A lower `tuck` draws it in earlier toward its edge. */
export function cap(m: PsxMesh, line: readonly Vec3[], center: Vec3, size: Vec3, tuck = 6): void {
  const rows = 4;
  const crown: Vec3 = [0, 1, -0.18];
  m.both(() =>
    m.loft(
      Array.from({ length: rows + 1 }, (_, r) =>
        line.map((rim, i): Vertex => {
          const k = r / rows;
          const d = [0, 1, 2].map((n) => (rim[n]! - center[n]!) / size[n]!) as Vec3;
          const mixed = [0, 1, 2].map((n) => lerp(crown[n]!, d[n]!, k ** 0.9)) as Vec3;
          const long = Math.hypot(...mixed);
          const round = [0, 1, 2].map((n) => center[n]! + (mixed[n]! / long) * size[n]!) as Vec3;
          const p = [0, 1, 2].map((n) => lerp(round[n]!, rim[n]!, r === rows ? 1 : k ** tuck)) as Vec3;
          return { p, t: spot(HAIR.cap, i / (line.length - 1), k), w: ON_HEAD };
        }),
      ),
    ),
  );
}

/** A flat lock that follows a path. `lock` picks one of the four drawn ones. */
export function lock(m: PsxMesh, lockIndex: number, path: Vec3[], widths: number[], across: Vec3, w: (i: number) => Weights): void {
  const [x, y, width, height] = HAIR.locks;
  const region: Region = [x + (lockIndex * width) / 4, y, width / 4, height];
  m.loft(
    path.map((p, i) =>
      [-0.5, 0.5].map((s): Vertex => ({ p: add(p, across, s * widths[i]!), t: spot(region, s + 0.5, i / (path.length - 1)), w: w(i) })),
    ),
  );
}

