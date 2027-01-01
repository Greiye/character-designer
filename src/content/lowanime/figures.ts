/** The two bodies of the ultra low poly standard, a little over eight heads tall. Centimeters on the Humanoid rig, like the PSX look's. */
import type { Figure, PsxFigure } from '../psx/figures';
import type { Vec3 } from '../psx/mesh';
import { Limb } from '../psx/shapes';

/** Half of the skull: rows from the crown to under the jaw, columns from the middle of the face to the middle of the back. */
export type Skull = readonly (readonly Vec3[])[];
export interface Doll extends Omit<Figure, 'head' | 'hairline' | 'skull' | 'foot'> {
  /** Along the foot: z, half width, height. */
  foot: readonly (readonly [z: number, w: number, h: number])[];
  skull: Skull;
}

const CROWN: Vec3 = [0, 178.5, -2];
/** Front middle, front, cheek corner, side, behind the ear, back corner, back middle. */
const SKULL: Skull = [
  Array.from({ length: 7 }, () => CROWN),
  [[0, 176.6, 6], [2.9, 176.4, 5.3], [5, 176, 3.2], [6.1, 175.4, -0.8], [5.8, 175.4, -5.6], [3.4, 175.8, -8.7], [0, 176, -9.5]],
  [[0, 171.9, 9.5], [3, 171.8, 8.7], [5.8, 171.5, 6.9], [7.2, 170.8, 1.8], [7.2, 170.2, -4.4], [4.5, 170.2, -9.6], [0, 170.2, -11.1]],
  [[0, 168.2, 9.7], [3.1, 168.1, 8.8], [6, 167.9, 6.9], [7.2, 167.4, 1.6], [7, 167, -4.2], [4.4, 166.8, -9.1], [0, 166.8, -10.6]],
  [[0, 164.9, 10.1], [3, 164.8, 9.1], [5.6, 164.8, 7], [6.9, 164.4, 1.5], [6.5, 164, -3.6], [4.1, 163.4, -7.8], [0, 163.2, -9.2]],
  [[0, 161.6, 10], [2.3, 161.5, 9.1], [4.6, 161.7, 6.6], [6.2, 162, 1.3], [5.7, 161.6, -2.8], [3.7, 160.4, -6.2], [0, 160.2, -7.2]],
  [[0, 158.1, 9.3], [1.5, 158.2, 8.7], [3.1, 159.1, 5.9], [4.9, 160.2, 1.1], [4.5, 159.9, -2.4], [3, 158.6, -5.2], [0, 158.4, -6]],
  [[0, 159, 4.4], [1.2, 159, 4.2], [2.4, 159.3, 3], [3.6, 159.8, 0.4], [3.4, 159.6, -2], [2.2, 158.2, -4], [0, 158, -4.6]],
];
/** A wider jaw and chin under a heavier brow: how much wider each column is, by row. */
const JAW: Record<number, readonly number[]> = { 4: [1, 1, 1.03, 1.02, 1.02, 1.02, 1], 5: [1, 1.1, 1.12, 1.06, 1.06, 1.05, 1], 6: [1, 1.4, 1.28, 1.1, 1.1, 1.05, 1], 7: [1, 1.3, 1.25, 1.1, 1.1, 1, 1] };
const MAN_SKULL: Skull = SKULL.map((row, r) => row.map(([x, y, z], c): Vec3 => [x * (JAW[r]?.[c] ?? 1), y - (r === 6 && c < 3 ? 0.45 : 0), z + (r === 2 && c < 3 ? 0.35 : 0)]));

