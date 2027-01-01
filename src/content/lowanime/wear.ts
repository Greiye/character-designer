/** Loose pieces of the low-poly anime look: skirts, collars, scarf, apron, bows, horns. The PSX look's garments, in fewer triangles. */
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from '../psx/mesh';
import { APRON, BODY, apronRegion, skirtRegion } from '../psx/regions';
import { ON_HEAD, add, blend, ease, legPoint, lerp, spot, torsoAt, trunk, type LegTable, type TorsoTable } from '../psx/shapes';
import { SKIRTS, read, WRAPPED, skirtGrow, type Outfit } from '../psx/wear';
import type { Doll } from './figures';
import { onDoll } from './figures';
import { legSide } from './shapes';

/** Columns in half of a skirt, collar or scarf. */
const HALF = 5;

/** What hangs over a skirt stands off as far as the skirt does. */
export const draped = (outfit: Outfit): Outfit => {
  const { top, skirt: kind } = outfit;
  if (!top || !kind || kind === 'tails' || kind === 'tasset' || kind === 'coat' || top.hem > 104) return outfit;
  const over = (y: number) => skirtGrow(kind, y) + 1.1;
  const body = [[top.hem, over(Math.max(91, top.hem))] as const, [98, over(98)] as const, [106, 2] as const, ...top.body.filter(([y]) => y > 108)];
  const own = (y: number) => read(top.body, y);
  return { ...outfit, top: { ...top, body: body.map(([y, grow]) => [y, Math.max(grow, own(y))] as const) } };
};

function skirt(m: PsxMesh, { torso }: Doll, kind: keyof typeof SKIRTS, apron: boolean): void {
  const region = skirtRegion(apron);
  const long = kind !== 'tails';
  // The rows that shape it: waist, hip and hem.
  const hem = SKIRTS[kind].length - 1;
  m.both((side) => {
    const wrapped = kind === 'wrap' && side < 0;
    const columns = wrapped ? 4 : HALF;
    m.loft(
      [0, 1, hem].map((r) => {
        const [y, grow, from, thigh, shin] = SKIRTS[kind][r]!;
        return Array.from({ length: columns + 1 }, (_, i): Vertex => {
          const turn = lerp(wrapped ? WRAPPED[r]! : from, 1, i / columns);
          const p = torsoAt(torso, Math.max(y, 91), Math.abs(turn), grow + 0.4);
          if (turn < 0) p[0] *= -1;
          p[1] = y - (long || r < hem ? 0 : 7 * turn);
          const other = 0.5 * (long ? Math.max(ease(turn, 0.35, 1), 1 - ease(turn, 0, 0.4)) : ease(turn, 0.75, 1));
          const [upper, lower] = [thigh, shin].map((k) => k * (long ? 1 - 0.5 * ease(turn, 0.45, 1) : 1)) as [number, number];
          return {
            p,
            t: spot(region, i / columns, r / hem),
            w: [['hips', 1 - upper - lower], ['leftUpperLeg', upper * (1 - other)], ['rightUpperLeg', upper * other], ['leftLowerLeg', lower * (1 - other)], ['rightLowerLeg', lower * other]].filter(([, k]) => (k as number) > 0.01) as unknown as Weights,
          };
        });
      }),
    );
  });
}

/** A ring around the neck. Rows: height, half width, front, back, drop in front; `open` leaves a gap there. */
function ring(m: PsxMesh, rows: readonly (readonly [y: number, w: number, front: number, back: number, drop: number, open: number])[], chest: number): void {
  m.both(() =>
    m.loft(
      rows.map(([y, w, front, back, drop, open], r) =>
        Array.from({ length: HALF + 1 }, (_, i): Vertex => {
          const a = (open + (1 - open) * (i / HALF)) * Math.PI;
          const c = Math.cos(a);
          return { p: [Math.sin(a) * w, y - drop * Math.max(0, c), 0.2 + c * (c > 0 ? front : back)], t: spot(BODY.scarf, i / HALF, 1 - r / (rows.length - 1)), w: [['chest', chest], ['neck', 1 - chest]] };
        }),
      ),
    ),
  );
}

