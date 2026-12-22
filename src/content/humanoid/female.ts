/**
 * The female body type: the Humanoid mesh reshaped, not a second model. It
 * keeps the UVs, texture painting, bone names and clips of the other types.
 *
 * - `refineFemale` splits the long triangles of the chest, hips and thighs so
 *   there are enough vertices to curve. Edges split by a rule that only looks
 *   at their two endpoints, so neighboring triangles always agree and the
 *   non-indexed mesh never cracks.
 * - `reshapeFemaleCm` narrows the shoulders and waist, slims the arms and
 *   legs, and rounds the chest and glutes.
 * - `FEMALE_SOFT_BONES` are four extra spring bones under `chest` and `hips`
 *   for secondary motion. Clips don't animate them; SpringBones does.
 *
 * All positions are in mesh centimeters, before reshaping unless noted.
 */
import type { SoftBone } from './rig';

type Vec3 = [number, number, number];

const smooth = (v: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** Smooth interpolation through [y, value] keys, y ascending. */
function profile(keys: [number, number][]): (y: number) => number {
  return (y) => {
    if (y <= keys[0]![0]) return keys[0]![1];
    for (let i = 1; i < keys.length; i++) {
      const [y0, v0] = keys[i - 1]!;
      const [y1, v1] = keys[i]!;
      if (y <= y1) return v0 + (v1 - v0) * smooth(y, y0, y1);
    }
    return keys[keys.length - 1]![1];
  };
}

const SHOULDER_CM = 18;
const SHOULDER_WIDTH = 0.8;
/** Torso and leg width by height: ankles, knees, hips, waist, ribs, shoulders. */
const WIDTH = profile([[8, 0.9], [50, 0.9], [92, 1.02], [113, 0.78], [128, 0.84], [137, SHOULDER_WIDTH]]);
const DEPTH = profile([[8, 0.92], [50, 0.9], [92, 0.98], [113, 0.84], [128, 0.88], [150, 0.88]]);
const ARM_THICKNESS = 0.84;
/** Arm center line (x, y): shoulder, elbow, wrist, fingertips. */
const ARM_LINE: [number, number][] = [[17.5, 141], [41.8, 128.4], [64.1, 114.2], [78.4, 102.9]];
const ARM_Z = -1.4;

function armLineY(ax: number): number {
  for (let i = 1; i < ARM_LINE.length; i++) {
    const [x0, y0] = ARM_LINE[i - 1]!;
    const [x1, y1] = ARM_LINE[i]!;
    if (ax <= x1 || i === ARM_LINE.length - 1) return y0 + ((y1 - y0) * (ax - x0)) / (x1 - x0);
  }
  return ARM_LINE[0]![1];
}

interface Mound {
  /** Center of the left one; the right one mirrors it. */
  x: number;
  y: number;
  /** Radii: sideways, above and below the center. */
  rx: number;
  up: number;
  down: number;
  /** How far it stands out, and which way (+1 front, -1 back). */
  height: number;
  facing: 1 | -1;
}
const CHEST: Mound = { x: 7, y: 126, rx: 10, up: 15, down: 13, height: 4.8, facing: 1 };
const GLUTE: Mound = { x: 8, y: 92, rx: 10.5, up: 12, down: 13, height: 3.2, facing: -1 };

/** 1 at a mound's center, 0 at its edge; only on the side of the body it faces. */
function moundAt(m: Mound, side: 1 | -1, x: number, y: number, z: number): number {
  const dx = (x - side * m.x) / m.rx;
  const dy = (y - m.y) / (y > m.y ? m.up : m.down);
  const k = Math.max(0, 1 - dx * dx - dy * dy);
  return k * k * (3 - 2 * k) * smooth(z * m.facing, 0, 9);
}

/** The chest front as one smooth curve through the mesh's own points, so its creases don't show as a quilted pattern. */
const FRONT = profile([[117, 14.3], [131, 15], [142, 12.5]]);
const frontZ = (x: number, y: number) => FRONT(y) - 0.027 * x * x;

/** Where a point of the original mesh goes on the female body. */
export function reshapeFemaleCm(x: number, y: number, z: number): Vec3 {
  const ax = Math.abs(x);
  if (y > 150 && ax < 12) return [x, y, z]; // the head and neck stay as modeled
  if (y > 97 && ax > SHOULDER_CM) {
    // Arms move in with the shoulders and slim around their center line.
    const k = 1 - (1 - ARM_THICKNESS) * smooth(ax, SHOULDER_CM, 28);
    const cy = armLineY(ax);
    return [x - Math.sign(x) * SHOULDER_CM * (1 - SHOULDER_WIDTH), cy + (y - cy) * k, ARM_Z + (z - ARM_Z) * k];
  }
  const chest = Math.max(moundAt(CHEST, 1, x, y, z), moundAt(CHEST, -1, x, y, z));
  // Only points already near that curve join it; the sides of the ribs stay where they are.
  const toFront = frontZ(x, y) - z;
  let out = (z + toFront * Math.min(1, chest * 2) * (1 - smooth(Math.abs(toFront), 1.5, 3.5))) * DEPTH(y);
  for (const m of [CHEST, GLUTE]) {
    // The two sides overlap a little at the middle; take the larger so they don't add up there.
    out += m.facing * m.height * Math.max(moundAt(m, 1, x, y, z), moundAt(m, -1, x, y, z));
  }
  return [x * WIDTH(y), y, out];
}

/** Splits where the body needs to curve: around these points, down to edges of about `edge`. */
const REFINE: { center: Vec3; radius: number; edge: number }[] = [
  { center: [CHEST.x, CHEST.y, 12], radius: 11, edge: 10.5 },
  { center: [-CHEST.x, CHEST.y, 12], radius: 11, edge: 10.5 },
  { center: [GLUTE.x, GLUTE.y, -8], radius: 12, edge: 11 },
  { center: [-GLUTE.x, GLUTE.y, -8], radius: 12, edge: 11 },
];

const distance = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

function splits(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  // Symmetric in a and b, bit for bit, so both triangles on an edge decide the same.
  const length = distance(a, b);
  return REFINE.some(({ center, radius, edge }) => {
    if (length <= edge) return false;
    const d = Math.hypot((a[0]! + b[0]!) / 2 - center[0], (a[1]! + b[1]!) / 2 - center[1], (a[2]! + b[2]!) / 2 - center[2]);
    return d < radius + length * 0.25;
  });
}

/** Vertex: x, y, z, u, v. */
type Vertex = number[];
type Triangle = [Vertex, Vertex, Vertex];
const middle = (a: Vertex, b: Vertex): Vertex => a.map((v, i) => (v + b[i]!) / 2);

/** The mesh (3 positions and 2 UVs per corner) with the curved areas subdivided. Shape and UVs don't change. */
export function refineFemale(positions: Float32Array, uvs: Float32Array): { positions: Float32Array; uvs: Float32Array } {
  const corner = (i: number): Vertex => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, uvs[i * 2]!, uvs[i * 2 + 1]!];
  let triangles: Triangle[] = [];
  for (let i = 0; i < positions.length / 3; i += 3) triangles.push([corner(i), corner(i + 1), corner(i + 2)]);
  for (let pass = 0; pass < 4; pass++) {
    const next: typeof triangles = [];
    for (const tri of triangles) {
      const cut = [0, 1, 2].map((i) => splits(tri[i]!, tri[(i + 1) % 3]!));
      const count = cut.filter(Boolean).length;
      if (!count) {
        next.push(tri);
        continue;
      }
      // Turn the triangle so the cases below are the only ones: cut edges first, starting at a-b.
      const start = count === 1 ? cut.indexOf(true) : count === 2 ? (cut.indexOf(false) + 1) % 3 : 0;
      const [a, b, c] = [tri[start]!, tri[(start + 1) % 3]!, tri[(start + 2) % 3]!];
      const ab = middle(a, b);
      if (count === 1) {
        next.push([a, ab, c], [ab, b, c]);
        continue;
      }
      const bc = middle(b, c);
      if (count === 2) {
        // Cut the rest along its shorter diagonal, so left and right come out alike.
        next.push([ab, b, bc]);
        if (distance(a, bc) <= distance(ab, c)) next.push([a, ab, bc], [a, bc, c]);
        else next.push([a, ab, c], [ab, bc, c]);
        continue;
      }
      const ca = middle(c, a);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    triangles = next;
  }
  const flat = triangles.flat();
  return {
    positions: Float32Array.from(flat.flatMap((v) => v.slice(0, 3))),
    uvs: Float32Array.from(flat.flatMap((v) => v.slice(3))),
  };
}

const soft = (name: string, parent: SoftBone['parent'], m: Mound, side: 1 | -1, rest: Pick<SoftBone, 'joint' | 'tail' | 'spring'>, most: number): SoftBone => ({
  name,
  parent,
  joint: [side * rest.joint[0], rest.joint[1], rest.joint[2]],
  tail: [side * rest.tail[0], rest.tail[1], rest.tail[2]],
  spring: rest.spring,
  weight: (x, y, z) => most * moundAt(m, side, x, y, z),
});

/** Quick, well damped and capped at a few degrees: weight that follows the body, not a bounce of its own. */
const CHEST_REST = {
  joint: [6, 129, 2] as Vec3,
  tail: [6.4, 126, 16] as Vec3,
  spring: { stiffness: 11, drag: 0.3, gravity: 0, maxAngle: 0.13 },
};
const GLUTE_REST = {
  joint: [8, 94, 0] as Vec3,
  tail: [8, 92, -12] as Vec3,
  spring: { stiffness: 14, drag: 0.35, gravity: 0, maxAngle: 0.08 },
};

/** Joints and tails are on the reshaped body, centimeters. */
export const FEMALE_SOFT_BONES: SoftBone[] = [
  soft('leftBust', 'chest', CHEST, 1, CHEST_REST, 0.9),
  soft('rightBust', 'chest', CHEST, -1, CHEST_REST, 0.9),
  soft('leftGlute', 'hips', GLUTE, 1, GLUTE_REST, 0.7),
  soft('rightGlute', 'hips', GLUTE, -1, GLUTE_REST, 0.7),
];
