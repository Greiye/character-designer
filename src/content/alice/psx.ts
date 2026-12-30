/**
 * Alice's hair and school clothes in the PSX look, after "Alice Chan (Uniform
 * ver)" by edisonlee55. CC BY-SA 4.0, see LICENSE.txt in this folder.
 */
import { Brush, dark, light, mix } from '../psx/brush';
import { ROUND_ARM, ROUND_LEG, onArm, onLeg, onTorso, ribs, torsoLine, within } from '../psx/cloth';
import type { PsxColors } from '../psx/colors';
import type { Figure } from '../psx/figures';
import { curtain, still, type Style } from '../psx/locks';
import { chain, type PsxMesh, type Vec3, type Vertex, type Weights } from '../psx/mesh';
import { BODY, HAIR, armY, legY, torsoY, type Region } from '../psx/regions';
import { ON_HEAD, lock, spot, torsoAt } from '../psx/shapes';

// ---------------------------------------------------------------- hair

/** A straight fringe, long hair down the back, a lock tied up on each side, and one that sticks up. */
export const sidetails: Style = (m, joints) => {
  // Cut straight over the brows, from temple to temple. Rows: height, half width, depth in front.
  const fringe = [[181, 5.6, 6.8], [176, 8.6, 11.3], [170.8, 8.8, 11.6]] as const;
  m.loft(fringe.map(([y, wide, deep], r) => Array.from({ length: 5 }, (_, i): Vertex => {
    const turn = (i / 4 - 0.5) * 0.86 * Math.PI;
    return { p: [Math.sin(turn) * wide, y - 0.8 * Math.abs(i / 2 - 1), 0.4 + Math.cos(turn) * deep], t: spot(HAIR.tail, 0.1 + 0.2 * i, 0.12 + 0.24 * r), w: ON_HEAD };
  })));

  const [a, b] = chain(joints, 'hairBack', 'head', [[0, 158, -12], [0, 139, -14.6], [0, 117, -14]], { stiffness: 15, drag: 0.25, gravity: 0.3, hitRadius: 0.03, maxAngle: 0.4 });
  const w: Weights[] = [ON_HEAD, [['head', 0.6], [a!, 0.4]], [[a!, 0.5], [b!, 0.5]], [[b!, 1]]];
  curtain(m, [[180, 6.7, 8.3, 0.38], [159, 11.2, 12.6, 0.4], [138, 13, 15, 0.68], [115, 12, 14.6, 0.72]], (r) => w[r]!);

  for (const s of [1, -1]) {
    // Tied up at the temple, falling behind the shoulder and curling out at the end.
    const path: Vec3[] = [[4.6 * s, 180.4, 0.2], [8.9 * s, 176.6, -0.8], [11.6 * s, 150, -4.4], [15.4 * s, 122, -6.6]];
    const [c, d] = chain(joints, s > 0 ? 'sideL' : 'sideR', 'head', [path[1]!, path[2]!, path[3]!], { stiffness: 14, drag: 0.24, gravity: 0.3, hitRadius: 0.03, maxAngle: 0.45 });
    const at: Weights[] = [ON_HEAD, ON_HEAD, [[c!, 0.5], [d!, 0.5]], [[d!, 1]]];
    lock(m, s > 0 ? 0 : 3, path, [4.4, 8, 9.6, 6.4], [0.8 * s, 0, -0.6], (i) => at[i]!);
    // In front of the ear and over the chest.
    const front: Vec3[] = [[5.4 * s, 176, 3.4], [8.6 * s, 163, 5], [8.4 * s, 145, 11.4], [8.8 * s, 124, 14.6]];
    const [e, f] = chain(joints, s > 0 ? 'strandL' : 'strandR', 'head', [front[1]!, front[2]!, front[3]!], { stiffness: 20, drag: 0.3, gravity: 0.25, maxAngle: 0.35 });
    const on: Weights[] = [ON_HEAD, ON_HEAD, [[e!, 0.5], [f!, 0.5]], [[f!, 1]]];
    lock(m, s > 0 ? 1 : 2, front, [2.4, 4.6, 4.2, 3], [0.7 * s, 0, -0.7], (i) => on[i]!);
  }
  const [tuft] = chain(joints, 'tuft', 'head', [[0.4, 183, -1], [-4, 188.4, 6]], { stiffness: 26, drag: 0.2, gravity: 0.1, maxAngle: 0.4 });
  lock(m, 3, [[0.4, 182.6, -1], [-2, 191, 2.6], [-5.4, 186, 9.6]], [2.6, 3.6, 2.6], [0.62, 0, -0.78], (i) => (i ? [[tuft!, 1]] : ON_HEAD));
};

// ---------------------------------------------------------------- shapes

