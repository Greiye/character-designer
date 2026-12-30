/** The body in as few triangles as the silhouette needs. Garments end in an open edge over what is under them. */
import type { PsxMesh, Vec3, Vertex, Weights } from '../psx/mesh';
import { ARM_SPAN, BODY, EAR_X, FACE_SCALE, FACE_TOP, LEG_SPAN, TORSO_SPAN } from '../psx/regions';
import { ON_HEAD, add, blend, legPoint, ringAt, spot, trunk, type ArmTable, type LegTable, type TorsoTable } from '../psx/shapes';
import type { Doll, FaceTable } from './figures';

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
export const HALF = 3;
export function torso(m: PsxMesh, table: TorsoTable): void {
  const [top, bottom] = TORSO_SPAN;
  for (const part of parts(table)) {
    m.both(() => m.loft(part.map((row) => Array.from({ length: HALF + 1 }, (_, i): Vertex => ({ p: ringAt(row, i / HALF, false), t: spot(BODY.torso, i / HALF, (top - row[0]) / (top - bottom)), w: trunk(row[0]) })))));
  }
}

export function neck(m: PsxMesh, table: TorsoTable): void {
  m.both(() =>
    m.loft(table.map(([y, w, f, b], r) => [0, 1, 2].map((i): Vertex => ({ p: [i === 1 ? w : 0, y, i === 0 ? f : i === 1 ? 0 : -b], t: spot(BODY.neck, i / 2, 1 - r), w: trunk(y) })))),
  );
}

const SIDES = 4;
/** A square ring: its corners point up, forward, down and back. */
const around = (i: number) => [Math.cos((i / SIDES) * Math.PI * 2), Math.sin((i / SIDES) * Math.PI * 2)] as const;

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

/** Distance along the hand, half thickness, half width, curl toward the palm. */
const HAND = [[0, 1.9, 2.2, 0], [7, 1.3, 3.5, 0.4], [16.5, 0.35, 1.1, 2.6]] as const;
export function hands(m: PsxMesh, { limb, hand }: Doll): void {
  const { at: wrist, up } = limb.at(limb.upper + limb.lower - 1.4);
  const dir: Vec3 = [up[1], -up[0], 0];
  const w: Weights = [['leftHand', 1]];
  m.both(() => {
    m.loft(HAND.map(([d, h, z, curl], r) => Array.from({ length: SIDES + 1 }, (_, i): Vertex => {
      const [c, s] = around(i);
      const p = add(add(wrist, dir, d * hand), up, (c * h - curl) * hand);
      p[2] += s * z * hand;
      return { p, t: spot(BODY.hand, i / SIDES, r / 2), w };
    })));
    // The thumb is one flat blade.
    const at = (d: number, z: number, drop: number): Vec3 => {
      const p = add(add(wrist, dir, d * hand), up, -drop * hand);
      return [p[0], p[1], p[2] + z * hand];
    };
    m.cap([at(1.6, 1.8, 0.2), at(9.8, 5.6, 1.6), at(6.4, 2.6, 0.6)].map((p, i): Vertex => ({ p, t: spot(BODY.hand, 0.18 + 0.06 * i, 0.45), w })));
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
      return ([[-wide, 0, 1], [-wide * 0.5, h, 0], [wide * 0.5, h, 0], [wide, 0, 1]] as const).map(([dx, y, v]): Vertex => ({ p: [x + dx, y, z], t: spot(BODY.foot, r / (foot.length - 1), v), w }));
    });
    m.loft(rows);
    m.loft(rows.map((row, r) => [row[3]!, row[0]!].map((v, i): Vertex => ({ ...v, t: spot(BODY.sole, i, r / 2) }))));
    m.cap([...rows[0]!].reverse().map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, 0.02, [1, 0.1, 0.1, 1][i]!) })));
    m.cap(rows[2]!.map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, 0.98, [1, 0.3, 0.3, 1][i]!) })));
  });
}

/** From the middle of the face to its side, as a share of a quarter turn. */
const TURN = [0, 0.44, 1];
/** The jaw rises toward the ear. */
const JAW = [3, 1.6, 2, 0.8, 0, 0];

/** `ears`: how far their tips go out, up and back; `bare` ears show, others are under the hair. */
export function head(m: PsxMesh, face: FaceTable, ears: Vec3 | null, bare: boolean): void {
  const axis = BODY.face[0] + BODY.face[2] / 2;
  m.both(
    () =>
      m.loft(
        face.map(([y, w, front, side], r) => {
          let u = 0;
          let last: Vec3 | null = null;
          const row = TURN.map((turn, c): Vertex => {
            const a = (turn * Math.PI) / 2;
            const p: Vec3 = [Math.sin(a) * w, y + JAW[r]! * turn ** 2.2, side + (front - side) * Math.cos(a) ** 0.7];
            // Only the tip of the nose stands out.
            if (r === 3 && !c) p[2] += 0.9;
            if (last) u += c < 2 ? p[0] - last[0] : 0.85 * Math.hypot(p[0] - last[0], p[2] - last[2]);
            last = p;
            return { p, t: [axis + u * FACE_SCALE, r ? Math.min(231.5, 0.5 + Math.max(0, FACE_TOP - p[1]) * FACE_SCALE) : 231.5], w: ON_HEAD };
          });
          return row;
        }),
      ),
    axis,
  );
  // Behind the cheek and around the nape, under the hair: without it the face shows from inside.
  const back = [2, 3, 4].map((r): Vec3[] => {
    const [y, w, , side] = face[r]!;
    const [narrow, deep] = r < 4 ? [0.8, 7] : [0.62, 5.4]; // the top stays inside the hair
    return [[w, y + JAW[r]!, side], [w * narrow, y + JAW[r]! + 1, side - deep], [0, y + JAW[r]! + 1, side - 8.4]];
  });
  const behind = [[[3.2, 158, 1.4], [3.2, 158, -3], [0, 158, -4]] as Vec3[], ...back].map((row, r) => row.map((p, i): Vertex => ({ p, t: [axis + 80 + 26 * Math.min(i, 1), r ? (FACE_TOP - p[1]) * FACE_SCALE : 231], w: ON_HEAD })));
  m.both(() => {
    m.loft(behind.map((row) => row.slice(0, 2)));
    m.loft(behind.slice(0, 3).map((row) => row.slice(1)));
  }, axis);
  if (!bare && !ears) return;
  const ear = (p: Vec3, u: number): Vertex => ({ p, t: [axis + EAR_X + u, (FACE_TOP - Math.min(170.4, p[1])) * FACE_SCALE], w: ON_HEAD });
  const tip: Vec3 = ears ? add([9, 169.4, -1.6], ears) : [9.7, 170, -2.4];
  m.both(() => m.loft([[ear([7.2, 163.4, 0.8], -5), ear([7.4, 164.4, -1.6], 5)], [ear([7.8, 169.4, 1], -8), ear(tip, 9)]]), axis);
}

/** A patch lying on one side of a leg. */
export const legSide = (table: LegTable, y: number, facet: number, k: number): Vec3 => {
  const [a, b] = [legPoint(table, y, facet * 2), legPoint(table, y, facet * 2 + 2)];
  return [0, 1, 2].map((n) => a[n]! + (b[n]! - a[n]!) * k) as Vec3;
};