const heroine: Doll = {
  bust: true,
  torso: [
    [84, 4.6, 4.6, 5.6],
    [90.5, 17, 8.4, 10.4],
    [98, 17.6, 9, 11],
    [108, 13.6, 8.8, 8.4],
    [117.5, 10.6, 8.4, 5.9],
    [124, 11.6, 9.8, 7.4],
    [129.5, 13.2, 11.6, 9],
    [137.5, 13.2, 9.4, 9.6],
    [144.4, 11.8, 6, 8.4],
    [149.6, 5, 3.2, 6],
  ],
  neck: [[146, 4.6, 3.6, 5.6], [159, 3.9, 2.4, 5]],
  limb: new Limb([14, 141, -1], [38.2, 128.4, -1.6], [60.5, 114.2, -1.2]),
  arm: [[-7, 0.8, 2.6], [1, 4.3, 4.6], [6, 4.2, 4.4], [14, 3.5, 3.8], [24, 3.2, 3.5], [30.5, 3.2, 3.5], [41, 2.5, 2.8], [52.7, 1.7, 2.1]],
  hand: 1,
  leg: [[93, 8, 8, 9.2, -0.4], [78, 9.3, 7.9, 8.5, -0.5], [66, 10.2, 6.5, 7.3, 0.4], [55.5, 11, 5.1, 5.9, 0.9], [46, 11.8, 4.6, 5.1, 0.2], [36, 12.5, 4.9, 5.6, -1.4], [18, 14, 3.4, 4.1, -1.5], [7, 14.7, 2.5, 3.4, -0.9]],
  foot: [[-7, 2.6, 8], [-1.2, 3.6, 10], [4.6, 4, 7.6], [11.2, 4.3, 4.8], [16.4, 2.9, 2.9]],
  footX: 14.7,
  skull: SKULL,
};

const man: Doll = {
  bust: false,
  torso: [
    [84, 4.8, 4.8, 5.6],
    [90.5, 15.6, 8.6, 10],
    [98, 15.6, 9, 10.4],
    [108, 13.9, 9.2, 8.8],
    [117.5, 13.4, 9.6, 7.2],
    [125, 14.6, 10.6, 8.2],
    [131.5, 15.9, 11.4, 9.4],
    [138, 15.9, 10.4, 10],
    [144.4, 13.9, 6.6, 8.6],
    [149.6, 6.2, 3.8, 6.4],
  ],
  neck: [[146, 5.8, 4.2, 6.2], [159, 4.9, 2.7, 5.4]],
  limb: new Limb([17.5, 141, -1.1], [41.8, 128.4, -1.6], [64.1, 114.2, -1.2]),
  arm: [[-9, 0.8, 2.6], [1, 5.2, 5.6], [6, 5.1, 5.4], [14, 4.3, 4.7], [24, 3.8, 4.2], [30.5, 3.9, 4.3], [41, 3.1, 3.5], [52.8, 2.1, 2.6]],
  hand: 1.13,
  leg: [[93, 8, 8.2, 9.2, -0.4], [78, 9.5, 8.2, 8.8, -0.5], [66, 11, 6.9, 7.6, 0.4], [55.5, 12.1, 5.5, 6.2, 0.9], [46, 13.1, 5, 5.5, 0.2], [36, 14, 5.3, 6, -1.4], [18, 15.5, 3.8, 4.5, -1.5], [7, 16.3, 2.9, 3.8, -0.9]],
  foot: [[-7.6, 3, 8.6], [-1.2, 4.1, 10.8], [5, 4.6, 8.2], [12.4, 4.9, 5.2], [18.4, 3.3, 3.1]],
  footX: 16.3,
  skull: MAN_SKULL,
};

export const DOLLS: Record<PsxFigure, Doll> = { heroine, man };

/** A point over the skull: `s` is the column (0 in front, 6 behind, negative on the right), `off` centimeters outward. */
export function overSkull(s: number, y: number, off = 0): Vec3 {
  const k = Math.min(6, Math.abs(s));
  const i = Math.min(Math.floor(k), 5);
  const at = (c: number, n: 0 | 2): number => {
    let r = 1;
    while (r < 6 && SKULL[r]![c]![1] > y) r++;
    const [a, b] = [SKULL[r - 1]![c]!, SKULL[r]![c]!];
    const f = Math.min(1, Math.max(0, (a[1] - y) / (a[1] - b[1])));
    return a[n] + (b[n] - a[n]) * f;
  };
  const [x, z] = ([0, 2] as const).map((n) => at(i, n) * (1 - k + i) + at(i + 1, n) * (k - i)) as [number, number];
  const out = [x, (y - 168) * 0.55, z + 1.6];
  const long = Math.hypot(...out) || 1;
  return [(x + (out[0]! / long) * off) * (s < 0 ? -1 : 1), y + (out[1]! / long) * off, z + (out[2]! / long) * off];
}

/** The PSX head is taller over the eyes: where its heights are on this one. */
export const onDoll = (y: number): number => 168.2 + (y - 169) * 0.78;