function scarf(m: PsxMesh, joints: Joint[]): void {
  ring(m, [[144.4, 10, 9.6, 9.4, 3.4, 0], [152.6, 7, 7.8, 7.6, 1.4, 0]], 0.7);
  for (const [name, path, width] of [
    ['scarfL', [[5, 147, -8.6], [8.6, 127, -14], [10.4, 108, -15.6]], 6.4],
    ['scarfR', [[2.8, 146.6, -8.8], [2, 132, -13.4], [1.4, 118, -14.8]], 5.6],
  ] as [string, Vec3[], number][]) {
    const bones = chain(joints, name, 'chest', path, { stiffness: 8, drag: 0.2, gravity: 0.3, hitRadius: 0.02, maxAngle: 0.45 });
    const w: Weights[] = [[['chest', 1]], [[bones[0]!, 0.5], [bones[1]!, 0.5]], [[bones[1]!, 1]]];
    m.loft(path.map((p, i) => [-0.5, 0.5].map((s): Vertex => ({ p: add(p, [1, 0, 0.12], s * width * (0.75 + 0.2 * i)), t: spot(BODY.tail, s + 0.5, i / 2), w: w[i]! }))));
  }
}

/** One sheet from the chest to the shins. */
function apron(m: PsxMesh, { torso }: Doll, dressed: { torso: TorsoTable; leg: LegTable }, outfit: Outfit): void {
  const region = apronRegion(!!outfit.skirt);
  const row = (y: number, wide: number, legs: number): Vertex[] =>
    [-1, 0, 1].map((side) => {
      const around = Math.abs(side) * wide;
      let p: Vec3;
      if (legs) {
        p = torsoAt(torso, Math.max(y, 91), around, Math.max(3.4, skirtGrow(outfit.skirt, y) + 1.4));
        p = [p[0], y, Math.max(p[2], legPoint(dressed.leg, y, 0)[2] + 1.2)];
      } else p = torsoAt(dressed.torso, y, around, 1);
      p[0] *= side < 0 ? -1 : 1;
      const w: Weights = legs ? [['hips', 1 - legs], ['leftUpperLeg', (legs * (1 + side)) / 2], ['rightUpperLeg', (legs * (1 - side)) / 2]] : trunk(y);
      return { p, t: spot(region, (APRON.top - y) / (APRON.top - APRON.hem), 0.5 + p[0] / (2 * APRON.half)), w };
    });
  m.loft([row(136, 0.2, 0), row(128, 0.25, 0), row(106, 0.36, 0), row(90, 0.36, 0.4), row(54, 0.36, 1)]);
}

/** A knot of two loops and two ends at `y`, in front of the chest or behind the head. */
function knot(m: PsxMesh, [x, y, z]: Vec3, size: number, dir: 1 | -1, w: Weights): void {
  const at = (dx: number, dy: number, dz: number, u: number, v: number): Vertex => ({ p: [x + dx * size, y + dy * size, z + dz * size * dir], t: spot(BODY.ribbon, u, v), w });
  m.both(() => {
    m.cap([at(0, 0, 0.6, 0.1, 0.35), at(6.8, 3, -0.6, 1, 0), at(6.4, -2.8, -0.4, 1, 0.7)]);
    m.cap([at(0.2, 0, 0.3, 0.2, 0.3), at(1.6, -7, 0.3, 0.2, 1), at(4.8, -6, 0, 0.8, 1)]);
  });
}

function pouch(m: PsxMesh, { torso }: Doll): void {
  const [x, y, z] = torsoAt(torso, 101, 0.36, 1.8);
  const w: Weights = [['hips', 0.7], ['rightUpperLeg', 0.3]];
  // Two sides that meet in an edge.
  const rows = [5, -6].map((up, r) => ([[-0.6, -4.4], [3, 0.4], [0.6, 4.6]] as const).map(([out, along], i): Vertex => ({ p: [-(x + out * 0.8 - along * 0.6), y + up, z + out * 0.6 + along * 0.8], t: spot(BODY.pouch, i / 2, 0.12 + 0.86 * r), w })));
  m.loft(rows);
}

