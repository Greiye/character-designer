/** The two bodies of the low-poly anime look: few corners, narrow limbs, a pointed chin. Centimeters on the Humanoid rig, like the PSX look's. */
import type { Figure, PsxFigure } from '../psx/figures';
import { Limb } from '../psx/shapes';

/** Height, half width, how far the middle and the side stand forward. Chin to forehead. */
export type FaceTable = readonly (readonly [y: number, w: number, front: number, side: number])[];
export interface Doll extends Omit<Figure, 'head' | 'hairline' | 'skull' | 'foot'> {
  /** Along the foot: z, half width, height. */
  foot: readonly (readonly [z: number, w: number, h: number])[];
  face: FaceTable;
}

const heroine: Doll = {
  bust: false,
  torso: [
    [83, 14.4, 7.4, 9.6],
    [91, 14.2, 8.2, 10.2],
    [106, 10.2, 7.4, 7],
    [128, 12.6, 11, 8.2],
    [140, 11.4, 7.6, 8],
    [148.5, 4.4, 4, 5],
  ],
  neck: [[146, 4, 3.6, 4.4], [163, 3.6, 3.4, 4.2]],
  limb: new Limb([14, 141, -1], [38.2, 128.4, -1.6], [60.5, 114.2, -1.2]),
  arm: [[-6.5, 0.4, 4], [6, 4.1, 4.3], [27, 3.2, 3.4], [52.7, 2, 2.3]],
  hand: 1,
  leg: [[93, 7.2, 6, 7.4, -0.6], [78, 8.6, 7.4, 7.8, 0.2], [50.8, 11.2, 4.8, 5.3, 1], [33, 12.6, 4.5, 5.3, -0.7], [7, 14.5, 2.7, 3.4, 0]],
  foot: [[-5.4, 3, 8], [4, 4.4, 8], [16.5, 3.4, 2.6]],
  footX: 14.6,
  face: [
    [159, 2.4, 2, -1],
    [156.2, 2.6, 9.6, 6],
    [159.4, 6.6, 10.3, 2.6],
    [163.6, 7.7, 10.9, 1.4],
    [170.5, 8.2, 10, 0.4],
    [177.6, 6.8, 8.2, 0],
  ],
};

const man: Doll = {
  bust: false,
  torso: [
    [83, 14, 7.8, 9.4],
    [91, 13.6, 8.6, 9.8],
    [106, 12.4, 8.6, 8.2],
    [128, 15.8, 10.4, 9.6],
    [140, 14.4, 8, 8.8],
    [148.5, 5.4, 4.8, 5.8],
  ],
  neck: [[145.5, 5.4, 4.8, 5.6], [163, 4.8, 4.4, 5]],
  limb: new Limb([17.5, 141, -1.1], [41.8, 128.4, -1.6], [64.1, 114.2, -1.2]),
  arm: [[-8, 0.6, 5], [6, 5.4, 5.8], [27, 4.1, 4.4], [52.8, 2.5, 3]],
  hand: 1.12,
  leg: [[93, 7.2, 6.2, 7.6, -0.6], [78, 9.2, 7.9, 8.2, 0.2], [50.8, 12.5, 5.5, 6, 0.9], [35, 13.9, 5.4, 6.2, -0.6], [7, 16.2, 3.2, 4, 0]],
  foot: [[-7, 3.6, 9], [4.4, 5.2, 9], [18.6, 4.1, 3.2]],
  footX: 16.2,
  face: [
    [158.6, 3, 2, -1],
    [155.2, 2.8, 9.4, 6],
    [158.8, 6.8, 10.2, 2.6],
    [163.2, 7.9, 11, 1.4],
    [170.5, 7.9, 10, 0.4],
    [177.6, 6.8, 8.2, 0],
  ],
};

export const DOLLS: Record<PsxFigure, Doll> = { heroine, man };