/** Two loops, two ends and a knot at the collar. */
export function bow(m: PsxMesh, { torso, bust }: Figure): void {
  const [, , z] = torsoAt(torso, 141, 0, 2.4, bust);
  const w: Weights = [['chest', 1]];
  const y = 142.6;
  const at = (p: Vec3, u: number, v: number): Vertex => ({ p, t: spot(BODY.ribbon, u, v), w });
  m.both(() => {
    m.loft([
      [at([0.4, y + 1.2, z], 0.12, 0.2), at([0.4, y, z + 0.6], 0.12, 0.35), at([0.4, y - 1.2, z], 0.12, 0.5)],
      [at([7.4, y + 3, z - 1.4], 1, 0), at([6.8, y, z + 0.6], 0.95, 0.35), at([7, y - 3, z - 0.8], 1, 0.7)],
    ]);
    m.loft([[at([0.4, y - 0.6, z], 0.2, 0.3), at([1.8, y - 0.4, z], 0.5, 0.3)], [at([1.6, y - 6.8, z + 0.2], 0.2, 1), at([5, y - 6, z], 0.8, 1)]]);
  });
  m.loft([[at([-1.2, y + 1.5, z + 1], 0, 0.05), at([1.2, y + 1.5, z + 1], 0.1, 0.05)], [at([-1.2, y - 1.5, z + 1], 0, 0.6), at([1.2, y - 1.5, z + 1], 0.1, 0.6)]]);
}

// ---------------------------------------------------------------- paint

type Paint = (ctx: CanvasRenderingContext2D, c: PsxColors) => void;

/** Diagonal stripes, over whatever ribbon is tied in the hair as well. */
export const paintBow: Paint = (ctx, c) => {
  const b = new Brush(ctx, BODY.ribbon, 92);
  const { w, h } = b;
  b.box(0, 0, w, h, c.accent).strokes(c.accent, 40, 14, 0.1, undefined, 0.2);
  const violet = mix(c.accent, '#5a4aa0', 0.6);
  for (const x of [-26, 6, 38, 70]) b.line([[x, h], [x + 34, 0]], 7, violet, 0.9).line([[x + 3, h], [x + 37, 0]], 2, light(c.accent, 0.65), 0.9);
  b.shade([[0, -0.5], [0.12, -0.5], [0.3, 0], [1, 0.16]], true).fold([6, 24], [30, 20], [w, 12], 5, 0.5);
  b.box(0, 0, 7, h, dark(c.accent, 0.15)).done();
};

/** An open-necked cardigan with ribbed edges over a white shirt. */
export const cardigan: Paint = (ctx, c) => {
  const [wool, shirt] = [c.outfitPrimary, c.outfitSecondary];
  const b = onTorso(ctx, 84, 90);
  const { w, h } = b;
  b.box(0, 0, w, h, wool).strokes(wool, 220, 12, 1.5, undefined, 0.12).shade([[0, 0.12], [0.45, 0], [0.95, -0.22]]);
  b.spot(46, torsoY(130), 40, 24, '#fff0d2', 0.16).spot(46, torsoY(118), 46, 11, '#170f1e', 0.14).spot(128, torsoY(126), 22, 74, '#170f1e', 0.3);
  b.fold([116, torsoY(116)], [94, torsoY(107)], [66, torsoY(103)], 8, 0.14).fold([140, torsoY(111)], [172, torsoY(103)], [216, torsoY(100)], 8, 0.14);
  const edge = torsoLine([0, 124], [14, 131], [30, 140], [46, 150]);
  within(b, [...edge, [0, 0]], () => {
    b.box(0, 0, w, h, shirt).shade([[0, -0.3], [0.5, 0], [1, -0.18]], false, [0, 0, 60, torsoY(124)]);
    b.line(torsoLine([5, 150], [5, 124]), 1.4, dark(shirt, 0.35), 0.7).fold([30, torsoY(146)], [18, torsoY(138)], [8, torsoY(130)], 4, 0.25);
  });
  // The ribbed band runs around the neck and down the front.
  const band = [...edge.slice().reverse().map(([x, y]) => [x + 5, y] as const), [5, h] as const];
  b.line(band, 11, dark(wool, 0.4), 0.6).line(band, 9, light(wool, 0.12)).line(edge, 1.6, dark(wool, 0.45), 0.8);
  for (const cm of [120, 112, 104, 96, 88]) b.spot(3, torsoY(cm) + 1.2, 5, 5, dark(wool, 0.65), 0.9).spot(3, torsoY(cm), 4, 4, dark(wool, 0.22), 1).spot(2, torsoY(cm) - 1, 1.6, 1.6, light(wool, 0.6), 1);
  // Pockets.
  ribs(b, 38, torsoY(104), 42, 9, light(wool, 0.1));
  b.line([[38, torsoY(104)], [80, torsoY(104)]], 2, dark(wool, 0.65), 0.9);
  ribs(b, 10, torsoY(89.6), w, 40, light(wool, 0.08));
  b.line([[w, torsoY(144)], [w, torsoY(90)]], 1.6, dark(wool, 0.45), 0.5).done();

  const a = onArm(ctx, 51, 91);
  a.box(0, 0, a.w, a.h, wool).strokes(wool, 180, 12, 1.5, undefined, 0.12);
  for (const [at, k] of [[24, 0.05], [28, 0.04]] as const) a.fold([6, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 6, armY(at - 1)], 7, k);
  ribs(a, 0, armY(46), a.w, 40, light(wool, 0.08));
  a.shade(ROUND_ARM, true).done();
};

