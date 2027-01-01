/** The body of the ultra low poly standard, a third of its triangles in the hands. Garments end in an open edge over what is under them. */
import type { PsxMesh, Vec3, Vertex, Weights } from '../psx/mesh';
import { ARM_SPAN, BODY, EAR_X, FACE_SCALE, FACE_TOP, LEG_SPAN, TORSO_SPAN } from '../psx/regions';
import { ON_HEAD, add, blend, legPoint, ringAt, spot, trunk, type ArmTable, type LegTable, type TorsoTable } from '../psx/shapes';
import type { Doll, Skull } from './figures';

/** Rows that are doubled where a garment ends, as one surface on each side of the edge. */
function parts<Row extends readonly number[]>(rows: readonly Row[]): Row[][] {
  const out: Row[][] = [[]];
  rows.forEach((row, i) => {
    if (i && rows[i - 1]![0] === row[0]) out.push([]);
    out[out.length - 1]!.push(row);
  });
  return out.filter((part) => part.length > 1);
}

/** Half of the way around the trunk, front to back. */
const HALF = 6;
export function torso(m: PsxMesh, table: TorsoTable, bust: boolean): void {
  const [top, bottom] = TORSO_SPAN;
  for (const part of parts(table)) {
    m.both(() => m.loft(part.map((row) => Array.from({ length: HALF + 1 }, (_, i): Vertex => ({ p: ringAt(row, i / HALF, bust), t: spot(BODY.torso, i / HALF, (top - row[0]) / (top - bottom)), w: trunk(row[0]) })))));
  }
}

export function neck(m: PsxMesh, table: TorsoTable): void {
  m.both(() =>
    m.loft(table.map(([y, w, f, b], r) => Array.from({ length: 5 }, (_, i): Vertex => {
      const a = (i / 4) * Math.PI;
      const c = Math.cos(a);
      return { p: [Math.sin(a) * w, y, -1 + c * (c > 0 ? f + 1 : b - 1)], t: spot(BODY.neck, i / 4, 1 - r), w: trunk(y) };
    }))),
  );
}

const SIDES = 8;
/** A ring's corners: up, forward, down and back. */
const around = (i: number, sides = SIDES) => [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)] as const;

export function arms(m: PsxMesh, { limb }: Doll, table: ArmTable): void {
  const [from, to] = ARM_SPAN;
  for (const part of parts(table)) {
    m.both(() =>
      m.loft(
        part.map(([d, h, z]) => {
          const { at, up } = limb.at(d);
          const w = blend(d, ['chest', 'leftUpperArm', 'leftLowerArm', 'leftHand'], [0, limb.upper, limb.upper + limb.lower], [5, 4, 2.5]);
          return Array.from({ length: SIDES + 1 }, (_, i): Vertex => {
            const [c, s] = around(i);
            const p = add(at, up, c * h);
            p[2] += s * z;
            return { p, t: spot(BODY.arm, i / SIDES, (d - from) / (to - from)), w };
          });
        }),
      ),
    );
  }
}

/** Along the hand: distance, half width, half thickness, sideways shift. */
const PALM = [[-1.6, 2.3, 1.9, 0], [0.2, 2.4, 1.8, 0], [3.6, 3.7, 1.5, 0.1], [7.6, 4, 1.15, 0], [8, 0, 0, 0]] as const;
/** Fingers: sideways place, where they start, length, spread, thickness. */
const FINGERS = [[2.95, 6.6, 8.1, 0.14, 0.92], [0.98, 7, 8.9, 0.04, 0.92], [-1, 6.7, 8.3, -0.05, 0.92], [-2.9, 6, 6.8, -0.14, 0.8]] as const;
const JOINTS = [0, 0.44, 0.74, 0.97, 1] as const;
const THICK = [1, 0.94, 0.84, 0.62, 0.02] as const;
/** The palm takes the upper half of the hand's strip, every finger the lower one. */
export const KNUCKLES = 0.5;

