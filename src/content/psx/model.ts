/**
 * The PSX character: one low-poly heroine on the Humanoid rig (female joints),
 * about 1,350 triangles. The shapes only carry the silhouette; everything
 * else (folds, lacing, trim, face) is painted, see `paint.ts`.
 */
import { ARM_SPAN, BODY, BODY_SIZE, EAR_X, FACE_SCALE, FACE_TOP, HAIR, HAIR_SIZE, LEG_SPAN, TORSO_SPAN, type Region } from './regions';
import { PsxMesh, chain, type Joint, type Vec3, type Vertex, type Weights } from './mesh';

export interface PsxModel {
  body: PsxMesh;
  hair: PsxMesh;
  joints: Joint[];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const ease = (v: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
/** A point of a region, 0..1 across and down, half a pixel clear of its neighbors. */
const spot = ([x, y, w, h]: Region, u: number, v: number): [number, number] => [x + 0.5 + u * (w - 1), y + 0.5 + v * (h - 1)];

/** Weights along bones, blending `half` centimeters around each joint. */
function blend(v: number, bones: string[], at: number[], half: number[]): Weights {
  for (let i = 0; i < at.length; i++) {
    if (v >= at[i]! + half[i]!) continue;
    const k = ease(v, at[i]! - half[i]!, at[i]! + half[i]!);
    return [[bones[i]!, 1 - k], [bones[i + 1]!, k]];
  }
  return [[bones[bones.length - 1]!, 1]];
}
const trunk = (y: number): Weights => blend(y, ['hips', 'spine', 'chest', 'neck', 'head'], [101, 119, 149, 156], [5, 6, 2.5, 2]);
const ON_HEAD: Weights = [['head', 1]];

// ---------------------------------------------------------------- torso

/** Height, half width, depth in front, depth behind. */
const TORSO: [number, number, number, number][] = [
  [82, 5, 5.5, 6],
  [88, 15, 8, 10.6],
  [95, 16.2, 9.4, 11],
  [105, 12.9, 8.8, 8],
  [113, 11.2, 8, 6.8],
  [121, 12.4, 9.4, 7.8],
  [127.5, 13.8, 12.2, 8.8],
  [134, 14, 11, 9.4],
  [140.5, 14.2, 8, 8.8],
  [145.5, 10.6, 5.8, 7.4],
  [149, 5.4, 4.4, 5.8],
];
const TORSO_HALF = 6;

/** The half ring from the front to the back at a height, `grow` centimeters out. */
function torsoAt(y: number, around: number, grow = 0): Vec3 {
  let i = 1;
  while (i < TORSO.length - 1 && TORSO[i]![0] < y) i++;
  const [a, b] = [TORSO[i - 1]!, TORSO[i]!];
  const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  const [w, f, back] = [1, 2, 3].map((n) => lerp(a[n]!, b[n]!, k) + grow) as Vec3;
  const angle = around * Math.PI;
  const c = Math.cos(angle);
  let z = Math.sign(c) * Math.abs(c) ** 0.8 * (c > 0 ? f : back);
  // The chest is fullest to the sides of the middle.
  if (around < 0.4) z += 1.3 * Math.exp(-(((around - 0.17) / 0.09) ** 2) - ((y - 127) / 5) ** 2) - 0.9 * Math.exp(-((around / 0.07) ** 2) - ((y - 128) / 6) ** 2);
  return [Math.sin(angle) ** 0.82 * w, y, z];
}

function torso(m: PsxMesh): void {
  const [top, bottom] = TORSO_SPAN;
  m.both(() =>
    m.loft(
      TORSO.map(([y]) =>
        Array.from({ length: TORSO_HALF + 1 }, (_, i): Vertex => {
          const u = i / TORSO_HALF;
          return { p: torsoAt(y, u), t: spot(BODY.torso, u, (top - y) / (top - bottom)), w: trunk(y) };
        }),
      ),
    ),
  );
  const NECK: [number, number, number, number][] = [[145.5, 5, 4.6, 5.4], [151, 4.2, 4, 4.6], [163, 4.3, 4.2, 4.8]];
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

/** Open at the front, longest at the back; follows the legs. */
function skirt(m: PsxMesh): void {
  const ROWS: [y: number, grow: number, from: number, legs: number][] = [[108.5, 0.7, 0.06, 0], [95, 2.2, 0.12, 0.25], [79, 5.2, 0.19, 0.6], [63, 7.4, 0.27, 0.8]];
  const columns = 4;
  m.both(() =>
    m.loft(
      ROWS.map(([y, grow, from, legs], r) =>
        Array.from({ length: columns + 1 }, (_, i): Vertex => {
          const around = lerp(from, 1, i / columns);
          const p = torsoAt(Math.max(y, 91), around, grow);
          // The hem dips toward the back.
          p[1] = y - (r === 3 ? 7 * around : r === 2 ? 3 * around : 0);
          const other = 0.5 * ease(around, 0.75, 1);
          return {
            p,
            t: spot(BODY.skirt, i / columns, r / 3),
            w: [['hips', 1 - legs], ['leftUpperLeg', legs * (1 - other)], ['rightUpperLeg', legs * other]],
          };
        }),
      ),
    ),
  );
}

// ---------------------------------------------------------------- limbs

const SHOULDER: Vec3 = [14, 141, -1];
const ELBOW: Vec3 = [38.2, 128.4, -1.6];
const WRIST: Vec3 = [60.5, 114.2, -1.2];
const UPPER = Math.hypot(ELBOW[0] - SHOULDER[0], ELBOW[1] - SHOULDER[1]);
const LOWER = Math.hypot(WRIST[0] - ELBOW[0], WRIST[1] - ELBOW[1]);

const ARM_SIDES = 6;
/** Distance from the shoulder joint, half height, half depth. The puffed sleeve ends at 15, the glove starts at 24. */
const ARM: [number, number, number][] = [
  [-5, 3, 4.6], [3, 6.1, 6.4], [11, 6.5, 6.6], [15, 4.4, 4.6], [23.5, 3.7, 3.9], [UPPER, 3.5, 3.9], [31, 3.6, 3.9], [38, 3.5, 3.8], [UPPER + LOWER - 1, 2.2, 2.7],
];

function armFrame(d: number): { at: Vec3; up: Vec3 } {
  const lower = d > UPPER;
  const [a, b, along, length] = lower ? [ELBOW, WRIST, d - UPPER, LOWER] : [SHOULDER, ELBOW, d, UPPER];
  const dir: Vec3 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
  return { at: add(a, dir, along), up: [-dir[1], dir[0], 0] };
}

function arms(m: PsxMesh): void {
  const [from, to] = ARM_SPAN;
  m.both(() =>
    m.loft(
      ARM.map(([d, h, z]) => {
        const { at, up } = armFrame(d);
        const w = blend(d, ['chest', 'leftUpperArm', 'leftLowerArm', 'leftHand'], [0, UPPER, UPPER + LOWER], [5, 4, 2.5]);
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

function hands(m: PsxMesh): void {
  const { at: wrist, up } = armFrame(UPPER + LOWER - 1.5);
  const dir: Vec3 = [up[1], -up[0], 0];
  const w: Weights = [['leftHand', 1]];
  /** Along the hand: distance, half thickness, half width, sideways shift, curl toward the palm. */
  const PALM: [number, number, number, number, number][] = [[0, 2.1, 2.5, 0, 0], [6.5, 1.5, 4.1, 0.2, 0.2], [11.5, 1.1, 3.5, 0, 1.1], [17, 0.6, 1.7, -0.2, 3]];
  m.both(() => {
    const rows = PALM.map(([d, h, z, shift, curl], r) =>
      Array.from({ length: 7 }, (_, i): Vertex => {
        const a = (i / 6) * Math.PI * 2;
        const p = add(add(wrist, dir, d), up, Math.cos(a) * h - curl);
        p[2] += shift + Math.sin(a) * z;
        return { p, t: spot(BODY.hand, i / 6, r / 3), w };
      }),
    );
    m.loft(rows);
    m.cap(rows[3]!.slice(0, 6));
    const THUMB: [number, number, number, number][] = [[1.5, 1.6, 1.3, -0.3], [6, 4.7, 1.05, -1], [10, 6, 0.5, -1.9]];
    m.loft(
      THUMB.map(([d, z, size, drop], r) =>
        Array.from({ length: 4 }, (_, i): Vertex => {
          const a = (i / 3) * Math.PI * 2;
          const p = add(add(wrist, dir, d + Math.sin(a) * size * 0.8), up, drop + Math.cos(a) * size);
          p[2] += z - Math.sin(a) * size * 0.5;
          return { p, t: spot(BODY.hand, 0.1 + 0.27 * (i / 3), 0.35 + 0.3 * r), w };
        }),
      ),
    );
  });
}

const LEG_SIDES = 8;
/** Height, center x, half width, half depth, center z. The boot's cuff folds over at 46. */
const LEG: [number, number, number, number, number][] = [
  [93, 8, 8, 9.4, 0], [78, 9.4, 7.8, 8.4, 0.6], [62, 10.6, 6.1, 6.6, 0.9], [56, 11, 5.6, 6.3, 1.2], [51, 11.4, 5.2, 5.7, 1.1], [46, 11.7, 6.7, 7.1, 0.6],
  [38, 12.4, 5.9, 6.6, -0.7], [22, 13.8, 4.3, 4.7, -0.8], [7, 14.7, 3.9, 4.8, 0],
];

function legs(m: PsxMesh): void {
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
  /** Along the foot: z, half width, height, sole. */
  const FOOT: [number, number, number, number][] = [[-6, 3, 7.5, 1.2], [1.5, 3.7, 10, 0], [9, 4.6, 6.2, 0], [17.5, 2.5, 2.8, 0.8]];
  m.both(() => {
    const rows = FOOT.map(([z, w, h, low], r) => {
      const x = 14.7 + 0.03 * z;
      const outline: [number, number][] = [[-w, low], [-w * 1.03, low + 2], [-w * 0.45, h], [w * 0.45, h], [w * 1.03, low + 2], [w, low]];
      return outline.map(([dx, y], i): Vertex => ({ p: [x + dx, y, z], t: spot(BODY.foot, r / 3, [1, 0.72, 0.12, 0.12, 0.72, 1][i]!), w: [['leftFoot', 1]] }));
    });
    m.loft(rows);
    m.loft(rows.map((row, r) => [row[5]!, row[0]!].map((v, i): Vertex => ({ ...v, t: spot(BODY.sole, i, r / 3) }))));
    for (const row of [rows[0]!, rows[3]!]) m.cap(row.map((v, i): Vertex => ({ ...v, t: spot(BODY.foot, row === rows[0] ? 0.02 : 0.98, 1 - i / 7) })));
  });
}

// ---------------------------------------------------------------- head

/** Height, half width, how far the middle and the side stand forward. */
const HEAD: [y: number, w: number, front: number, side: number][] = [
  [158.4, 2.8, 3, 0],
  [156.6, 3.4, 7, 0],
  [157.5, 3.8, 9.3, 0],
  [160.4, 5.4, 9.8, 0],
  [163.4, 6.3, 10.3, 0],
  [165.6, 6.7, 12, 0],
  [169.3, 7.1, 9.9, 0],
  [172.4, 7.2, 10.7, 0],
  [177.4, 5.9, 8.6, 0],
];
/** Columns from the middle to the side. The second one is the side of the nose. */
const TURN = [0, 0.13, 0.4, 0.66, 1];
/** The jaw rises toward the ear, per row. */
const JAW = [4, 4.4, 4, 2.4, 0.8];

function headPoint(row: number, column: number): Vec3 {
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

function head(m: PsxMesh): void {
  const [x0] = BODY.face;
  const axis = x0 + BODY.face[2] / 2;
  m.both(
    () =>
      m.loft(
        HEAD.map((_, r) => {
          let u = 0;
          const row = TURN.map((_, c): Vertex => {
            const p = headPoint(r, c);
            if (c) {
              const q = headPoint(r, c - 1);
              // Straight from the front over the features, unrolled along the cheek.
              u += c < 4 ? p[0] - q[0] : 0.85 * Math.hypot(p[0] - q[0], p[2] - q[2]);
            }
            return { p, t: [axis + u * FACE_SCALE, r ? Math.min(231.5, 0.5 + (FACE_TOP - p[1]) * FACE_SCALE) : 231.5], w: ON_HEAD };
          });
          // Past the ear, under the hair.
          const [x, y, z] = row[4]!.p;
          return [...row, { p: [x * 0.92, y + (JAW[r] ?? 0) * 0.7, z - 5], t: [Math.min(255.5, row[4]!.t[0] + 4.2 * FACE_SCALE), row[4]!.t[1] - (JAW[r] ?? 0) * 0.7 * FACE_SCALE], w: ON_HEAD }];
        }),
      ),
    axis,
  );
  // Ears, over the painted ones.
  const ear = (p: Vec3, u: number): Vertex => ({ p, t: [axis + EAR_X + u, (FACE_TOP - p[1]) * FACE_SCALE], w: ON_HEAD });
  m.both(() => m.loft([[ear([6.8, 163.4, 0.6], -5), ear([7.4, 164.2, -1], 6)], [ear([6.9, 166.4, 1], -8), ear([8.7, 167, -1.9], 10)], [ear([7, 168.8, 0.4], -7), ear([8.3, 169.6, -1.5], 7)]]), axis);
}

// ---------------------------------------------------------------- hair

/** The hairline on one side: forehead, temple, over the ear, nape. */
const HAIRLINE: Vec3[] = [[0, 177.2, 10.3], [4.2, 176, 9.2], [7.4, 172.2, 4.4], [7.9, 169, -1.2], [7.4, 163, -4.6], [4.6, 158.6, -7.4], [0, 157.8, -8.2]];
const SKULL: Vec3 = [0, 170.5, 0.6];
const SKULL_SIZE: Vec3 = [8.7, 13.2, 11];

function cap(m: PsxMesh): void {
  const rows = 4;
  const crown: Vec3 = [0, 1, -0.18];
  m.both(() =>
    m.loft(
      Array.from({ length: rows + 1 }, (_, r) =>
        HAIRLINE.map((rim, i): Vertex => {
          const k = r / rows;
          const d = [0, 1, 2].map((n) => (rim[n]! - SKULL[n]!) / SKULL_SIZE[n]!) as Vec3;
          const mixed = [0, 1, 2].map((n) => lerp(crown[n]!, d[n]!, k ** 0.9)) as Vec3;
          const long = Math.hypot(...mixed);
          const round = [0, 1, 2].map((n) => SKULL[n]! + (mixed[n]! / long) * SKULL_SIZE[n]!) as Vec3;
          const p = [0, 1, 2].map((n) => lerp(round[n]!, rim[n]!, r === rows ? 1 : k ** 6)) as Vec3;
          return { p, t: spot(HAIR.cap, i / (HAIRLINE.length - 1), k), w: ON_HEAD };
        }),
      ),
    ),
  );
}

/** A flat lock that follows a path. `lock` picks one of the four drawn ones. */
function lock(m: PsxMesh, lockIndex: number, path: Vec3[], widths: number[], across: Vec3, w: (i: number) => Weights): void {
  const [x, y, width, height] = HAIR.locks;
  const region: Region = [x + (lockIndex * width) / 4, y, width / 4, height];
  m.loft(
    path.map((p, i) =>
      [-0.5, 0.5].map((s): Vertex => ({ p: add(p, across, s * widths[i]!), t: spot(region, s + 0.5, i / (path.length - 1)), w: w(i) })),
    ),
  );
}

function hair(m: PsxMesh, joints: Joint[]): void {
  cap(m);
  const still = () => ON_HEAD;
  // The fringe is swept to her left, from a parting on the right.
  lock(m, 0, [[-1.6, 180, 8.2], [0.4, 175.8, 11], [2.6, 171.9, 11.4]], [5, 5.4, 3.4], [0.96, 0.22, -0.1], still);
  lock(m, 1, [[1.2, 180, 8], [4, 175.4, 10], [6.4, 170, 8.8]], [5, 5.4, 3.6], [0.84, 0.3, -0.45], still);
  lock(m, 2, [[-2.4, 179.8, 8], [-4.3, 175.4, 9.8], [-5.9, 171, 9]], [4.6, 5, 3], [0.88, -0.24, 0.42], still);
  lock(m, 3, [[-1.9, 180.1, 8.2], [-1.7, 176, 11], [-2.3, 172.8, 11.5]], [3.4, 3.4, 2.4], [1, 0, 0], still);
  // Long strands in front of the ears.
  for (const side of [1, -1] as const) {
    const path: Vec3[] = [[6.7 * side, 175.6, 5.6], [7.7 * side, 169, 5.6], [7.1 * side, 161, 6], [5.9 * side, 153, 7.2]];
    const [a, b] = chain(joints, side > 0 ? 'strandL' : 'strandR', 'head', path.slice(1), { stiffness: 22, drag: 0.3, gravity: 0.25, maxAngle: 0.5 });
    const w: Weights[] = [ON_HEAD, ON_HEAD, [[a!, 0.6], [b!, 0.4]], [[b!, 1]]];
    lock(m, side > 0 ? 1 : 2, path, [3.4, 3.9, 3.2, 2.2], [0.45 * side, 0, -0.94], (i) => w[i]!);
  }
  // Ponytail.
  const TAIL: [Vec3, number, number][] = [
    [[0, 173, -8.6], 2.2, 2.2], [[0, 174, -13], 3.7, 3.2], [[0, 165, -17.4], 4.9, 3.7], [[0, 152, -17.6], 4.4, 3.2], [[0, 139, -16], 3, 2.2], [[0, 127, -15.4], 0.4, 0.4],
  ];
  const bones = chain(joints, 'ponytail', 'head', TAIL.slice(1).map(([p]) => p), { stiffness: 13, drag: 0.22, gravity: 0.35, hitRadius: 0.035, maxAngle: 0.7 });
  const sides = 5;
  m.loft(
    TAIL.map(([p, wide, deep], r) => {
      const [a, b] = [TAIL[Math.max(0, r - 1)]![0], TAIL[Math.min(TAIL.length - 1, r + 1)]![0]];
      const long = Math.hypot(b[1] - a[1], b[2] - a[2]);
      const out: Vec3 = [0, (b[2] - a[2]) / long, -(b[1] - a[1]) / long];
      const w: Weights = r < 2 ? ON_HEAD : r === 5 ? [[bones[3]!, 1]] : [[bones[r - 2]!, 0.5], [bones[r - 1]!, 0.5]];
      return Array.from({ length: sides + 1 }, (_, i): Vertex => {
        const t = (i / sides) * Math.PI * 2;
        const q = add(p, out, Math.cos(t) * -deep);
        q[0] += Math.sin(t) * wide;
        return { p: q, t: spot(HAIR.tail, i / sides, r / (TAIL.length - 1)), w };
      });
    }),
  );
}

// ---------------------------------------------------------------- extras

function extras(m: PsxMesh, joints: Joint[]): void {
  // Scarf: a loose roll around the neck, and two tails down the back.
  const ROLL: [y: number, w: number, front: number, back: number][] = [[144, 9.8, 8.8, 9.2], [147.8, 9.8, 9.4, 9.6], [152, 6.4, 7.2, 7.2]];
  m.both(() =>
    m.loft(
      ROLL.map(([y, w, front, back], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (i / 4) * Math.PI;
          // Hangs lower in front.
          const drop = r < 2 ? 3 * Math.max(0, Math.cos(a)) : 1.4 * Math.max(0, Math.cos(a));
          return { p: [Math.sin(a) * w, y - drop, Math.cos(a) * (a < 1.6 ? front : back)], t: spot(BODY.scarf, i / 4, 1 - r / 2), w: [['chest', 0.75], ['neck', 0.25]] };
        }),
      ),
    ),
  );
  const TAILS: [string, Vec3[], number][] = [
    ['scarfL', [[5, 146.5, -9.4], [8, 134, -13], [9.6, 121, -14.4], [10.6, 108, -15.6]], 6.4],
    ['scarfR', [[3.2, 146, -9.6], [2.4, 136, -13], [1.8, 126.5, -14], [1.4, 118, -14.8]], 5.6],
  ];
  for (const [name, path, width] of TAILS) {
    // Limited, or a sudden turn throws them through the chest.
    const bones = chain(joints, name, 'chest', path, { stiffness: 8, drag: 0.2, gravity: 0.3, hitRadius: 0.02, maxAngle: 0.45 });
    m.loft(
      path.map((p, i) => {
        const w: Weights = i === 0 ? [['chest', 1]] : i === 3 ? [[bones[2]!, 1]] : [[bones[i - 1]!, 0.5], [bones[i]!, 0.5]];
        return [-0.5, 0.5].map((s): Vertex => ({ p: add(p, [1, 0, 0.12], s * width * (0.7 + 0.14 * i)), t: spot(BODY.tail, s + 0.5, i / 3), w }));
      }),
    );
  }
  // Hair ribbon: a band around the ponytail's root and two loops.
  const band = [0, 1].map((r) =>
    Array.from({ length: 6 }, (_, i): Vertex => {
      const a = (i / 5) * Math.PI * 2;
      return { p: [Math.sin(a) * 3, 173.4 + 0.5 * r + Math.cos(a) * 3, -9.4 - 2.2 * r], t: spot(BODY.ribbon, i / 5, 0.02 + 0.2 * r), w: ON_HEAD };
    }),
  );
  m.loft(band);
  m.both(() => m.loft([[[0.6, 175.4, -11], [0.6, 172.6, -11]], [[5.2, 175.4, -12.4], [4.6, 167.6, -13]]].map((pair, r) => (pair as Vec3[]).map((p, i): Vertex => ({ p, t: spot(BODY.ribbon, r, 0.3 + 0.7 * i), w: ON_HEAD })))));
  // Belt pouch on her right hip.
  const at = torsoAt(101, 0.36, 1.6);
  const [cx, cy, cz] = [-at[0], at[1], at[2]];
  const out: Vec3 = [-0.8, 0, 0.6];
  const side: Vec3 = [0.6, 0, 0.8];
  const corner = (s: number, y: number, o: number): Vec3 => add(add([cx, cy + y, cz], side, s), out, o);
  const w: Weights = [['hips', 0.7], ['rightUpperLeg', 0.3]];
  const ring = (y: number, half: number, deep: number, v: number): Vertex[] =>
    ([[-half, 0], [-half * 0.9, deep], [half * 0.9, deep], [half, 0]] as const).map(([s, o], i) => ({ p: corner(s, y, o), t: spot(BODY.pouch, [0, 0.2, 0.8, 1][i]!, v), w }));
  const rows = [ring(5, 4.2, 2.6, 0.12), ring(-6, 4.8, 4, 0.98)];
  m.loft(rows);
  m.loft([[rows[0]![0]!, rows[0]![3]!], [rows[0]![1]!, rows[0]![2]!]].map((row, r) => row.map((v, i): Vertex => ({ ...v, t: spot(BODY.pouch, i, 0.12 * r) }))));
}

let model: PsxModel | null = null;
/** The model's shapes. They never change, so all characters share them. */
export function psxModel(): PsxModel {
  if (model) return model;
  const [body, hairMesh] = [new PsxMesh(BODY_SIZE), new PsxMesh(HAIR_SIZE)];
  const joints: Joint[] = [];
  torso(body);
  skirt(body);
  arms(body);
  hands(body);
  legs(body);
  head(body);
  extras(body, joints);
  hair(hairMesh, joints);
  return (model = { body, hair: hairMesh, joints });
}