const [PX, PY, PW, PH] = BODY.pouch;
function patches(m: PsxMesh, dressed: { torso: TorsoTable; leg: LegTable }, outfit: Outfit): void {
  if (outfit.bottom?.id === 'bottom.patched' && !outfit.skirt) {
    let first = true;
    m.both(() => {
      const facet = first ? 0 : 1;
      first = false;
      const at = (y: number, k: number): Vertex => {
        const p = legSide(dressed.leg, y, facet, k);
        return { p: [p[0] + 0.4, p[1], p[2] + (facet ? -0.4 : 0.5)], t: spot([PX, PY, PW / 2, PH], (k - 0.1) / 0.6, (58 - y) / 10), w: blend(-y, ['leftUpperLeg', 'leftLowerLeg'], [-50.8], [5]) };
      };
      m.loft([[at(58, 0.12), at(57.4, 0.7)], [at(48, 0.1), at(47.4, 0.68)]]);
    });
  }
  if (outfit.top?.id === 'top.vest') {
    const at = (y: number, u: number): Vertex => ({ p: torsoAt(dressed.torso, y, u / 3, 0.5), t: spot([PX + PW / 2, PY, PW / 2, PH], (u - 2.1) / 0.5, (115.4 - y) / 8.4), w: trunk(y) });
    m.loft([[at(115.4, 2.14), at(114.6, 2.6)], [at(107, 2.1), at(106.4, 2.56)]]);
  }
}

/** Over the ear, down behind it and out again at the tip: place and thickness. */
const HORN: readonly (readonly [...Vec3, number])[] = [[5.6, 176, 6, 2], [9.6, 181.6, 1.6, 2.6], [11, 176.6, -7, 1.9], [14, 187, -12, 0]];
function horns(m: PsxMesh): void {
  m.both(() => m.loft(HORN.map(([x, y, z, r], i) => Array.from({ length: 4 }, (_, s): Vertex => {
    const a = ((s % 3) / 3) * Math.PI * 2;
    // Square to the bend, which lies in the plane beside the head.
    const [cy, cz] = i === 1 ? [0.9, 0.3] : [0.35, 0.9];
    return { p: [x + Math.cos(a) * r, onDoll(y) + Math.sin(a) * r * cy, z + Math.sin(a) * r * cz], t: spot(BODY.horn, s / 3, i / (HORN.length - 1)), w: ON_HEAD };
  }))));
}

export function extras(m: PsxMesh, joints: Joint[], doll: Doll, dressed: { torso: TorsoTable; leg: LegTable }, outfit: Outfit): void {
  const [, w, front, back] = doll.neck[0]!;
  if (outfit.skirt) skirt(m, doll, outfit.skirt, outfit.apron);
  if (outfit.collar === 'scarf') scarf(m, joints);
  if (outfit.collar === 'hood') ring(m, [[142.4, 11.4, 9, 12.4, 5, 0.05], [152.6, 8.6, 6.8, 11.6, 4, 0.08]], 0.85);
  if (outfit.collar === 'stand') {
    const [low, popped] = [outfit.top?.id === 'top.vest' || outfit.bow, !!outfit.top?.coat];
    ring(m, popped ? [[145.6, w + 3.8, front + 3.8, back + 3.8, 2.4, 0.14], [154.6, w + 4.4, front + 4.4, back + 4.4, 2.4, 0.2]] : [[145.6, w + 3.6, front + 3.6, back + 3.4, 2.4, low ? 0.09 : 0.05], [low ? 150 : 152, w + 1.8, front + 2, back + 2, 2.4, low ? 0.2 : 0.12]], 0.6);
  }
  if (outfit.collar === 'roll') ring(m, [[146, w + 2.2, front + 2.2, back + 2.2, 1.4, 0], [152.6, w + 1.2, front + 1.4, back + 1.2, 1.4, 0]], 0.4);
  if (outfit.bow) knot(m, [0, 142.6, torsoAt(dressed.torso, 141, 0, 2)[2]], 1, 1, [['chest', 1]]);
  if (outfit.hair === 'hair.swept') knot(m, [0, 173.6, -12.2], 0.9, -1, ON_HEAD);
  if (outfit.skirt === 'tails') pouch(m, doll);
  patches(m, dressed, outfit);
  if (outfit.apron) apron(m, doll, dressed, outfit);
  if (outfit.horns) horns(m);
}