const unit = (v: Vec3): Vec3 => add([0, 0, 0], v, 1 / (Math.hypot(...v) || 1));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function hands(m: PsxMesh, { limb, hand }: Doll): void {
  const { at: wrist, up: over } = limb.at(limb.upper + limb.lower);
  const dir: Vec3 = [over[1], -over[0], 0];
  // The thumb's side is turned a little down.
  const fore = unit(add([0, 0, 1], over, -0.25));
  const up = unit(cross(fore, dir).map((v) => v * (cross(fore, dir)[1] > 0 ? 1 : -1)) as Vec3);
  const at = (d: number, f: number, u: number): Vec3 => add(add(add(wrist, dir, d * hand), fore, f * hand), up, u * hand);
  const w: Weights = [['leftHand', 1]];
  const square = (v: number) => Math.sign(v) * Math.abs(v) ** 0.75;
  const finger = (base: Vec3, toward: Vec3, bend: number, long: number, thick: number) => {
    const ahead = unit(toward);
    const across = unit(cross(ahead, up));
    let [p, angle] = [base, 0];
    m.loft(JOINTS.map((q, r) => {
      if (r && r < 4) angle += bend;
      const d = add(add([0, 0, 0], ahead, Math.cos(angle)), up, -Math.sin(angle));
      if (r) p = add(p, d, long * hand * (q - JOINTS[r - 1]!));
      const top = cross(d, across).map((v) => -v) as Vec3;
      const flip = top[0] * up[0] + top[1] * up[1] + top[2] * up[2] > 0 ? 1 : -1;
      return Array.from({ length: 6 }, (_, i): Vertex => {
        const [c, s] = around(i + 0.24, 5);
        const k = thick * hand * THICK[r]!;
        return { p: add(add(p, top, c * k * flip), across, s * k), t: spot(BODY.hand, i / 5, KNUCKLES + 0.02 + (0.98 - KNUCKLES) * q), w };
      });
    }));
  };
  m.both(() => {
    m.loft(PALM.map(([d, wide, thick, shift], r) => Array.from({ length: SIDES + 1 }, (_, i): Vertex => {
      const [c, s] = around(i);
      return { p: at(d, shift + square(s) * wide, square(c) * thick), t: spot(BODY.hand, i / SIDES, (KNUCKLES - 0.02) * (r / 4)), w };
    })));
    for (const [f, d, long, spread, thick] of FINGERS) finger(at(d, f, -0.1), add(dir, fore, spread), 0.14, long, thick);
    finger(at(1.6, 2.3, -0.5), add(add(add([0, 0, 0], dir, 0.72), fore, 0.75), up, -0.28), 0.06, 6.6, 1.12);
  });
}

export function legs(m: PsxMesh, table: LegTable, { foot, footX }: Doll): void {
  const [top, bottom] = LEG_SPAN;
  for (const part of parts(table)) {
    m.both(() =>
      m.loft(
        part.map(([y, x, w, d, z]) =>
          Array.from({ length: SIDES + 1 }, (_, i): Vertex => {
            const [c, s] = around(i);
            return { p: [x + s * w, y, z + c * d], t: spot(BODY.leg, i / SIDES, (top - y) / (top - bottom)), w: blend(-y, ['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot'], [-91, -50.8, -9], [4, 5, 3]) };
          }),
        ),
      ),
    );
  }
  m.both(() => {
    const w: Weights = [['leftFoot', 1]];
    const rows = foot.map(([z, wide, h], r) => {
      const x = footX + 0.03 * z;
      return ([[-0.92, 0, 1], [-1, 0.42, 0.66], [-0.55, 1, 0.1], [0.55, 1, 0.1], [1, 0.42, 0.66], [0.92, 0, 1]] as const).map(([dx, y, v]): Vertex => ({ p: [x + dx * wide, y * h, z], t: spot(BODY.foot, r / (foot.length - 1), v), w }));
    });
    m.loft(rows);
    m.loft(rows.map((row, r) => [row[5]!, row[0]!].map((v, i): Vertex => ({ ...v, t: spot(BODY.sole, i, r / (rows.length - 1)) }))));
    const ends = [1, 0.66, 0.2, 0.2, 0.66, 1];
    m.cap([...rows[0]!].reverse().map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, 0.02, ends[i]!) })));
    m.cap(rows[rows.length - 1]!.map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, 0.98, ends[i]!) })));
  });
}

