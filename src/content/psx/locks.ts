/** Pieces that hairstyles share: a fringe, strands before the ears, and hair around the back of the head. */
import { chain, type Joint, type PsxMesh, type Vec3, type Vertex, type Weights } from './mesh';
import { HAIR } from './regions';
import { ON_HEAD, lock, spot } from './shapes';

export type Style = (m: PsxMesh, joints: Joint[]) => void;
export const still = () => ON_HEAD;

export const strands: Style = (m, joints) => {
  // Long strands in front of the ears.
  for (const side of [1, -1] as const) {
    const path: Vec3[] = [[6.7 * side, 175.6, 5.6], [7.7 * side, 169, 5.6], [7.1 * side, 161, 6], [5.9 * side, 153, 7.2]];
    const [a, b] = chain(joints, side > 0 ? 'strandL' : 'strandR', 'head', path.slice(1), { stiffness: 22, drag: 0.3, gravity: 0.25, maxAngle: 0.5 });
    const w: Weights[] = [ON_HEAD, ON_HEAD, [[a!, 0.6], [b!, 0.4]], [[b!, 1]]];
    lock(m, side > 0 ? 1 : 2, path, [3.4, 3.9, 3.2, 2.2], [0.45 * side, 0, -0.94], (i) => w[i]!);
  }
};

/** Straight fringe over the brows. */
export const bangs: Style = (m) => {
  lock(m, 0, [[0, 181, 7.6], [0, 176.4, 11.2], [0, 172, 11.6]], [6, 6.6, 6], [1, 0, 0], still);
  for (const s of [1, -1]) lock(m, s > 0 ? 1 : 2, [[3.4 * s, 180.6, 7.4], [4.6 * s, 175.8, 10], [5.4 * s, 170.8, 9.6]], [5, 5.8, 5], [0.84, 0, -0.54 * s], still);
};

/** A tousled fringe: five locks side by side from the crown, `long` centimeters below the hairline. */
export function fall(m: PsxMesh, long: number): void {
  for (const [n, x, drop, lean] of [[2, -6.4, 1.5, -0.6], [1, 6.4, 1.9, 0.7], [0, -3.3, 0.2, 0.9], [2, 3.5, -0.2, -0.9], [1, 0.2, 0.7, 0.7]] as const) {
    const turn = x * 0.135;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const at = (r: number, y: number, side = 0): Vec3 => [sin * r * 0.86 + cos * side, y, cos * r + 0.4 - sin * side];
    lock(m, n, [at(6.6, 182.2), at(10.9, 178.6, lean * 0.4), at(11.6, 176.4 - long - drop, lean)], [4.6, 5.6, 4], [cos, 0, -sin], still);
  }
}

/** Hair before the ears, so no bare temple shows between the fringe and the back. */
export function temples(m: PsxMesh, end: number): void {
  for (const s of [1, -1]) lock(m, s > 0 ? 1 : 2, end > 162 ? [[7.4 * s, 179, 4.2], [8.7 * s, end, 4.2]] : [[6.8 * s, 179, 4.2], [8.7 * s, 172, 4.6], [8.6 * s, end, 3.8]], [5, 6, 5], [0.3 * s, 0, -0.95], still);
}

/** Hair falling around the back of the head, from in front of the ears. Rows: height, half width, depth behind, where the edge is (0.5 the side of the head, 1 the middle of the back). */
export function curtain(m: PsxMesh, rows: readonly (readonly [y: number, w: number, back: number, from: number])[], w: (row: number) => Weights): void {
  m.both(() =>
    m.loft(
      rows.map(([y, wide, back, from], r) =>
        Array.from({ length: 5 }, (_, i): Vertex => {
          const a = (from + (1 - from) * (i / 4)) * Math.PI;
          const c = Math.cos(a);
          return { p: [Math.sin(a) * wide, y, 0.4 + c * (c > 0 ? 9 : back)], t: spot(HAIR.tail, i / 4, 0.1 + (0.86 * r) / (rows.length - 1)), w: w(r) };
        }),
      ),
    ),
  );
}
