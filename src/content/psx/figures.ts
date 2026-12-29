/** The two bodies everything is worn on: centimeters, on the joints of the Humanoid's female and average bodies. */
import { isFemale } from '../placeholder/bodies';
import type { Vec3 } from './mesh';
import { Limb, type ArmTable, type HeadTable, type LegTable, type TorsoTable } from './shapes';

export interface Figure {
  torso: TorsoTable;
  bust: boolean;
  neck: TorsoTable;
  limb: Limb;
  arm: ArmTable;
  hand: number;
  leg: LegTable;
  /** Along the foot: z, half width, height, sole. */
  foot: readonly (readonly [number, number, number, number])[];
  footX: number;
  head: HeadTable;
  /** The hairline on one side: forehead, temple, over the ear, nape. */
  hairline: readonly Vec3[];
  skull: { center: Vec3; size: Vec3 };
}

const heroine: Figure = {
  bust: true,
  torso: [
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
  ],
  neck: [[145.5, 5, 4.6, 5.4], [151, 4.2, 4, 4.6], [163, 4.3, 4.2, 4.8]],
  limb: new Limb([14, 141, -1], [38.2, 128.4, -1.6], [60.5, 114.2, -1.2]),
  arm: [[-7, 0.8, 2.6], [3, 4.7, 5.1], [13, 4.2, 4.4], [23.5, 3.6, 3.8], [33, 3.5, 3.8], [52.7, 2.2, 2.7]],
  hand: 1,
  leg: [[93, 8, 8, 9.4, 0], [78, 9.4, 7.8, 8.4, 0.6], [62, 10.6, 6.1, 6.6, 0.9], [50.8, 11.4, 5, 5.5, 1.1], [38, 12.4, 4.9, 5.6, -0.7], [22, 13.8, 3.6, 4.1, -0.8], [7, 14.7, 2.9, 3.8, 0]],
  foot: [[-6, 3, 7.5, 1.2], [1.5, 3.7, 10, 0], [9, 4.6, 6.2, 0], [17.5, 2.5, 2.8, 0.8]],
  footX: 14.7,
  head: [
    [158.4, 2.8, 3, 0],
    [156.6, 3.4, 7, 0],
    [157.5, 3.8, 9.3, 0],
    [160.4, 5.4, 9.8, 0],
    [163.4, 6.3, 10.3, 0],
    [165.6, 6.7, 12, 0],
    [169.3, 7.1, 9.9, 0],
    [172.4, 7.2, 10.7, 0],
    [177.4, 5.9, 8.6, 0],
  ],
  hairline: [[0, 177.2, 10.3], [4.2, 176, 9.2], [7.4, 172.2, 4.4], [7.9, 169, -1.2], [7.4, 163, -4.6], [4.6, 158.6, -7.4], [0, 157.8, -8.2]],
  skull: { center: [0, 170.5, 0.6], size: [8.7, 13.2, 11] },
};

const man: Figure = {
  bust: false,
  torso: [
    [82, 5, 5.5, 6],
    [88, 14.2, 8.8, 10],
    [95, 14.4, 9.2, 10],
    [104, 13.6, 9.2, 8.6],
    [115, 14.4, 9.8, 9],
    [127, 16.4, 10.9, 10],
    [136, 17.2, 9.8, 10],
    [142.5, 14.8, 7, 8.8],
    [147, 8.6, 5.4, 7.2],
    [149, 6, 4.8, 6],
  ],
  neck: [[145, 6.6, 5.2, 6.4], [151, 5.6, 4.8, 5.6], [163, 5.4, 4.8, 5.4]],
  limb: new Limb([17.5, 141, -1.1], [41.8, 128.4, -1.6], [64.1, 114.2, -1.2]),
  arm: [[-9, 0.8, 2.6], [2, 6.2, 6.4], [13, 5.2, 5.6], [24, 4.4, 4.8], [31, 4.4, 4.8], [40, 3.8, 4.1], [52.8, 2.7, 3.3]],
  hand: 1.12,
  leg: [[93, 8, 8.2, 9.4, 0], [78, 9.6, 8.1, 8.8, 0.6], [62, 11.4, 6.6, 7.4, 0.8], [50.8, 12.6, 5.7, 6.2, 0.9], [38, 13.8, 5.6, 6.4, -0.6], [22, 15.2, 4.1, 4.6, -0.7], [7, 16.3, 3.4, 4.3, 0]],
  foot: [[-8, 3.6, 9, 0.6], [2, 4.4, 11, 0], [10.5, 5.4, 7, 0], [19.5, 3.4, 4, 0.8]],
  footX: 16.3,
  head: [
    [158, 3, 3, 0],
    [155.8, 4.2, 7.2, 0],
    [156.8, 4.8, 9.6, 0],
    [160, 6.6, 9.9, 0],
    [163.2, 7.1, 10.3, 0],
    [165.4, 7.2, 12.2, 0],
    [169.3, 7.4, 9.9, 0],
    [172.4, 7.5, 11, 0],
    [177.4, 6.2, 8.9, 0],
  ],
  hairline: [[0, 177.4, 10.2], [4.6, 176.6, 9], [7.5, 173, 4.8], [8, 169.5, -1.2], [7.6, 164.5, -4.8], [4.8, 161, -7.8], [0, 160.2, -8.6]],
  skull: { center: [0, 170.8, 0.4], size: [9, 13.4, 10.8] },
};

export const FIGURES = { heroine, man };
export type PsxFigure = keyof typeof FIGURES;
/** Female bodies are the heroine's; the male ones are the man's, slimmer or broader. */
export const figureOf = (body: string | null | undefined): PsxFigure => (isFemale({ body: body ?? null }) ? 'heroine' : 'man');