/** Where the cheek turns to the side: the front is painted as seen from the front, the rest unrolled. */
const CHEEK = 2;
/** Widest pixel of the face, from its middle. What is behind the ears shares the last ones. */
const EDGE = 126;

/** `ears`: how far their tips go out, up and back; `bare` ears show, others are under the hair. */
export function head(m: PsxMesh, skull: Skull, ears: Vec3 | null, bare: boolean): void {
  const axis = BODY.face[0] + BODY.face[2] / 2;
  const down = (y: number) => Math.min(231.5, 0.5 + Math.max(0, FACE_TOP - y) * FACE_SCALE);
  m.both(
    () =>
      m.loft(
        skull.map((row, r) => {
          let u = 0;
          return row.map((p, c): Vertex => {
            const q = row[c - 1];
            // The crown is one point, so it takes its columns from the row below.
            const [a, b] = r ? [q, p] : [skull[1]![c - 1], skull[1]![c]!];
            if (a) u += c <= CHEEK ? b[0] - a[0] : 0.85 * Math.hypot(b[0] - a[0], b[2] - a[2]);
            return { p, t: [axis + Math.min(EDGE, u * FACE_SCALE), r < skull.length - 1 ? down(p[1]) : 231.5], w: ON_HEAD };
          });
        }),
      ),
    axis,
  );
  // The nose: one fold over the middle, two triangles underneath.
  const onFace = (x: number, y: number): number => {
    let r = 1;
    while (r < 6 && skull[r]![0]![1] > y) r++;
    const k = (skull[r - 1]![0]![1] - y) / (skull[r - 1]![0]![1] - skull[r]![0]![1]);
    const [front, side] = [0, 1].map((c) => skull[r - 1]![c]![2] + (skull[r]![c]![2] - skull[r - 1]![c]![2]) * k) as [number, number];
    return front + ((side - front) * x) / 3;
  };
  const tip: Vec3 = [0, 164.95, onFace(0, 165) + 1.45];
  const wing: Vec3 = [1.15, 164.5, onFace(1.15, 164.5) - 0.1];
  const at = (p: Vec3, y = p[1]): Vertex => ({ p, t: [axis + p[0] * FACE_SCALE, down(y)], w: ON_HEAD });
  m.both(() => {
    m.cap([at([0, 168.6, onFace(0, 168.6) - 0.05]), at(tip), at(wing)]);
    m.cap([at(tip, 164.5), at([0, 163.9, onFace(0, 163.9) - 0.05]), at(wing)]);
  }, axis);
  if (!bare && !ears) return;
  // Painted above the crown, where the head has nothing.
  const ear = (p: Vec3, u: number, v: number): Vertex => ({ p, t: [axis + EAR_X - 9 + u * 18, 1 + v * 18], w: ON_HEAD });
  const point: Vec3 = ears ? add([8.1, 169, -2.2], ears, 0.8) : [7.9, 169.9, -2.4];
  m.both(() => m.loft([[ear([6.7, 164.6, -0.2], 0, 1), ear([7.5, 165.8, -2], 0.5, 1), ear([6.8, 165.2, -2.6], 1, 1)], [ear([6.95, 168.8, -0.2], 0, 0), ear(point, 0.5, 0), ear([7.1, 168.2, -3], 1, 0)]]), axis);
}

/** A patch lying on one side of a leg. */
export const legSide = (table: LegTable, y: number, facet: number, k: number): Vec3 => {
  const [a, b] = [legPoint(table, y, facet * 2), legPoint(table, y, facet * 2 + 2)];
  return [0, 1, 2].map((n) => a[n]! + (b[n]! - a[n]!) * k) as Vec3;
};
