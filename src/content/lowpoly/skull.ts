/** The low-poly head as numbers: a smooth skull and jaw, with nose, sockets, lips and chin raised out of it. Centimeters. */
import { lerp, type Vec3 } from './sculpt';

/** [height, half-width, front, back], from under the chin to the crown. */
type Rows = readonly (readonly [number, number, number, number])[];
const FEMALE: Rows = [
  [156, 1.1, 7.5, 5], [156.5, 2.1, 8.3, 3.6], [157.6, 3.35, 8.6, 1.4], [159, 4.75, 8.7, -1.6], [160.6, 5.85, 8.7, -4], [162.6, 6.5, 8.7, -6.2],
  [166.4, 7, 8.7, -8], [170, 7.15, 9, -8.7], [173.4, 6.9, 8.5, -8.3], [176.2, 5.6, 6.8, -6.6], [178, 3.4, 4.1, -4.2], [178.8, 0.3, 0.4, -0.4],
];
const MALE: Rows = [
  [155.5, 2.3, 7.8, 4.8], [156, 3.4, 8.8, 3.2], [157.2, 4.8, 9.1, 0.8], [159, 6, 9.1, -2.2], [160.6, 6.75, 9, -4.4], [162.6, 7.2, 8.9, -6.4],
  [166.4, 7.45, 8.9, -8.2], [170, 7.5, 9.3, -8.9], [173.4, 7.2, 8.7, -8.5], [176.2, 5.9, 6.9, -6.8], [178, 3.6, 4.2, -4.3], [178.8, 0.3, 0.4, -0.4],
];

/** A curve through the rows without overshoot (Catmull-Rom with limited slopes). */
function smoothRow(rows: Rows, y: number): [number, number, number] {
  const n = rows.length;
  const at = Math.min(rows[n - 1]![0], Math.max(rows[0]![0], y));
  let i = 1;
  while (i < n - 1 && at > rows[i]![0]) i++;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  const h = b[0] - a[0];
  const t = (at - a[0]) / h;
  const slope = (j: number, c: 1 | 2 | 3): number => {
    if (j === 0 || j === n - 1) {
      const [p, q] = j ? [rows[n - 2]!, rows[n - 1]!] : [rows[0]!, rows[1]!];
      return (q[c] - p[c]) / (q[0] - p[0]);
    }
    const before = (rows[j]![c] - rows[j - 1]![c]) / (rows[j]![0] - rows[j - 1]![0]);
    const after = (rows[j + 1]![c] - rows[j]![c]) / (rows[j + 1]![0] - rows[j]![0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return ([1, 2, 3] as const).map((c) => {
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * slope(i - 1, c) + (-2 * t3 + 3 * t2) * b[c] + (t3 - t2) * h * slope(i, c);
  }) as [number, number, number];
}

const bump = (d: number, width: number) => Math.exp(-((d / width) ** 2));
const keyed = (keys: readonly (readonly [number, number])[], at: number): number => {
  if (at <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1]!, keys[i]!];
    if (at > b[0]) continue;
    const t = (at - a[0]) / (b[0] - a[0]);
    return lerp(a[1], b[1], t * t * (3 - 2 * t));
  }
  return keys[keys.length - 1]![1];
};
const NOSE = [[161.7, 0], [162.2, 0.75], [162.7, 1.95], [163.3, 2.55], [164.2, 2.15], [166.4, 0.95], [168, 0.4], [169.6, 0.15], [171, 0]] as const;
const NOSE_WIDTH = [[162.4, 1.15], [163.6, 1], [165.6, 0.78], [168.5, 0.8], [170, 1.2]] as const;

/** Heights of the features, for whoever draws on them. */
export const EYE_LINE = 166.6;
export const MOUTH_LINE = 160.35;

/** How far the features stand out of the smooth face at a point seen from the front. */
function relief(x: number, y: number, female: boolean): number {
  const ax = Math.abs(x);
  const nose = keyed(NOSE, y) * bump(ax, keyed(NOSE_WIDTH, y)) * (female ? 1 : 1.12);
  const wings = 0.62 * bump(ax - 1.05, 0.6) * bump(y - 162.95, 0.75);
  const socket = -0.5 * bump(ax - 3.1, 1.7) * bump(y - EYE_LINE - 0.4, 1.5);
  const brow = (female ? 0.16 : 0.42) * bump(ax - 2.8, 2.6) * bump(y - 169.6, 1.1);
  const upper = 0.34 * bump(ax, 1.5) * bump(y - 160.85, 0.55);
  const lower = 0.42 * bump(ax, 1.25) * bump(y - 159.65, 0.6);
  const seam = -0.2 * bump(ax, 1.9) * bump(y - 160.3, 0.24);
  const chin = 0.42 * bump(ax, female ? 1.6 : 2.2) * bump(y - 157.3, 1);
  const cheek = 0.25 * bump(ax - 3.9, 1.9) * bump(y - 163.2, 1.9);
  return nose + wings + socket + brow + upper + lower + seam + chin + cheek;
}

const BOX = 0.88;
/** A point of the head, `around` in turns from the front. `detail` fades the features. */
export function skull(around: number, y: number, female: boolean, detail = 1): Vec3 {
  const [w, front, back] = smoothRow(female ? FEMALE : MALE, y);
  const a = around * Math.PI * 2;
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const x = Math.sign(s) * Math.abs(s) ** BOX * w;
  const middle = Math.max(back, 0.6);
  const k = Math.abs(c) ** BOX;
  const z = c >= 0 ? middle + k * (front - middle) : middle + k * (back - middle);
  const facing = Math.min(1, Math.max(0, (c - 0.1) / 0.4));
  const top = 178.8;
  return [x, Math.min(y, top), z + (detail && facing ? relief(x, y, female) * detail * facing : 0)];
}

/** The same, asked by the place in front: how far forward the face is. */
export function faceDepth(x: number, y: number, female: boolean): number {
  const [w, front, back] = smoothRow(female ? FEMALE : MALE, y);
  const s = Math.min(0.98, Math.abs(x) / Math.max(w, 0.01)) ** (1 / BOX);
  const c = Math.sqrt(1 - s * s);
  const middle = Math.max(back, 0.6);
  return middle + c ** BOX * (front - middle) + relief(x, y, female) * Math.min(1, Math.max(0, (c - 0.1) / 0.4));
}

const HALF = [0.012, 0.024, 0.04, 0.06, 0.085, 0.115, 0.15, 0.19];
/** Over the face from ear to ear, close together in the middle. */
export const FACE_COLUMNS: readonly number[] = [...HALF.map((a) => -a).reverse(), 0, ...HALF];
export const FACE_LINES: readonly number[] = [156, 157.2, 158.5, 159.6, 160.35, 161, 161.9, 162.6, 163.3, 164.4, 165.6, 166.8, 168.2, 169.8, 171.6, 174, 176.4, 178.1, 178.8];
/** Behind the ears nothing is drawn on the head, so it takes few of the face's lines. */
export const BACK_COLUMNS: readonly number[] = [0.27, 0.38, 0.5, 0.62, 0.73];
export const BACK_LINES: readonly number[] = [156, 158.5, 161, 163.3, 166.8, 171.6, 174, 176.4, 178.1, 178.8];
/** Coarser, for what lies over the head. */
export const HEAD_SIDES = 14;
export const HEAD_ROWS: readonly number[] = [156, 157.2, 159, 161, 163, 166.4, 170, 173.4, 176.2, 178, 178.8];

/** Older heights were measured on a taller skull. */
export const onSkull = (y: number): number => (y > 171 ? 171 + (y - 171) * 0.82 : y);
