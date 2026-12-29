/**
 * Where skin details are on a body, and where they are on the texture that
 * carries them (the "sheet"). Every area is unrolled around the line through
 * its joints in the bind pose: `x` in turns around it, `y` along it. The same
 * maths runs in the shader of `layer.ts`.
 */
import type { SkinArea } from '../../core';

export type V3 = readonly [number, number, number];
type BodyArea = Exclude<SkinArea, 'face'>;

/** In the order the shader counts them. */
export const BODY_AREAS: readonly BodyArea[] = ['torso', 'neck', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

/** The part of `y` that has room on the sheet: a little past both ends, so designs can run over them. */
export const Y_FROM = -0.15;
export const Y_TO = 1.1;

/** Torsos are wider than deep. Stretched to a circle first, or designs on the front would come out too wide. */
export const TORSO_DEPTH = 1.19;

/** Cells of the sheet: x, y, width and height, 0 to 1. Room for the seam and for smaller mipmaps is left around each. */
export const GUTTER = 8 / 2048;
const cell = (x: number, y: number, w: number, h: number) => [x + GUTTER, y + GUTTER, w - 2 * GUTTER, h - 2 * GUTTER] as const;
export const CELLS: Record<BodyArea, readonly [number, number, number, number]> = {
  torso: cell(0, 0, 0.75, 0.42),
  neck: cell(0.75, 0, 0.25, 0.16),
  leftArm: cell(0, 0.42, 0.25, 0.58),
  rightArm: cell(0.25, 0.42, 0.25, 0.58),
  leftLeg: cell(0.5, 0.42, 0.25, 0.58),
  rightLeg: cell(0.75, 0.42, 0.25, 0.58),
};

/** Joints along each area, with the `y` they are at. Limbs have the elbow and knee at fixed places, so details stay on them in every look. */
const LINES: Record<BodyArea, { joints: [string, string, string]; mid?: number; end: number; front: V3 }> = {
  torso: { joints: ['neck', 'chest', 'hips'], end: 0.8, front: [0, 0, 1] },
  neck: { joints: ['head', 'neck', 'neck'], end: 1, front: [0, 0, 1] },
  leftArm: { joints: ['leftUpperArm', 'leftLowerArm', 'leftHand'], mid: 0.4, end: 0.75, front: [0, 1, 0] },
  rightArm: { joints: ['rightUpperArm', 'rightLowerArm', 'rightHand'], mid: 0.4, end: 0.75, front: [0, 1, 0] },
  leftLeg: { joints: ['leftUpperLeg', 'leftLowerLeg', 'leftFoot'], mid: 0.47, end: 0.92, front: [0, 0, 1] },
  rightLeg: { joints: ['rightUpperLeg', 'rightLowerLeg', 'rightFoot'], mid: 0.47, end: 0.92, front: [0, 0, 1] },
};
/** Usual radius in meters, for skin that can't be measured because clothes cover it. */
const USUAL: Record<BodyArea, number> = { torso: 0.135, neck: 0.05, leftArm: 0.04, rightArm: 0.04, leftLeg: 0.062, rightLeg: 0.062 };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const unit = (a: V3): V3 => plus([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** One area of one body, in meters. */
export interface Frame {
  area: BodyArea;
  points: readonly [V3, V3, V3];
  /** Down the area, its middle (x = 0), and the viewer's right when looking at that middle. */
  down: V3;
  front: V3;
  right: V3;
  /** Meters from the first point to the second and third, and the `y` there. */
  reach: readonly [mid: number, end: number, midY: number, endY: number];
  depth: number;
}

export type Joints = Readonly<Record<string, V3 | undefined>>;

export function framesOf(joints: Joints): Frame[] {
  return BODY_AREAS.map((area) => {
    const { joints: names, mid, end, front } = LINES[area];
    const [a, b, c] = names.map((n) => joints[n] ?? ([0, 0, 0] as const)) as [V3, V3, V3];
    const down = unit(sub(c, a));
    const far = dot(sub(c, a), down);
    const half = names[1] === names[2] ? far / 2 : dot(sub(b, a), down);
    const f = unit(plus(front, down, -dot(front, down)));
    return {
      area,
      points: [a, names[1] === names[2] ? plus(a, sub(c, a), 0.5) : b, c],
      down,
      front: f,
      right: cross(f, down),
      reach: [half, far, mid ?? (end * half) / far, end],
      depth: area === 'torso' ? TORSO_DEPTH : 1,
    };
  });
}

/** Where a point of the bind pose is on an area, and how far from its middle line. */
export function locate({ points: [a, b, c], down, front, right, reach: [mid, end, midY, endY], depth }: Frame, p: V3): { x: number; y: number; radius: number } {
  const s = dot(sub(p, a), down);
  const k = (s - mid) / (end - mid);
  const y = s < mid ? (s / mid) * midY : midY + k * (endY - midY);
  const middle = s < mid ? plus(a, sub(b, a), s / mid) : plus(b, sub(c, b), k);
  const q = sub(p, middle);
  const [u, v] = [dot(q, right), dot(q, front) * depth];
  return { x: Math.atan2(u, v) / (2 * Math.PI), y, radius: Math.hypot(u, v) };
}

/** Meters along an area per unit of `y`. */
export const lengthAt = ({ reach: [mid, end, midY, endY] }: Frame, y: number): number => (y < midY ? mid / midY : (end - mid) / (endY - midY));

const [ROWS, TURNS] = [24, 12];

/** Distance from an area's middle line to the skin, measured on the mesh, so a design keeps its size and shape wherever it is. */
export class Girth {
  private readonly sums = BODY_AREAS.map(() => ({ total: new Float64Array(ROWS * TURNS), n: new Uint32Array(ROWS * TURNS) }));

  add(area: number, { x, y, radius }: { x: number; y: number; radius: number }): void {
    const row = Math.floor(((y - Y_FROM) / (Y_TO - Y_FROM)) * ROWS);
    if (row < 0 || row >= ROWS) return;
    const { total, n } = this.sums[area]!;
    const at = row * TURNS + (Math.floor((x + 0.5) * TURNS) % TURNS);
    total[at] = total[at]! + radius;
    n[at] = n[at]! + 1;
  }

  /** Meters, near a place, or all around without an `x`. Follows the nearest measured skin where clothes cover it. */
  at(area: number, y: number, x?: number): number {
    const { total, n } = this.sums[area]!;
    const usual = USUAL[BODY_AREAS[area]!];
    let [sum, weight] = [usual * 1e-40, 1e-40];
    for (let i = 0; i < n.length; i++) {
      if (!n[i]) continue;
      const dy = Y_FROM + ((Math.floor(i / TURNS) + 0.5) / ROWS) * (Y_TO - Y_FROM) - y;
      const d = ((i % TURNS) + 0.5) / TURNS - 0.5 - (x ?? 0);
      const dx = x === undefined ? 0 : d - Math.round(d);
      const w = Math.exp(-((dy / 0.045) ** 2) - (dx / 0.09) ** 2);
      sum += (total[i]! / n[i]!) * w;
      weight += w;
    }
    return Math.max(usual * 0.3, sum / weight);
  }
}

/** Which area each bone carries: an index into `BODY_AREAS` for the left side, or `head`. */
export function boneArea(bone: string): 'arm' | 'leg' | 'neck' | 'torso' | 'head' {
  if (/Arm|Hand/.test(bone)) return 'arm';
  if (/Leg|Foot/.test(bone)) return 'leg';
  if (bone === 'neck' || bone === 'head') return bone;
  return 'torso';
}

/** Where the face-paint square (256 units) is on a head seen from the front. */
export interface FaceFrame {
  /** Meters per unit, sideways and up. */
  unit: readonly [number, number];
  /** A height in meters, and the unit it is at. */
  at: readonly [height: number, unit: number];
}
export const onFace = ({ unit: [ux, uy], at: [height, v] }: FaceFrame, p: V3): { x: number; y: number } => ({ x: p[0] / ux / 256, y: (v + (height - p[1]) / uy) / 256 });
