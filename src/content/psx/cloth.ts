/** Tools every garment is painted with: brushes for the shared strips, ribbing, creases and cut edges. */
import { Brush, dark, light } from './brush';
import { BODY, armY, legY, torsoY } from './regions';

/** Brushes for a garment's part of the torso, arm and leg. */
export const onTorso = (ctx: CanvasRenderingContext2D, hem: number, seed: number) => new Brush(ctx, BODY.torso, seed, [0, torsoY(hem)]);
export const onArm = (ctx: CanvasRenderingContext2D, cuff: number, seed: number) => new Brush(ctx, BODY.arm, seed, [0, armY(cuff)]);
export const onLeg = (ctx: CanvasRenderingContext2D, from: number, to: number, seed: number) => new Brush(ctx, BODY.leg, seed, [legY(from), legY(to)]);

/** Light on a round limb: the top of the arm, or the front of the leg, is at the left and right edges. */
export const ROUND_ARM = [[0, 0.2], [0.25, 0.03], [0.5, -0.42], [0.75, -0.05], [1, 0.2]] as const;
export const ROUND_LEG = [[0, 0.1], [0.25, 0], [0.5, -0.36], [0.78, -0.3], [1, 0.1]] as const;

/** Ribbed knit. */
export function ribs(b: Brush, x: number, y: number, w: number, h: number, color: string): void {
  b.box(x, y, w, h, dark(color, 0.12));
  for (let i = x + 2; i < x + w; i += 5) b.line([[i, y], [i, y + h]], 1.6, dark(color, 0.6), 0.75).line([[i + 1.8, y], [i + 1.8, y + h]], 1, light(color, 0.4), 0.4);
  b.line([[x, y], [x + w, y]], 1.6, dark(color, 0.75), 0.8);
}

export type Points = readonly (readonly [number, number])[];

/** Paints only inside an outline: necklines, armholes and leg openings. */
export function within(b: Brush, points: Points, draw: () => void): void {
  const { ctx } = b;
  ctx.save();
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.clip();
  draw();
  ctx.restore();
}
/** The same, in the torso strip's pixels across and centimeters up. */
export const torsoLine = (...points: [x: number, cm: number][]) => points.map(([x, cm]) => [x, torsoY(cm)] as const);

/** Folds every loose top has: under the arm, toward the waist and on the back. */
export function creases(b: Brush): void {
  b.spot(46, torsoY(130), 40, 24, '#fff0d2', 0.16).spot(46, torsoY(119), 46, 11, '#170f1e', 0.24).spot(128, torsoY(126), 26, 74, '#170f1e', 0.45);
  b.fold([104, torsoY(134)], [84, torsoY(126)], [60, torsoY(119)], 7, 0.4).fold([116, torsoY(118)], [92, torsoY(108)], [62, torsoY(102)], 8, 0.45);
  b.fold([148, torsoY(134)], [162, torsoY(120)], [196, torsoY(110)], 7, 0.4).fold([138, torsoY(111)], [172, torsoY(102)], [220, torsoY(98)], 8, 0.45);
}