/** Knife pleats in a plaid. */
export function paintPleats(ctx: CanvasRenderingContext2D, c: PsxColors, region: Region): void {
  const b = new Brush(ctx, region, 93);
  const { w, h } = b;
  const cloth = c.pants;
  b.box(0, 0, w, h, cloth).strokes(cloth, 160, 10, 0.8, undefined, 0.16);
  const pale = light(cloth, 0.5);
  for (const y of [0.3, 0.62, 0.86]) b.line([[0, h * y], [w, h * y]], 7, dark(cloth, 0.35), 0.45).line([[0, h * y - 7], [w, h * y - 7]], 2, pale, 0.75).line([[0, h * y + 6], [w, h * y + 6]], 1.4, pale, 0.5);
  const wide = 16;
  for (let x = 0; x < w; x += wide) {
    b.line([[x + 6, 0], [x + 6, h]], 3.4, dark(cloth, 0.35), 0.35).line([[x + 10, 0], [x + 10, h]], 1.4, pale, 0.55);
    b.shade([[0, 0.24], [0.55, 0], [1, -0.55]], true, [x, 0, wide, h]).line([[x, 6], [x, h]], 1.8, dark(cloth, 0.75), 0.85);
  }
  b.shade([[0, -0.45], [0.35, 0], [1, 0.06]]).line([[0, h - 1], [w, h - 1]], 2.4, dark(cloth, 0.6), 0.9).done();
}

/** Socks up to below the knee, in slip-on shoes. */
export const loafers: Paint = (ctx, c) => {
  const [sock, shoe] = ['#f1efea', c.shoes];
  const l = onLeg(ctx, 42, 0, 94);
  l.box(0, 0, l.w, l.h, sock);
  for (let x = 4; x < l.w; x += 8) l.line([[x, legY(39)], [x, l.h]], 1.4, dark(sock, 0.35), 0.5);
  l.line([[0, legY(42)], [l.w, legY(42)]], 2.4, dark(sock, 0.55), 0.8).line([[0, legY(39)], [l.w, legY(39)]], 1.4, dark(sock, 0.4), 0.7).shade(ROUND_LEG, true).done();
  const f = new Brush(ctx, BODY.foot, 95);
  const { w, h } = f;
  f.box(0, 0, w, h, shoe).strokes(shoe, 70, 10, 0.2, undefined, 0.2).shade([[0, 0.24], [0.5, 0], [0.8, -0.3]]);
  // The sock in the opening, the strap over the instep, and the seam around the toe.
  const opening = [[0, 0], [w * 0.52, 0], [w * 0.46, 18], [w * 0.2, 34], [0, 30]] as const;
  f.shape(opening, sock).shade([[0, 0], [1, -0.25]], false, [0, 0, w * 0.4, 34]).line(opening.slice(1), 2.6, dark(shoe, 0.65), 0.95);
  f.box(w * 0.6, 0, 13, 44, light(shoe, 0.1)).line([[w * 0.6, 0], [w * 0.6, 44], [w * 0.6 + 13, 44], [w * 0.6 + 13, 0]], 1.8, dark(shoe, 0.7), 0.9).line([[w * 0.6 + 6, 0], [w * 0.6 + 6, 9]], 4, dark(shoe, 0.75), 0.9);
  f.line([[w * 0.74, 34], [w * 0.88, 26], [w, 22]], 2, dark(shoe, 0.6), 0.8).spot(w * 0.86, 12, 14, 8, '#fff0d2', 0.35);
  f.box(0, h - 15, w, 15, dark(shoe, 0.6)).line([[0, h - 15], [w, h - 15]], 2, light(shoe, 0.2), 0.8).done();
  const s = new Brush(ctx, BODY.sole, 96);
  s.box(0, 0, s.w, s.h, dark(shoe, 0.75)).line([[0, 18], [s.w, 18]], 3, dark(shoe, 0.92)).done();
};
