/**
 * Paints clothes on the PSX look's shared layout: the same strips for every
 * body, so any garment fits any character. Each one stops at the edges that
 * `wear.ts` gives its shape.
 */
import { cardigan, loafers, paintBow, paintPleats } from '../alice/psx';
import { Brush, dark, light, mix } from './brush';
import { ROUND_ARM, ROUND_LEG, creases, onArm, onLeg, onTorso, ribs, torsoLine, within, type Points } from './cloth';
import { flush, type PsxColors } from './colors';
import { paintApron, paintHorns, paintPatches } from './gear';
import { BODY, armY, legY, skirtRegion, torsoY, type Region } from './regions';
import { greaved, type Outfit } from './wear';

type Draw = (ctx: CanvasRenderingContext2D, c: PsxColors, o: Outfit) => void;

const SWIM_TOPS = ['top.bikini', 'top.swimsuit'];
const SWIM_BOTTOMS = ['bottom.briefs', 'bottom.sarong'];

/** Skin and plain underwear: what every garment is painted over. */
export const paintSkin: Draw = (ctx, c, o) => {
  const shadow = mix(flush(c.skin, 0.3), '#3a1a24', 0.5);
  const b = new Brush(ctx, BODY.torso, 20);
  b.darkTone = '#4a1c20';
  const { w, h } = b;
  b.box(0, 0, w, h, c.skin).strokes(flush(c.skin, 0.2), 120, 16, 1.4, undefined, 0.07);
  b.shade([[0, 0.06], [0.6, 0], [1, -0.2]]).spot(128, torsoY(126), 24, 80, shadow, 0.45);
  b.line([[6, torsoY(144.5)], [48, torsoY(146)]], 4, light(c.skin, 0.5), 0.4);
  if (o.figure === 'man') b.fold([4, torsoY(125)], [40, torsoY(121)], [80, torsoY(128)], 6, 0.25);
  b.line([[0, torsoY(121)], [0, torsoY(106)]], 4, shadow, 0.35).line([[w, torsoY(142)], [w, torsoY(98)]], 5, shadow, 0.4);
  b.spot(0, torsoY(106), 3, 4, shadow, 0.8).spot(206, torsoY(133), 22, 22, light(c.skin, 0.4), 0.3);
  const cotton = '#d9d5cb';
  if (o.figure === 'heroine' && ![...SWIM_TOPS, 'top.tank', 'top.camisole', 'top.halter'].includes(o.top?.id ?? '')) {
    // A sports top.
    const cotton = o.top?.id === 'top.tied' ? c.outfitSecondary : '#d9d5cb';
    b.shape([[0, torsoY(133)], [44, torsoY(137)], [56, torsoY(147)], [78, torsoY(147)], [92, torsoY(134)], [150, torsoY(133)], [186, torsoY(147)], [206, torsoY(147)], [214, torsoY(137)], [w, torsoY(135)], [w, torsoY(118)], [0, torsoY(118)]], cotton);
    b.box(0, torsoY(120), w, 7, dark(cotton, 0.3)).spot(44, torsoY(123), 46, 9, '#170f1e', 0.3);
  }
  const swim = o.top?.id === 'top.swimsuit' || SWIM_BOTTOMS.includes(o.bottom?.id ?? '');
  if (!swim) b.box(0, torsoY(98), w, h, cotton).box(0, torsoY(98), w, 8, dark(cotton, 0.3)).shade([[0, 0], [1, -0.4]], false, [0, torsoY(98), w, h - torsoY(98)]);
  b.done();

  const a = new Brush(ctx, BODY.arm, 21);
  a.darkTone = '#4a1c20';
  a.box(0, 0, a.w, a.h, c.skin).strokes(flush(c.skin, 0.2), 110, 14, 1.5, undefined, 0.1).shade(ROUND_ARM, true).spot(a.w * 0.9, armY(27), 14, 12, flush(c.skin, 0.6), 0.25);
  a.done();
  const l = new Brush(ctx, BODY.leg, 22);
  l.darkTone = '#4a1c20';
  l.box(0, 0, l.w, l.h, c.skin).strokes(flush(c.skin, 0.2), 160, 16, 1.5, undefined, 0.09);
  for (const x of [0, l.w]) l.spot(x, legY(51.5), 15, 14, flush(c.skin, 0.5), 0.35).spot(x, legY(53), 8, 6, light(c.skin, 0.6), 0.4).spot(x, legY(34), 8, 50, light(c.skin, 0.5), 0.3);
  l.shade(ROUND_LEG, true);
  if (!swim) l.box(0, 0, l.w, legY(84), cotton).line([[0, legY(84)], [l.w, legY(84)]], 2, dark(cotton, 0.6));
  l.done();
  const f = new Brush(ctx, BODY.foot, 23);
  f.box(0, 0, f.w, f.h, c.skin).shade([[0, 0.1], [1, -0.4]]);
  for (let i = 0; i < 4; i++) f.line([[f.w * 0.86, 20 + i * 12], [f.w, 20 + i * 12]], 1.6, shadow, 0.7);
  f.done();
  const s = new Brush(ctx, BODY.sole, 24);
  s.box(0, 0, 64, 64, flush(c.skin, 0.2)).shade([[0, -0.2], [1, -0.2]]);
  s.done();
  hand(ctx, c, false);
};

/** Bare, or in a glove with or without fingertips. */
function hand(ctx: CanvasRenderingContext2D, c: PsxColors, glove: boolean, tips = false): void {
  const p = new Brush(ctx, BODY.hand, 5);
  p.box(0, 0, p.w, p.h, tips ? c.gloves : c.skin);
  if (glove) p.box(0, 0, p.w, 38, c.gloves).strokes(c.gloves, 40, 8, 1.5, [0, 0, p.w, tips ? p.h : 38], 0.25).trim([[0, 38], [p.w, 38]], 4, c.straps);
  p.shade([[0, 0], [1, -0.25]], false, [0, 41, p.w, p.h - 41]);
  // Fingers, on the back (both edges) and the palm (middle).
  for (const x of [1, 9, 55, 63, 25, 32, 39]) p.line([[x, 52], [x, p.h]], 1.8, mix(flush(c.skin, 0.4), '#3a1420', 0.5), 0.7);
  for (const x of [5, 13, 51, 59]) p.spot(x, p.h - 5, 2.6, 5, light(flush(c.skin, 0.2), 0.6), 0.9).spot(x, 50, 3, 4, flush(c.skin, 0.6), 0.4);
  p.done();
}


// ---------------------------------------------------------------- tops

const TOPS: Record<string, Draw> = {
  'top.tee': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 92, 40);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 320, 20, 1.4).shade([[0, 0.16], [0.35, 0], [0.86, -0.22]]);
    b.spot(46, torsoY(130), 40, 24, '#fff0d2', 0.18).spot(46, torsoY(120), 46, 10, '#170f1e', 0.26).spot(128, torsoY(126), 26, 74, '#170f1e', 0.5);
    b.fold([104, torsoY(135)], [84, torsoY(127)], [58, torsoY(121)], 7, 0.45).fold([116, torsoY(120)], [90, torsoY(108)], [58, torsoY(102)], 8, 0.5).fold([124, torsoY(108)], [100, torsoY(100)], [70, torsoY(95)], 7, 0.5);
    b.fold([148, torsoY(134)], [162, torsoY(120)], [196, torsoY(110)], 7, 0.4).fold([138, torsoY(111)], [172, torsoY(102)], [220, torsoY(98)], 8, 0.5);
    // Crew neck and stitched hem.
    b.shape([[0, 0], [0, torsoY(145.4)], [20, torsoY(146.6)], [44, 0]], c.skin).line([[0, torsoY(144.6)], [22, torsoY(145.8)], [50, 0]], 6, dark(c.outfitSecondary, 0.1)).line([[0, torsoY(143.6)], [22, torsoY(144.8)], [54, 0]], 1.4, dark(cloth, 0.65));
    b.box(0, 0, w, 3, dark(c.outfitSecondary, 0.1)).line([[0, torsoY(94)], [w, torsoY(94)]], 1.4, dark(cloth, 0.6), 0.8).line([[0, torsoY(92.4)], [w, torsoY(92.4)]], 2.4, dark(cloth, 0.7));
    b.done();
    const a = onArm(ctx, 14, 41);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 160, 18, 1.5, [0, 0, a.w, armY(14)]);
    for (const at of [2, 6, 10]) a.fold([18, armY(at)], [a.w / 2, armY(at + 2)], [a.w - 18, armY(at - 1)], 6, 0.4);
    a.line([[0, armY(11.4)], [a.w, armY(11.4)]], 1.4, dark(cloth, 0.6), 0.8).box(0, armY(12.6), a.w, 10, c.outfitSecondary).shade(ROUND_ARM, true);
    a.done();
  },
  'top.jacket': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 88, 30);
    const { w } = b;
    b.box(0, 0, w, b.h, cloth).strokes(cloth, 320, 22, 1.4);
    b.shade([[0, 0.14], [0.3, 0.04], [0.65, -0.08], [0.95, -0.3]]);
    b.spot(48, torsoY(131), 40, 26, '#fff0d2', 0.16).spot(128, torsoY(128), 26, 70, '#170f1e', 0.5).spot(40, torsoY(118), 50, 14, '#170f1e', 0.24);
    b.fold([98, torsoY(134)], [84, torsoY(124)], [60, torsoY(114)], 7, 0.45).fold([116, torsoY(118)], [92, torsoY(108)], [66, torsoY(101)], 8, 0.5).fold([124, torsoY(107)], [104, torsoY(100)], [84, torsoY(94)], 7, 0.5);
    b.fold([150, torsoY(134)], [160, torsoY(120)], [188, torsoY(108)], 7, 0.4).fold([140, torsoY(110)], [170, torsoY(102)], [212, torsoY(97)], 8, 0.5).fold([236, torsoY(114)], [214, torsoY(104)], [190, torsoY(94)], 7, 0.35);
    // Pocket.
    b.line([[40, torsoY(106)], [58, torsoY(95)]], 3.4, dark(cloth, 0.7), 0.9).line([[41, torsoY(105.4)], [59, torsoY(94.4)]], 1.4, light(cloth, 0.45), 0.6);
    ribs(b, 0, torsoY(92.4), w, 40, cloth);
    // Worn open over a plain tee, as in the other looks.
    const tee = c.outfitSecondary;
    const edge = [[30, b.h], [28, torsoY(104)], [26, torsoY(124)], [30, torsoY(138)], [42, 0]] as const;
    b.shape([[0, 0], ...edge.slice().reverse(), [0, b.h]], tee).shade([[0, 0.05], [0.7, -0.05], [1, -0.4]], true, [0, 0, 30, b.h]);
    b.shape([[0, 0], [0, torsoY(145.4)], [20, torsoY(147)], [36, 0]], c.skin).line([[0, torsoY(144.8)], [20, torsoY(146.4)], [38, 0]], 4, dark(tee, 0.15));
    b.line(edge, 6, dark(cloth, 0.6)).line(edge.map(([x, v]) => [x + 3.5, v] as const), 1.4, light(cloth, 0.45), 0.6);
    b.done();
    const a = onArm(ctx, 49, 35);
    a.box(0, 0, a.w, armY(49), cloth).strokes(cloth, 260, 20, 1.5, [0, 0, a.w, armY(49)]);
    for (const [at, k] of [[19, 0.4], [23, 0.55], [27, 0.6], [30.5, 0.6], [33.5, 0.55], [39, 0.4]] as const) a.fold([4, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 4, armY(at - 1)], 6, k);
    ribs(a, 0, armY(44.6), a.w, armY(48.6) - armY(44.6), cloth);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.robe': (ctx, c) => {
    const [cloth, band] = [c.outfitPrimary, c.outfitSecondary];
    const b = onTorso(ctx, 86, 2);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 320, 22, 1.4).shade([[0, 0.14], [0.4, 0], [0.95, -0.28]]);
    b.spot(128, torsoY(126), 26, 74, '#170f1e', 0.5).fold([112, torsoY(134)], [84, torsoY(124)], [52, torsoY(113)], 7, 0.45).fold([150, torsoY(132)], [164, torsoY(120)], [200, torsoY(111)], 7, 0.4);
    // The front crosses below a V of skin, edged with a wide band.
    const edge = torsoLine([0, 126], [16, 133], [34, 141], [52, 150]);
    b.shape([...edge, [0, 0]], c.skin).shape([...edge, [0, 0]], 'rgba(60,20,30,0.14)').spot(0, torsoY(129), 9, 22, '#4a1a28', 0.4);
    const outer = torsoLine([0, 116], [24, 128], [46, 139], [70, 150]);
    b.shape([...edge, ...outer.slice().reverse()], band).line(edge, 2, dark(band, 0.6), 0.9).line(outer, 2.4, dark(cloth, 0.75), 0.9).line(torsoLine([0, 121], [20, 130.5], [40, 140], [61, 150]), 1.4, dark(band, 0.45), 0.6);
    // Sash, tied in front.
    const [t, u] = [torsoY(110), torsoY(101)];
    b.box(0, t, w, u - t, band).strokes(band, 70, 20, 0.1, [0, t, w, u - t]).shade([[0, 0.12], [0.6, -0.05], [1, -0.35]], false, [0, t, w, u - t]);
    for (const y of [t, u]) b.line([[0, y], [w, y]], 2.4, dark(cloth, 0.75), 0.9);
    b.fold([0, t + 12], [70, t + 17], [w, t + 10], 4, 0.4).box(0, t + 2, 11, u - t - 4, dark(band, 0.16)).line([[11, t + 2], [11, u - 2]], 2, dark(band, 0.6), 0.9);
    b.line([[0, u], [9, h]], 2, dark(cloth, 0.75), 0.9).line([[0, h - 2], [w, h - 2]], 2.4, dark(cloth, 0.7));
    b.done();
    const a = onArm(ctx, 51, 4);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 260, 20, 1.5);
    for (const [at, k] of [[12, 0.35], [21, 0.45], [28, 0.5], [35, 0.45], [40, 0.35]] as const) a.fold([8, armY(at)], [a.w / 2, armY(at + 3)], [a.w - 8, armY(at - 1)], 7, k);
    a.box(0, armY(45), a.w, a.h, band).line([[0, armY(45)], [a.w, armY(45)]], 2, dark(cloth, 0.7), 0.9);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.laced': (ctx, c) => {
    const b = onTorso(ctx, 104, 2);
    const cloth = c.outfitPrimary;
    const { w } = b;
    // Jacket.
    b.box(0, 0, w, torsoY(119), cloth).strokes(cloth, 260, 22, 1.4, [0, 0, w, torsoY(119)]);
    b.shade([[0, 0.16], [0.35, 0.05], [0.52, -0.1], [0.7, 0], [1, -0.35]], false, [0, 0, w, torsoY(119)]);
    b.spot(44, torsoY(129), 34, 22, '#fff0d2', 0.24).spot(44, torsoY(121), 46, 11, '#170f1e', 0.5); // chest, and the shadow below it
    b.spot(128, torsoY(130), 26, 60, '#170f1e', 0.55); // under the arm
    b.fold([84, torsoY(136)], [66, torsoY(128)], [30, torsoY(121)], 7).fold([112, torsoY(130)], [92, torsoY(124)], [70, torsoY(119)], 6).fold([150, torsoY(134)], [158, torsoY(126)], [176, torsoY(119)], 7, 0.4).fold([236, torsoY(137)], [216, torsoY(128)], [200, torsoY(119)], 7, 0.4);
    b.line([[226, 0], [232, torsoY(119)]], 1.6, dark(cloth, 0.7), 0.8).line([[228, 0], [234, torsoY(119)]], 1, light(cloth, 0.5), 0.35);
    // Open neck: skin, linen, then the jacket's border.
    const neckline = [[0, torsoY(126)], [22, torsoY(132)], [48, torsoY(140)], [70, torsoY(149)]] as const;
    b.shape([[0, 0], ...neckline.slice().reverse(), [0, torsoY(126)]], c.skin);
    b.shape([[0, 0], ...neckline.slice().reverse(), [0, torsoY(126)]], 'rgba(60,20,30,0.18)');
    b.spot(0, torsoY(128), 9, 26, '#4a1a28', 0.5).spot(24, torsoY(137), 18, 12, light(c.skin, 0.5), 0.4).line([[4, torsoY(143.5)], [48, torsoY(145)]], 4, light(c.skin, 0.5), 0.4);
    const linen = mix(c.outfitSecondary, '#efe6d2', 0.6);
    b.line([[0, torsoY(128.6)], [24, torsoY(133.6)], [52, torsoY(142)], [72, torsoY(150)]], 9, dark(linen, 0.35)).line([[0, torsoY(129)], [24, torsoY(134)], [50, torsoY(142)], [70, torsoY(150)]], 6, linen);
    for (let i = 0; i < 7; i++) b.line([[6 + i * 8, torsoY(129.4 + i * 1.9)], [9 + i * 8, torsoY(131.6 + i * 1.9)]], 1.2, dark(linen, 0.5), 0.6);
    b.trim([[0, torsoY(125)], [24, torsoY(130.6)], [54, torsoY(139.4)], [78, torsoY(149)]], 9, c.outfitSecondary, 13);
    // Corset belt.
    const leather = c.straps;
    const [t, u] = [torsoY(119.5), torsoY(106)];
    b.box(0, t, w, u - t, leather).strokes(leather, 150, 12, 0.2, [0, t, w, u - t], 0.3);
    b.shade([[0, 0.3], [0.2, 0.08], [0.6, -0.1], [1, -0.45]], false, [0, t, w, u - t]);
    for (const x of [52, 100, 150, 204]) b.line([[x, t], [x + 2, u]], 1.8, dark(leather, 0.75), 0.9).line([[x + 2.4, t], [x + 4.4, u]], 1.2, light(leather, 0.4), 0.45);
    b.box(0, t, 15, u - t, dark(leather, 0.65)).lacing(3, 17, t + 7, u - 7, 4, mix(c.accent, '#efe6d2', 0.25));
    b.trim([[0, t], [w, t]], 4.5, c.outfitSecondary).trim([[0, u], [w, u]], 4.5, c.outfitSecondary);
    b.done();
    const a = onArm(ctx, 15, 4);
    const { w: around } = a;
    // Puffed sleeve.
    const sleeve = c.outfitPrimary;
    a.box(0, 0, around, armY(15), sleeve).strokes(sleeve, 150, 20, 1.5, [0, 0, around, armY(15)]);
    for (let i = 0; i < 8; i++) {
      const x = 6 + i * 16;
      a.fold([x, armY(-3)], [x + 5, armY(5)], [x + 1, armY(14)], 6 + (i % 3) * 2, 0.5);
    }
    a.shade([[0, 0], [0.6, 0.1], [1, -0.4]], false, [0, 0, around, armY(14)]);
    a.trim([[0, armY(13.6)], [around, armY(13.6)]], 9, c.outfitSecondary, 14);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.plates': (ctx, c, o) => {
    const [steel, light0] = [c.outfitPrimary, c.outfitSecondary];
    const under = dark(steel, 0.5);
    const b = onTorso(ctx, 82, 60);
    const { w, h } = b;
    // Breastplate and backplate, with a ridge down the front and riveted edges.
    b.box(0, 0, w, h, steel).strokes(steel, 160, 26, 1.5, undefined, 0.2).shade([[0, 0.34], [0.1, 0.12], [0.42, -0.06], [0.52, -0.42], [0.62, -0.1], [1, -0.3]]);
    b.spot(40, torsoY(131), 34, 26, '#dfe8f2', 0.34).spot(30, torsoY(116), 22, 12, '#170f1e', 0.3).spot(188, torsoY(130), 34, 26, '#dfe8f2', 0.16);
    b.line([[1.5, torsoY(141)], [1.5, torsoY(106)]], 3, light(steel, 0.5), 0.7).line([[126, torsoY(140)], [128, torsoY(105)]], 5, dark(steel, 0.8), 0.9);
    b.line(torsoLine([0, 109], [60, 111], [126, 110], [190, 111], [w, 109]), 2.2, dark(steel, 0.75), 0.9).line(torsoLine([0, 110.2], [60, 112.2], [126, 111.2], [190, 112.2], [w, 110.2]), 1.4, light(steel, 0.5), 0.6);
    // Gorget over the collarbones.
    const edge = torsoLine([0, 139], [40, 139.5], [84, 143], [126, 146], [170, 143], [214, 140], [w, 139]);
    b.shape([[0, 0], ...edge, [w, 0]], light0).line(edge, 3.4, dark(light0, 0.65), 0.95).line(edge.map(([x, y]) => [x, y - 4] as const), 1.4, light(light0, 0.5), 0.7);
    // Belt, then two plates over the hips.
    const [t, u] = [torsoY(104.6), torsoY(99.6)];
    b.box(0, t, w, u - t, light0).shade([[0, 0.1], [1, -0.35]], true, [0, t, w, u - t]);
    for (const y of [t, u]) b.line([[0, y], [w, y]], 2.2, dark(light0, 0.75), 0.9);
    b.box(0, t + 1, 9, u - t - 2, light(light0, 0.3)).line([[9, t], [9, u]], 1.8, dark(light0, 0.75), 0.9);
    b.done();
    const a = onArm(ctx, 49, 61);
    a.box(0, 0, a.w, a.h, under).strokes(under, 200, 18, 1.5);
    for (const [at, k] of [[20, 0.4], [24, 0.5], [28, 0.45]] as const) a.fold([4, armY(at)], [a.w / 2, armY(at + 2)], [a.w - 4, armY(at - 1)], 6, k);
    // Three shoulder plates, each under the one above, and a bracer.
    const { shoulders, arms } = o.top!.plates!;
    for (const [from, to] of [[-5, 4.4], [4.4, 10], [10, 15.4], [31.6, 48.6]] as const) {
      if (!(to < 20 ? shoulders : arms)) continue;
      const [y0, y1] = [armY(from), armY(to)];
      a.box(0, y0, a.w, y1 - y0, light0).shade([[0, to > 5 && to < 20 ? -0.3 : 0.05], [0.35, 0.16], [1, -0.28]], false, [0, y0, a.w, y1 - y0]);
      a.line([[0, y1], [a.w, y1]], 3, dark(light0, 0.8), 0.95).line([[0, y1 - 3.4], [a.w, y1 - 3.4]], 1.3, light(light0, 0.5), 0.7);
    }
    if (arms) a.line([[0, armY(31.6)], [a.w, armY(31.6)]], 2.6, dark(light0, 0.75), 0.95).line([[0, armY(34)], [a.w, armY(34)]], 1.8, dark(light0, 0.55), 0.8);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.padded': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 90, 42);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 220, 20, 0.1);
    // Stitched channels, each one a soft roll.
    const rolls = (p: Brush, from: number, to: number, step: number) => {
      for (let y = from; y < to; y += step) {
        p.shade([[0, -0.3], [0.3, 0.26], [0.6, 0], [1, -0.55]], false, [0, y, p.w, step]).line([[0, y], [p.w, y]], 1.8, dark(cloth, 0.75), 0.85);
        for (let x = 6; x < p.w; x += 13 + p.random() * 9) p.line([[x, y + 1], [x + (p.random() - 0.5) * 8, y + step * 0.45]], 1.6, dark(cloth, 0.6), 0.5);
      }
    };
    rolls(b, torsoY(146), torsoY(93), 21);
    // Front seam and pockets.
    b.box(0, 0, 8, h, dark(cloth, 0.45)).box(0, 0, 3, h, dark(cloth, 0.7)).line([[8.5, 0], [8.5, h]], 1.2, light(cloth, 0.4), 0.6);
    b.line([[40, torsoY(110)], [58, torsoY(98)]], 5, dark(cloth, 0.75)).line([[42, torsoY(110)], [60, torsoY(98)]], 1.6, light(cloth, 0.3));
    b.spot(128, torsoY(122), 24, 84, '#170f1e', 0.5);
    ribs(b, 0, torsoY(93.4), w, 30, cloth);
    b.done();
    const a = onArm(ctx, 50, 43);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 160, 18, 0.1);
    rolls(a, armY(1), armY(46), 22);
    // Pads on the shoulders, quilted too.
    const pad = c.outfitSecondary;
    a.box(0, 0, a.w, armY(17), pad).strokes(pad, 60, 14, 0.1, [0, 0, a.w, armY(17)]);
    for (const at of [1, 6, 11.5]) a.shade([[0, -0.12], [0.3, 0.14], [1, -0.3]], false, [0, armY(at), a.w, armY(at + 5.4) - armY(at)]).line([[0, armY(at)], [a.w, armY(at)]], 1.6, dark(pad, 0.5), 0.7);
    a.line([[0, armY(17)], [a.w, armY(17)]], 2.6, dark(pad, 0.75));
    ribs(a, 0, armY(46.4), a.w, 40, cloth);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.field': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 85, 44);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 340, 20, 1.4).shade([[0, 0.14], [0.4, 0], [0.95, -0.28]]);
    b.spot(128, torsoY(126), 26, 74, '#170f1e', 0.5).fold([116, torsoY(116)], [92, torsoY(108)], [64, torsoY(105)], 7, 0.45).fold([150, torsoY(132)], [164, torsoY(120)], [200, torsoY(110)], 7, 0.4).fold([140, torsoY(112)], [176, torsoY(106)], [220, torsoY(104)], 7, 0.4);
    // Buttoned front.
    b.box(0, 0, 10, h, light(cloth, 0.08)).line([[10, 0], [10, h]], 2, dark(cloth, 0.7), 0.9);
    for (const cm of [140, 131, 122, 113, 95]) b.spot(3, torsoY(cm), 3.4, 3.4, dark(c.straps, 0.4), 1).spot(2.4, torsoY(cm) - 0.8, 1.6, 1.6, '#fff0d2', 0.7);
    // Flapped pockets on the chest and below the belt.
    for (const [x, cm, wide, tall] of [[24, 133, 44, 36], [22, 100, 56, 42]] as const) {
      const y = torsoY(cm);
      b.box(x, y, wide, tall, light(cloth, 0.06)).line([[x, y], [x, y + tall], [x + wide, y + tall], [x + wide, y]], 1.8, dark(cloth, 0.65), 0.9);
      b.shape([[x - 2, y - 3], [x + wide + 2, y - 3], [x + wide + 1, y + 9], [x + wide / 2, y + 14], [x - 1, y + 9]], light(cloth, 0.14)).line([[x - 1, y + 9], [x + wide / 2, y + 14], [x + wide + 1, y + 9]], 2, dark(cloth, 0.75), 0.9).spot(x + wide / 2, y + 9, 2.6, 2.6, dark(c.straps, 0.3), 1);
    }
    // Belt and yoke.
    b.box(0, torsoY(107.6), w, torsoY(103) - torsoY(107.6), c.outfitSecondary).line([[0, torsoY(107.6)], [w, torsoY(107.6)]], 1.6, dark(cloth, 0.8)).line([[0, torsoY(103)], [w, torsoY(103)]], 2, dark(cloth, 0.8));
    b.box(0, torsoY(108.2), 13, 20, dark(c.straps, 0.4)).box(0, torsoY(107), 9, 12, light(c.outfitSecondary, 0.35));
    b.line([[62, torsoY(141)], [128, torsoY(138)], [w, torsoY(137)]], 2, dark(cloth, 0.65), 0.8).line([[0, torsoY(87)], [w, torsoY(87)]], 1.4, dark(cloth, 0.6), 0.8);
    b.done();
    const a = onArm(ctx, 49, 45);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 300, 18, 1.5);
    for (const [at, k] of [[6, 0.35], [20, 0.45], [24, 0.55], [28, 0.55], [32, 0.45], [42, 0.4]] as const) a.fold([8, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 8, armY(at - 1)], 6, k);
    a.box(a.w - 26, armY(7), 20, 24, c.outfitSecondary).box(a.w - 23, armY(7) + 3, 14, 18, c.accent).line([[a.w - 26, armY(7)], [a.w - 6, armY(7)], [a.w - 6, armY(7) + 24], [a.w - 26, armY(7) + 24], [a.w - 26, armY(7)]], 1.4, dark(cloth, 0.7));
    a.box(0, armY(45), a.w, a.h, light(cloth, 0.08)).line([[0, armY(45)], [a.w, armY(45)]], 2, dark(cloth, 0.7), 0.9);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.shirt': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 89, 50);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 280, 20, 1.4).shade([[0, 0.14], [0.4, 0], [0.95, -0.24]]);
    creases(b);
    // Buttoned front, a pocket and the yoke.
    b.box(0, 0, 9, h, light(cloth, 0.12)).line([[9, 0], [9, h]], 1.8, dark(cloth, 0.6), 0.85);
    for (const cm of [140, 131, 122, 113, 104, 95]) b.spot(3, torsoY(cm), 3, 3, dark(c.outfitSecondary, 0.2), 1);
    b.box(32, torsoY(133), 36, 34, light(cloth, 0.08)).line([[32, torsoY(133)], [32, torsoY(133) + 30], [50, torsoY(133) + 36], [68, torsoY(133) + 30], [68, torsoY(133)]], 1.6, dark(cloth, 0.55), 0.8).line([[32, torsoY(133)], [68, torsoY(133)]], 2.4, dark(cloth, 0.6), 0.85);
    b.line(torsoLine([62, 141], [128, 138], [w, 137]), 1.8, dark(cloth, 0.55), 0.8).line(torsoLine([0, 90.6], [w, 90.6]), 2, dark(cloth, 0.6), 0.85);
    b.done();
    shortSleeve(ctx, c, 16, cloth);
  },
  'top.sweater': (ctx, c, o) => {
    const { hem } = o.top!;
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, hem, 51);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 200, 14, 1.5);
    for (let x = 3; x < w; x += 7) b.line([[x, 0], [x, h]], 1.6, dark(cloth, 0.5), 0.35).line([[x + 2.4, 0], [x + 2.4, h]], 1.2, light(cloth, 0.5), 0.3);
    b.shade([[0, 0.14], [0.4, 0], [0.95, -0.28]]);
    creases(b);
    ribs(b, 0, torsoY(hem + 4), w, 40, cloth);
    b.done();
    const a = onArm(ctx, 50, 52);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 160, 14, 1.5);
    for (let x = 3; x < a.w; x += 7) a.line([[x, 0], [x, a.h]], 1.6, dark(cloth, 0.5), 0.35);
    for (const [at, k] of [[20, 0.2], [24, 0.28], [28, 0.24], [40, 0.16]] as const) a.fold([6, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 6, armY(at - 1)], 7, k);
    ribs(a, 0, armY(46), a.w, 40, cloth);
    a.shade(ROUND_ARM, true).done();
  },
  'top.hoodie': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 88, 53);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 300, 20, 1.4).shade([[0, 0.14], [0.35, 0.02], [0.95, -0.3]]);
    creases(b);
    // The pouch in front, and the cords.
    const pouch = torsoLine([0, 109], [34, 109], [58, 99], [58, 94], [0, 94]);
    b.shape(pouch, light(cloth, 0.07)).line(pouch.slice(0, 4), 2.4, dark(cloth, 0.65), 0.9).line(pouch.slice(1, 3).map(([x, y]) => [x - 4, y] as const), 1.2, light(cloth, 0.45), 0.6);
    b.line(torsoLine([13, 142], [15, 134], [13, 125]), 4.4, dark(cloth, 0.7)).line(torsoLine([13, 142], [15, 134], [13, 125]), 2.6, c.outfitSecondary);
    ribs(b, 0, torsoY(92.4), w, 40, cloth);
    b.done();
    const a = onArm(ctx, 50, 54);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 240, 18, 1.5);
    for (const [at, k] of [[19, 0.4], [23, 0.55], [27, 0.6], [31, 0.5], [42, 0.4]] as const) a.fold([4, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 4, armY(at - 1)], 6, k);
    ribs(a, 0, armY(46), a.w, 40, cloth);
    a.shade(ROUND_ARM, true).done();
  },
  'top.tank': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 91, 55);
    const { w, h } = b;
    const neck = torsoLine([0, 136], [20, 137.5], [36, 142], [46, 150]);
    const arm = torsoLine([84, 150], [84, 142], [96, 134], [128, 128], [164, 133], [176, 142], [178, 150]);
    const back = torsoLine([206, 150], [222, 143], [w, 141]);
    within(b, [...neck, ...arm, ...back, [w, h], [0, h]], () => {
      b.box(0, 0, w, h, cloth).strokes(cloth, 280, 20, 1.4).shade([[0, 0.14], [0.4, 0], [0.9, -0.22]]);
      creases(b);
      b.shape(torsoLine([0, 121], [15, 115], [0, 109]), c.outfitSecondary);
      b.line(torsoLine([0, 93], [w, 93]), 1.4, dark(cloth, 0.55), 0.8);
    });
    for (const line of [neck, arm, back]) b.line(line, 5, dark(cloth, 0.3)).line(line, 2.6, light(cloth, 0.25));
    b.done();
  },
  'top.openShirt': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 87, 56);
    const { w, h } = b;
    const edge = torsoLine([26, 87], [20, 104], [18, 118], [24, 134], [42, 150]);
    b.line(edge.map(([x, y]) => [x - 5, y]), 12, '#3a1a24', 0.22);
    within(b, [...edge, [w, 0], [w, h], [26, h]], () => {
      b.box(0, 0, w, h, cloth).strokes(cloth, 280, 20, 1.4).shade([[0, 0.14], [0.4, 0], [0.95, -0.26]]);
      creases(b);
      leaves(b, c.outfitSecondary, [[52, 138], [92, 128], [50, 116], [88, 104], [46, 97], [150, 134], [196, 126], [236, 136], [168, 112], [218, 106], [150, 96], [240, 94]]);
      b.line(torsoLine([0, 88.6], [w, 88.6]), 1.8, dark(cloth, 0.6), 0.8);
    });
    b.line(edge.map(([x, y]) => [x + 3, y]), 8, light(cloth, 0.14)).line(edge.map(([x, y]) => [x + 8, y]), 1.6, dark(cloth, 0.6), 0.85).line(edge, 1.6, dark(cloth, 0.7), 0.9);
    b.box(0, 0, w, 5, light(cloth, 0.14));
    b.done();
    shortSleeve(ctx, c, 17, cloth, true);
  },
  'top.tied': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 111, 57);
    const { w, h } = b;
    const edge = torsoLine([0, 119], [16, 126], [32, 138], [46, 150]);
    within(b, [...edge, [w, 0], [w, torsoY(113)], ...torsoLine([60, 113], [0, 113.6])], () => {
      b.box(0, 0, w, h, cloth).strokes(cloth, 200, 18, 1.4).shade([[0, 0.14], [0.45, 0], [0.9, -0.2]], false, [0, 0, w, torsoY(113)]);
      b.spot(46, torsoY(130), 40, 24, '#fff0d2', 0.18).spot(48, torsoY(119), 40, 9, '#170f1e', 0.24).spot(128, torsoY(128), 24, 60, '#170f1e', 0.4);
      // Everything pulls toward the knot.
      for (const [x, cm] of [[70, 126], [92, 121], [100, 116]] as const) b.fold([x, torsoY(cm)], [x * 0.55, torsoY(cm - 2)], [6, torsoY(116.4)], 6, 0.45);
      b.fold([150, torsoY(134)], [164, torsoY(124)], [196, torsoY(115)], 7, 0.35);
      b.line(torsoLine([40, 114.4], [w, 114.4]), 1.6, dark(cloth, 0.5), 0.8);
    });
    b.line(edge.map(([x, y]) => [x + 3, y]), 7, light(cloth, 0.14)).line(edge.map(([x, y]) => [x + 7, y]), 1.5, dark(cloth, 0.5), 0.8).line(edge, 1.6, dark(cloth, 0.6), 0.9);
    b.shape(torsoLine([0, 119.4], [8, 118.4], [8, 113.4], [0, 112.6]), light(cloth, 0.08)).line(torsoLine([0, 119.4], [8, 118.4], [8, 113.4], [0, 112.6]), 1.6, dark(cloth, 0.6), 0.9);
    b.done();
    shortSleeve(ctx, c, 14, cloth);
    // The ends hang on the belly.
    const t = new Brush(ctx, BODY.torso, 58);
    const end = torsoLine([1, 114], [7, 114], [18, 105.5], [9, 104]);
    t.shape(end.map(([x, y]) => [x + 2, y + 3]), 'rgba(58,26,36,0.3)').shape(end, cloth).line([...end, end[0]!], 1.6, dark(cloth, 0.6), 0.9);
    t.done();
  },
  'top.bikini': (ctx, c) => {
    const cloth = c.outfitPrimary;
    const b = onTorso(ctx, 100, 59);
    const { w } = b;
    const cup = torsoLine([3, 122], [6, 126], [26, 134], [44, 140.5], [58, 135], [78, 127], [92, 122]);
    b.line(torsoLine([44, 140], [38, 145], [34, 150]), 4.6, '#3a1a24', 0.35).line(torsoLine([44, 140], [38, 145], [34, 150]), 3, c.outfitSecondary);
    b.line(torsoLine([0, 119.6], [w, 119.6]), 4, '#3a1a24', 0.3);
    within(b, cup, () => {
      b.box(0, 0, w, b.h, cloth).strokes(cloth, 60, 12, 1.2, [0, torsoY(141), 96, torsoY(121) - torsoY(141)]);
      b.spot(42, torsoY(131), 30, 18, '#fff0d2', 0.24).spot(44, torsoY(123.4), 44, 8, '#170f1e', 0.3);
    });
    b.line([...cup, cup[0]!], 2, dark(cloth, 0.45), 0.9);
    b.line(torsoLine([0, 121.4], [w, 121.4]), 8, dark(cloth, 0.12)).line(torsoLine([0, 122.2], [w, 122.2]), 1.4, light(cloth, 0.4), 0.6);
    b.spot(w, torsoY(121.4), 7, 7, dark(cloth, 0.3), 1);
    b.done();
  },
  'top.swimsuit': (ctx, c) => {
    const cloth = c.outfitPrimary;
    briefs(ctx, cloth, 110);
    const b = onTorso(ctx, 100, 60);
    const { w, h } = b;
    const front = torsoLine([0, 134], [22, 136], [36, 142], [42, 150]);
    const back = torsoLine([62, 150], [66, 141], [90, 131], [128, 127], [180, 122], [226, 112], [w, 110]);
    within(b, [...front, ...back, [w, h], [0, h]], () => {
      b.box(0, 0, w, h, cloth).strokes(cloth, 180, 14, 1.4).shade([[0, 0.1], [0.4, 0], [1, -0.1]], false, [0, 0, w, torsoY(100)]);
      b.spot(44, torsoY(130), 34, 20, '#fff0d2', 0.22).spot(44, torsoY(120), 46, 10, '#170f1e', 0.24).spot(128, torsoY(116), 22, 60, '#170f1e', 0.3);
    });
    for (const line of [front, back]) b.line(line, 4.6, dark(cloth, 0.45), 0.9).line(line, 2.4, c.outfitSecondary);
    b.done();
  },
  'top.camisole': (ctx, c) => {
    const front = torsoLine([0, 130], [14, 134], [30, 142], [38, 150]);
    const arm = torsoLine([78, 150], [82, 142], [96, 133], [128, 128], [164, 133], [180, 142], [184, 150]);
    const back = torsoLine([208, 150], [226, 141], [256, 139]);
    bodice(ctx, c, [front, arm, back], [...front, ...arm, ...back], 73);
  },
  'top.halter': (ctx, c) => {
    // Straps from the chest to the neck, cut low at the back.
    const front = torsoLine([0, 136], [30, 136], [38, 150]);
    const arm = torsoLine([54, 150], [52, 137], [84, 133], [128, 129], [256, 128]);
    bodice(ctx, c, [front, arm], [...front, ...arm], 74);
    const b = onTorso(ctx, 96, 75);
    b.line(torsoLine([0, 133], [50, 133.4], [84, 130], [128, 126.4]), 1.5, dark(c.outfitPrimary, 0.5), 0.8).done();
  },
  'top.suit': (ctx, c) => {
    const cloth = c.outfitPrimary;
    tailored(ctx, c, { hem: 85, close: 115, lapel: light(cloth, 0.1), notch: true, trim: dark(cloth, 0.45) });
    const b = onTorso(ctx, 85, 77);
    b.shape(torsoLine([0, 147], [6, 147], [4, 142.6], [9, 121], [0, 114]), c.accent).line(torsoLine([6, 147], [4, 142.6], [9, 121], [0, 114]), 1.6, dark(c.accent, 0.5), 0.9).line(torsoLine([0, 142.6], [4, 142.6]), 1.8, dark(c.accent, 0.6), 0.9);
    b.done();
  },
  'top.coat': (ctx, c) => {
    const [cloth, knit] = [c.outfitPrimary, c.outfitSecondary];
    const leather = light(knit, 0.12);
    const b = onTorso(ctx, 98, 91);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 300, 20, 1.4).shade([[0, 0.14], [0.4, 0], [0.95, -0.28]]);
    creases(b);
    // The turtleneck in the opening.
    const edge = torsoLine([36, 150], [30, 138], [22, 118], [20, 98]);
    b.shape([[0, 0], ...edge, [0, h]], knit);
    for (let x = 3; x < 34; x += 5) b.line(torsoLine([x, 150], [x * 0.7, 98]), 1.3, x % 10 === 3 ? dark(knit, 0.5) : light(knit, 0.14), 0.8);
    b.line(edge, 5, dark(cloth, 0.75), 0.8);
    const lapel = torsoLine([37, 150], [50, 147], [60, 145], [44, 126], [23, 108], [28, 130]);
    b.shape(lapel, leather).line([...lapel, lapel[0]!], 1.8, dark(leather, 0.6), 0.95).line(torsoLine([53, 143], [41, 127]), 1.6, light(leather, 0.3), 0.6);
    for (const cm of [113, 106]) b.spot(38, torsoY(cm), 3.4, 3.4, dark(c.accent, 0.5), 1).spot(37.4, torsoY(cm + 0.3), 2.4, 2.4, light(c.accent, 0.15), 1);
    // The belt goes round the back.
    b.box(44, torsoY(102.4), w, 14, leather).line(torsoLine([44, 102.4], [w, 102.4]), 1.8, dark(leather, 0.7), 0.95).line(torsoLine([44, 99], [w, 99]), 1.8, dark(leather, 0.7), 0.95);
    b.line(torsoLine([w - 1, 146], [w - 1, 103]), 1.6, dark(cloth, 0.65), 0.8).done();
    const a = onArm(ctx, 50, 92);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 240, 20, 1.5);
    for (const [at, k] of [[8, 0.3], [21, 0.45], [25, 0.55], [29, 0.45], [40, 0.35]] as const) a.fold([6, armY(at)], [a.w / 2, armY(at + 2)], [a.w - 8, armY(at - 1)], 6, k);
    a.box(0, armY(45.6), a.w, 40, leather).line([[0, armY(45.6)], [a.w, armY(45.6)]], 2.2, dark(leather, 0.7), 0.95);
    a.shade(ROUND_ARM, true).done();
  },
  'top.tuxedo': (ctx, c) => {
    tailored(ctx, c, { hem: 91, close: 112, lapel: c.accent, notch: false, trim: c.accent });
    const b = onTorso(ctx, 91, 78);
    for (const cm of [138, 131, 124, 117.5]) b.spot(1, torsoY(cm), 2.4, 2.4, c.accent, 1);
    b.shape(torsoLine([0, 146.4], [4, 145.6], [15, 148.4], [15, 142], [4, 144.4], [0, 143.6]), c.accent).line(torsoLine([4, 145.6], [15, 148.4], [15, 142], [4, 144.4]), 1.4, light(c.accent, 0.3), 0.7);
    b.done();
  },
  'top.vest': (ctx, c) => {
    const [cloth, linen] = [c.outfitPrimary, c.outfitSecondary];
    const b = onTorso(ctx, 88, 85);
    const { w, h } = b;
    b.box(0, 0, w, h, cloth).strokes(cloth, 420, 7, 0.2, undefined, 0.2).strokes(cloth, 420, 7, 1.5, undefined, 0.2);
    b.shade([[0, 0.14], [0.45, 0], [0.7, -0.12], [1, -0.32]]);
    creases(b);
    // The shirt in the neck, open at the throat.
    const edge = torsoLine([0, 122], [14, 131], [34, 141], [54, 150]);
    const throat = torsoLine([0, 135], [7, 139], [18, 150]);
    b.line(edge.map(([x, y]) => [x + 4, y]), 5, dark(cloth, 0.6), 0.7);
    within(b, [...edge, [0, 0]], () => {
      b.box(0, 0, w, torsoY(121), linen).strokes(linen, 60, 14, 1.3, [0, 0, 60, torsoY(121)]).fold([34, torsoY(146)], [20, torsoY(138)], [6, torsoY(128)], 5, 0.45);
      b.shape([...throat, [0, 0]], c.skin).shape([...throat, [0, 0]], 'rgba(60,20,40,0.25)').line(throat, 2.6, dark(linen, 0.55), 0.9).line(torsoLine([0, 135], [0, 122]), 2.4, dark(linen, 0.6), 0.9);
    });
    b.line(edge, 2.4, dark(cloth, 0.75), 0.95);
    // Mended by hand under the arm.
    for (const [x, cm] of [[100, 126], [104, 122], [99, 118]] as const) b.line(torsoLine([x - 5, cm + 1.3], [x + 5, cm - 1.3]), 1.6, dark(cloth, 0.85)).line(torsoLine([x + 5, cm + 1.3], [x - 5, cm - 1.3]), 1.6, dark(cloth, 0.85));
    b.line(torsoLine([0, 90], [w, 90]), 1.6, dark(cloth, 0.6), 0.8).line(torsoLine([0, 88.4], [w, 88.4]), 2.4, dark(cloth, 0.75));
    b.done();
    const a = onArm(ctx, 50, 86);
    a.box(0, 0, a.w, a.h, linen).strokes(linen, 200, 20, 1.5);
    // Loose folds, most of them at the elbow: from x0 to x1 across the sleeve.
    for (const [at, x0, x1, drop, k] of [[6, 10, 62, 5, 0.3], [11, 70, 122, 4, 0.28], [17, 20, 88, 4, 0.34], [23, 4, 58, 2.6, 0.42], [25, 60, 124, -2.4, 0.4], [30, 26, 92, -4, 0.32], [36, 66, 120, -4, 0.3], [40, 8, 60, -3, 0.34]] as const) a.fold([x0, armY(at)], [(x0 + x1) / 2, armY(at + 1.6 + drop / 2)], [x1, armY(at + drop)], 8, k);
    for (let x = 6; x < a.w; x += 13) a.fold([x, armY(47.4)], [x + 2, armY(44)], [x - 2, armY(40)], 4, 0.4);
    a.box(0, armY(47.6), a.w, 20, light(linen, 0.1)).line([[0, armY(47.6)], [a.w, armY(47.6)]], 2.2, dark(linen, 0.65), 0.9);
    // Up to the armhole.
    a.box(0, 0, a.w, armY(1), cloth).strokes(cloth, 60, 7, 0.4, [0, 0, a.w, armY(1)], 0.25).line([[0, armY(1)], [a.w, armY(1)]], 3, dark(cloth, 0.75));
    a.shade(ROUND_ARM, true).done();
  },
  'top.cardigan': cardigan,
  'top.none': () => {},
};

/** The top of a dress: cloth inside `outline`, bound along `edges`. */
function bodice(ctx: CanvasRenderingContext2D, c: PsxColors, edges: readonly Points[], outline: Points, seed: number): void {
  const cloth = c.outfitPrimary;
  const b = onTorso(ctx, 96, seed);
  const { w, h } = b;
  within(b, [...outline, [w, h], [0, h]], () => {
    b.box(0, 0, w, h, cloth).strokes(cloth, 240, 18, 1.4).shade([[0, 0.14], [0.45, 0], [0.95, -0.2]]);
    creases(b);
    b.line(torsoLine([62, 129], [58, 116], [64, 97]), 1.4, dark(cloth, 0.5), 0.6).line(torsoLine([0, 97], [w, 97]), 1.4, dark(cloth, 0.55), 0.8);
  });
  for (const line of edges) b.line(line, 4.4, dark(cloth, 0.35)).line(line, 2.2, light(cloth, 0.25));
  b.done();
}

/** A jacket buttoned at `close` over a shirt. The front of the body is at the left edge. */
function tailored(ctx: CanvasRenderingContext2D, c: PsxColors, o: { hem: number; close: number; lapel: string; notch: boolean; trim: string }): void {
  const cloth = c.outfitPrimary;
  const b = onTorso(ctx, o.hem, 76);
  const { w, h } = b;
  b.box(0, 0, w, h, cloth).strokes(cloth, 260, 20, 1.4).shade([[0, 0.12], [0.4, 0], [0.95, -0.24]]);
  creases(b);
  const opening = torsoLine([0, 150], [30, 150], [24, 138], [0, o.close]);
  b.shape(opening, c.outfitSecondary).line(torsoLine([2, 146], [2, o.close + 2]), 1.4, dark(c.outfitSecondary, 0.35), 0.7);
  // Shirt collar, then the lapel folded back over the chest.
  b.shape(torsoLine([4, 147], [26, 150], [24, 143], [12, 141]), light(c.outfitSecondary, 0.4)).line(torsoLine([4, 147], [12, 141], [24, 143]), 1.4, dark(c.outfitSecondary, 0.45), 0.8);
  const lapel = o.notch ? torsoLine([28, 150], [42, 147], [46, 141], [38, 140], [48, 136], [0, o.close], [23, 137]) : torsoLine([28, 150], [42, 147], [47, 138], [0, o.close - 0.5], [23, 137]);
  b.shape(lapel, o.lapel).line([...lapel, lapel[0]!], 1.6, dark(o.lapel, 0.6), 0.9);
  b.line(torsoLine([0, o.close], [0, o.hem]), 3, dark(cloth, 0.65), 0.9);
  for (const cm of o.notch ? [o.close - 1.5, o.close - 9] : [o.close - 1.5]) b.spot(4, torsoY(cm), 3.2, 3.2, dark(o.trim, 0.3), 1);
  b.line(torsoLine([40, 102], [76, 103]), 5, o.trim, 0.95).line(torsoLine([52, 131], [70, 132]), 4, o.trim, 0.95);
  b.line(torsoLine([w, 146], [w, o.hem]), 2.4, dark(cloth, 0.6), 0.8).line(torsoLine([0, o.hem + 1.4], [w, o.hem + 1.4]), 1.4, dark(cloth, 0.55), 0.8).done();
  const a = onArm(ctx, 49, 79);
  a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 220, 18, 1.5);
  for (const [at, k] of [[19, 0.3], [24, 0.45], [28, 0.4], [40, 0.22]] as const) a.fold([6, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 6, armY(at - 1)], 7, k);
  a.box(0, armY(47.4), a.w, 40, c.outfitSecondary).line([[0, armY(47.4)], [a.w, armY(47.4)]], 2, dark(cloth, 0.65), 0.9);
  a.shade(ROUND_ARM, true).done();
}

/** A print of small leaves. */
function leaves(b: Brush, color: string, at: Points): void {
  for (const [x, cm] of at) for (const [dx, dy] of [[0, -9], [8, -3], [-8, -3], [5, 6], [-5, 6]] as const) b.line([[x, torsoY(cm)], [x + dx, torsoY(cm) + dy]], 3, color, 0.85);
}

function shortSleeve(ctx: CanvasRenderingContext2D, c: PsxColors, cuff: number, cloth: string, print = false): void {
  const a = onArm(ctx, cuff, 61);
  a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 160, 18, 1.5, [0, 0, a.w, armY(cuff)]);
  if (print) for (const [x, at] of [[20, 4], [62, 9], [104, 3], [24, 13], [98, 13]] as const) for (const [dx, dy] of [[0, -9], [8, -3], [-8, -3], [5, 6], [-5, 6]] as const) a.line([[x, armY(at)], [x + dx, armY(at) + dy]], 3, c.outfitSecondary, 0.85);
  for (const at of [2, 6, 10]) a.fold([18, armY(at)], [a.w / 2, armY(at + 2)], [a.w - 18, armY(at - 1)], 6, 0.22);
  a.line([[0, armY(cuff - 2.2)], [a.w, armY(cuff - 2.2)]], 1.5, dark(cloth, 0.55), 0.8).line([[0, armY(cuff - 0.3)], [a.w, armY(cuff - 0.3)]], 2.2, dark(cloth, 0.65), 0.9).shade(ROUND_ARM, true).done();
}

/** Swim briefs, up to `top` on the torso; the legs open toward the hip. */
function briefs(ctx: CanvasRenderingContext2D, cloth: string, top: number): void {
  const b = new Brush(ctx, BODY.torso, 62);
  const { w, h } = b;
  const open = torsoLine([0, 81], [52, 83], [96, 90], [128, 93], [160, 89], [206, 82], [w, 81]);
  within(b, [...torsoLine([w, top], [0, top]), ...open], () => {
    b.box(0, 0, w, h, cloth).strokes(cloth, 120, 12, 1.4, [0, torsoY(top), w, h]).shade([[0, 0.1], [0.5, 0], [1, -0.3]], false, [0, torsoY(top), w, h - torsoY(top)]);
  });
  b.line(open, 2, dark(cloth, 0.5), 0.9).done();
  const l = onLeg(ctx, 100, 78, 63);
  const edge = [[0, legY(86)], [l.w * 0.25, legY(93)], [l.w * 0.5, legY(84.5)], [l.w * 0.75, legY(81)], [l.w, legY(86)]] as const;
  within(l, [[l.w, 0], [0, 0], ...edge], () => l.box(0, 0, l.w, l.h, cloth).shade(ROUND_LEG, true));
  l.line(edge, 2, dark(cloth, 0.5), 0.9).done();
}

// ---------------------------------------------------------------- bottoms

/** The part of the torso between the waist and the legs. */
function hips(ctx: CanvasRenderingContext2D, color: string, straps: string | null): void {
  const b = new Brush(ctx, BODY.torso, 31, [torsoY(108), BODY.torso[3]]);
  b.box(0, 0, b.w, b.h, color).strokes(color, 160, 14, 1.5, [0, torsoY(108), b.w, b.h]).shade([[0, -0.5], [0.5, -0.12], [1, -0.3]], false, [0, torsoY(105), b.w, b.h - torsoY(105)]);
  if (straps) b.trim([[0, torsoY(104.4)], [b.w, torsoY(104.4)]], 9, straps).box(0, torsoY(104.4) - 6, 9, 12, light(straps, 0.6));
  b.line([[1, torsoY(101)], [1, torsoY(86)]], 2, dark(color, 0.7), 0.8);
  b.done();
}

/** What is seen of the legs when a skirt swings. */
function underSkirt(ctx: CanvasRenderingContext2D, c: PsxColors, cuff: number, shade = 0.4): void {
  hips(ctx, c.pants, null);
  const l = onLeg(ctx, 100, cuff, 64);
  l.box(0, 0, l.w, l.h, dark(c.pants, shade)).done();
}

const BOTTOMS: Record<string, Draw> = {
  'bottom.fitted': (ctx, c, o) => {
    hips(ctx, c.pants, null);
    const b = onLeg(ctx, 100, o.bottom!.cuff, 6);
    const { w } = b;
    b.box(0, 0, w, b.h, c.pants).strokes(c.pants, 320, 24, 1.55);
    // Knee, and creases above and behind it. The front is at both edges.
    for (const x of [0, w]) b.spot(x, legY(54), 17, 17, '#fff0d2', 0.28).spot(x, legY(74), 15, 50, '#fff0d2', 0.16);
    for (const [d, k] of [[62, 0.4], [57.5, 0.55], [53, 0.6], [49.5, 0.6]] as const) b.fold([w * 0.24, legY(d - 1)], [w / 2, legY(d + 2)], [w * 0.78, legY(d - 1.4)], 6, k);
    b.fold([w * 0.1, legY(82)], [w * 0.2, legY(76)], [w * 0.4, legY(72)], 7, 0.35).fold([w * 0.92, legY(84)], [w * 0.8, legY(76)], [w * 0.62, legY(73)], 7, 0.35);
    b.line([[w * 0.28, 0], [w * 0.27, legY(46)]], 1.6, dark(c.pants, 0.7), 0.7).line([[w * 0.28 + 2, 0], [w * 0.27 + 2, legY(46)]], 1, light(c.pants, 0.4), 0.4);
    b.shade([[0, -0.25], [0.35, -0.1], [0.9, 0], [1, -0.35]], false, [0, 0, w, legY(46.6)]);
    // A strap on the thigh goes with the coat.
    if (o.top?.tails) {
      b.trim([[0, legY(70)], [w, legY(70)]], 7, c.straps);
      b.box(w * 0.2, legY(70) - 6, 13, 12, dark(c.outfitSecondary, 0.6)).box(w * 0.2 + 2, legY(70) - 4, 9, 8, light(c.outfitSecondary, 0.3)).box(w * 0.2 + 5, legY(70) - 1.5, 4, 3, dark(c.straps, 0.6));
    }
    b.shade(ROUND_LEG, true);
    b.done();
  },
  'bottom.pants': (ctx, c) => {
    const jeans = c.pants;
    hips(ctx, jeans, c.straps);
    const l = onLeg(ctx, 100, 9, 32);
    l.box(0, 0, l.w, l.h, jeans).strokes(jeans, 420, 20, 1.55, undefined, 0.24);
    for (const x of [0, l.w]) l.spot(x, legY(68), 24, 78, '#dfe9ff', 0.3).spot(x, legY(50), 22, 24, '#dfe9ff', 0.3); // worn thighs and knees
    l.shade([[0, 0], [0.25, 0], [0.5, -0.34], [0.8, -0.3], [1, 0]], true);
    for (const x of [0.27, 0.77]) l.line([[l.w * x, 0], [l.w * x, l.h]], 1.8, dark(jeans, 0.7), 0.85).line([[l.w * x + 2.4, 0], [l.w * x + 2.4, l.h]], 1, mix(jeans, '#d9a860', 0.7), 0.6);
    l.fold([4, legY(85)], [24, legY(81)], [48, legY(80)], 6, 0.45).fold([l.w - 4, legY(84)], [l.w - 20, legY(79)], [l.w - 40, legY(77)], 6, 0.4);
    for (const [d, k] of [[58, 0.45], [54, 0.55], [49.5, 0.55], [45, 0.4]] as const) l.fold([l.w * 0.2, legY(d)], [l.w / 2, legY(d + 2)], [l.w * 0.82, legY(d - 1)], 6, k);
    for (const [d, k] of [[25, 0.4], [20, 0.55], [15.5, 0.6]] as const) l.fold([0, legY(d - 1.5)], [l.w * 0.3, legY(d + 2.5)], [l.w * 0.6, legY(d - 1)], 7, k).fold([l.w * 0.5, legY(d)], [l.w * 0.75, legY(d + 2)], [l.w, legY(d - 1.5)], 7, k);
    l.box(l.w * 0.34, legY(88), 40, 34, dark(jeans, 0.16)).line([[l.w * 0.34, legY(88)], [l.w * 0.34, legY(88) + 28], [l.w * 0.34 + 20, legY(88) + 36], [l.w * 0.34 + 40, legY(88) + 28], [l.w * 0.34 + 40, legY(88)]], 1.4, mix(jeans, '#d9a860', 0.7), 0.7);
    l.box(0, legY(12), l.w, l.h, light(jeans, 0.25)).line([[0, legY(12)], [l.w, legY(12)]], 2.4, dark(jeans, 0.7)).strokes(light(jeans, 0.25), 40, 10, 1.5, [0, legY(12), l.w, l.h], 0.3);
    l.done();
  },
  'bottom.cargo': (ctx, c, o) => {
    const cloth = c.pants;
    hips(ctx, cloth, c.straps);
    const l = onLeg(ctx, 100, o.bottom!.cuff, 46);
    l.box(0, 0, l.w, l.h, cloth);
    for (let i = 0; i < 46; i++) l.spot(l.random() * l.w, l.random() * l.h, 8 + l.random() * 12, 5 + l.random() * 8, i % 2 ? dark(cloth, 0.4) : light(cloth, 0.3), 0.55);
    l.strokes(cloth, 300, 18, 1.55);
    l.shade(ROUND_LEG, true);
    for (const [d, k] of [[84, 0.35], [48, 0.5], [44, 0.4], [28, 0.5], [22, 0.6], [17, 0.6]] as const) l.fold([4, legY(d)], [l.w * 0.4, legY(d + 2.4)], [l.w - 6, legY(d - 1.4)], 7, k);
    // Side pocket and knee patch.
    const [x, y] = [l.w * 0.13, legY(73)];
    l.box(x, y, 40, 46, light(cloth, 0.06)).line([[x, y], [x, y + 46], [x + 40, y + 46], [x + 40, y]], 2, dark(cloth, 0.7), 0.9).box(x - 2, y - 4, 44, 14, light(cloth, 0.16)).line([[x - 2, y + 10], [x + 42, y + 10]], 2, dark(cloth, 0.75), 0.9);
    l.box(x + 16, y + 2, 8, 14, c.straps);
    for (const side of [0, l.w]) l.box(side - 20, legY(57), 40, 40, light(cloth, 0.1)).line([[side - 20, legY(57)], [side + 20, legY(57)], [side + 20, legY(57) + 40], [side - 20, legY(57) + 40], [side - 20, legY(57)]], 1.6, dark(cloth, 0.6), 0.9);
    l.line([[0, legY(o.bottom!.cuff + 3.4)], [l.w, legY(o.bottom!.cuff + 3.4)]], 2.4, dark(cloth, 0.75));
    l.done();
  },
  'bottom.patched': (ctx, c, o) => {
    const cloth = c.pants;
    hips(ctx, cloth, null);
    const l = onLeg(ctx, 100, o.bottom!.cuff, 87);
    l.box(0, 0, l.w, l.h, cloth).strokes(cloth, 380, 18, 1.5);
    for (let i = 0; i < 14; i++) l.spot(l.random() * l.w, l.random() * legY(31), 6 + l.random() * 9, 5 + l.random() * 7, dark(cloth, 0.4), 0.3); // stains
    l.shade(ROUND_LEG, true).line([[l.w * 0.27, 0], [l.w * 0.27, l.h]], 1.6, dark(cloth, 0.65), 0.7);
    for (const [d, x0, x1, drop, k] of [[84, 0, 0.4, -5, 0.32], [78, 0.55, 0.95, 5, 0.26], [66, 0.1, 0.5, 4, 0.22], [55, 0.02, 0.36, -3, 0.36], [53, 0.5, 0.96, 3, 0.36], [46, 0.3, 0.72, -3, 0.34], [43, 0.02, 0.3, 3, 0.36], [42, 0.7, 0.98, -3, 0.34]] as const) l.fold([l.w * x0, legY(d)], [l.w * (x0 + x1) * 0.5, legY(d - 1.6 + drop / 2)], [l.w * x1, legY(d + drop)], 8, k);
    for (let x = 8; x < l.w; x += 17) l.fold([x, legY(36)], [x + 3, legY(39)], [x - 2, legY(43)], 5, 0.35);
    // Rolled up.
    l.box(0, legY(35.4), l.w, 30, light(cloth, 0.1)).shade([[0, 0.15], [1, -0.35]], false, [0, legY(35.4), l.w, legY(31) - legY(35.4)]).line([[0, legY(35.4)], [l.w, legY(35.4)]], 2.4, dark(cloth, 0.75), 0.95).line([[0, legY(31.4)], [l.w, legY(31.4)]], 2.4, dark(cloth, 0.75));
    l.done();
  },
  'bottom.shorts': (ctx, c) => {
    const cloth = c.pants;
    hips(ctx, cloth, c.straps);
    const l = onLeg(ctx, 100, 55, 47);
    l.box(0, 0, l.w, l.h, cloth).strokes(cloth, 260, 18, 1.5, [0, 0, l.w, legY(55)]);
    l.shade([[0, -0.1], [0.4, 0.06], [1, -0.16]], false, [0, 0, l.w, legY(55)]).shade(ROUND_LEG, true);
    l.fold([4, legY(86)], [28, legY(80)], [56, legY(78)], 7, 0.4).fold([l.w - 4, legY(84)], [l.w - 22, legY(77)], [l.w - 44, legY(74)], 7, 0.4);
    for (const x of [0.1, 0.34, 0.6, 0.88]) l.fold([l.w * x, legY(72)], [l.w * x + 4, legY(64)], [l.w * x - 3, legY(55)], 7, 0.35);
    l.line([[l.w * 0.27, 0], [l.w * 0.27, l.h]], 1.8, dark(cloth, 0.7), 0.85).line([[l.w * 0.08, legY(92)], [l.w * 0.24, legY(84)]], 2.4, dark(cloth, 0.75), 0.9);
    l.line([[0, legY(57.6)], [l.w, legY(57.6)]], 1.4, dark(cloth, 0.65), 0.9).line([[0, legY(55.4)], [l.w, legY(55.4)]], 2.4, dark(cloth, 0.75));
    l.done();
  },
  'bottom.robe': (ctx, c) => {
    hips(ctx, c.pants, null);
    const l = onLeg(ctx, 100, 46, 48);
    l.box(0, 0, l.w, l.h, dark(c.pants, 0.2)).strokes(c.pants, 200, 20, 1.55).shade(ROUND_LEG, true);
    l.done();
  },
  'bottom.dress': (ctx, c, o) => {
    const cloth = c.pants;
    hips(ctx, cloth, null);
    const l = onLeg(ctx, 100, o.bottom!.cuff, 80);
    l.box(0, 0, l.w, l.h, cloth).strokes(cloth, 260, 24, 1.55).shade(ROUND_LEG, true);
    for (const [d, k] of [[84, 0.3], [52, 0.35], [48, 0.3], [13, 0.4]] as const) l.fold([l.w * 0.14, legY(d)], [l.w * 0.4, legY(d + 2)], [l.w * 0.8, legY(d - 1)], 7, k);
    // Pressed down the front, which is at both edges.
    for (const x of [1.4, l.w - 1.4]) l.line([[x, legY(90)], [x, l.h]], 2.2, light(cloth, 0.35), 0.8);
    l.line([[l.w * 0.27, 0], [l.w * 0.27, l.h]], 1.5, dark(cloth, 0.6), 0.6).done();
  },
  'bottom.fullSkirt': (ctx, c) => underSkirt(ctx, c, 60),
  'bottom.midi': (ctx, c) => underSkirt(ctx, c, 60),
  'bottom.pencil': (ctx, c) => underSkirt(ctx, c, 60),
  'bottom.gown': (ctx, c) => underSkirt(ctx, c, 46),
  'bottom.skirt': (ctx, c) => underSkirt(ctx, c, 60),
  'bottom.pleated': (ctx, c) => underSkirt(ctx, c, 68, 0.12),
  'bottom.trunks': (ctx, c) => {
    const cloth = c.pants;
    hips(ctx, cloth, null);
    const b = new Brush(ctx, BODY.torso, 65, [torsoY(105), BODY.torso[3]]);
    ribs(b, 0, torsoY(105), b.w, torsoY(101.4) - torsoY(105), cloth);
    b.line(torsoLine([2, 103], [6, 97], [4, 93]), 2.6, c.outfitSecondary);
    b.done();
    const l = onLeg(ctx, 100, 60, 66);
    l.box(0, 0, l.w, l.h, cloth).strokes(cloth, 240, 18, 1.5, [0, 0, l.w, legY(60)]).shade(ROUND_LEG, true);
    l.fold([4, legY(86)], [28, legY(80)], [56, legY(78)], 7, 0.4).fold([l.w - 4, legY(84)], [l.w - 22, legY(77)], [l.w - 44, legY(74)], 7, 0.4);
    for (const x of [0.1, 0.45, 0.62, 0.88]) l.fold([l.w * x, legY(74)], [l.w * x + 4, legY(67)], [l.w * x - 3, legY(60)], 7, 0.35);
    l.box(l.w * 0.25 - 5, 0, 10, l.h, c.outfitSecondary).line([[0, legY(62.4)], [l.w, legY(62.4)]], 1.4, dark(cloth, 0.6), 0.8).line([[0, legY(60.4)], [l.w, legY(60.4)]], 2.4, dark(cloth, 0.7));
    l.done();
  },
  'bottom.denim': (ctx, c) => {
    const cloth = c.pants;
    const thread = mix(cloth, '#d9a860', 0.7);
    hips(ctx, cloth, null);
    const b = new Brush(ctx, BODY.torso, 67, [torsoY(105), BODY.torso[3]]);
    b.box(0, torsoY(105), b.w, torsoY(101.6) - torsoY(105), light(cloth, 0.08)).line(torsoLine([0, 101.6], [b.w, 101.6]), 1.8, dark(cloth, 0.7), 0.9).line(torsoLine([0, 104.6], [b.w, 104.6]), 1.2, thread, 0.7).spot(3, torsoY(103.2), 4, 4, thread, 1);
    b.line(torsoLine([26, 101], [40, 95], [74, 94]), 2, dark(cloth, 0.7), 0.9);
    // Back pocket.
    const pocket = torsoLine([182, 98], [182, 88], [203, 85.5], [224, 88], [224, 98], [182, 98]);
    b.shape(pocket, light(cloth, 0.06)).line(pocket, 1.6, thread, 0.8);
    b.done();
    const l = onLeg(ctx, 100, 74, 68);
    l.box(0, 0, l.w, l.h, cloth).strokes(cloth, 200, 16, 1.55, [0, 0, l.w, legY(74)], 0.24);
    for (const x of [0, l.w]) l.spot(x, legY(82), 22, 34, '#dfe9ff', 0.26);
    l.shade(ROUND_LEG, true).line([[l.w * 0.27, 0], [l.w * 0.27, l.h]], 1.8, dark(cloth, 0.7), 0.85);
    // Turned up.
    l.box(0, legY(76.6), l.w, 20, light(cloth, 0.28)).line([[0, legY(76.6)], [l.w, legY(76.6)]], 1.8, dark(cloth, 0.6), 0.9).line([[0, legY(74.4)], [l.w, legY(74.4)]], 2.4, dark(cloth, 0.6), 0.9);
    l.done();
  },
  'bottom.briefs': (ctx, c, o) => {
    if (o.top?.id !== 'top.swimsuit') briefs(ctx, c.pants, 100);
  },
  'bottom.sarong': (ctx, c, o) => {
    if (o.top?.id !== 'top.swimsuit') briefs(ctx, SWIM_TOPS.includes(o.top?.id ?? '') ? c.outfitPrimary : c.pants, 99);
  },
};

// ---------------------------------------------------------------- shoes and gloves

/** Laced up the front, to the ankle or the knee. */
const lacedBoots: Draw = (ctx, c, o) => {
  const boot = c.shoes;
  const top = o.shoes!.top;
  const b = onLeg(ctx, top + 0.4, 0, 6);
  const { w, h } = b;
  b.box(0, 0, w, h, boot).strokes(boot, 460, 18, 1.5, undefined, 0.26);
  if (top > 42) b.shade([[0, 0.25], [1, 0.04]], false, [0, legY(top), w, legY(38.6) - legY(top)]);
  else b.trim([[0, legY(top - 0.8)], [w, legY(top - 0.8)]], 5, c.straps);
  b.shade([[0, -0.6], [0.25, 0]], false, [0, legY(38.4), w, legY(20) - legY(38.4)]);
  b.trim([[0, legY(38.8)], [w, legY(38.8)]], 5, c.outfitSecondary);
  for (const [d, k] of [[31, 0.4], [20, 0.5], [16.5, 0.6], [13, 0.6]] as const) b.fold([w * 0.16, legY(d)], [w * 0.4, legY(d - 2)], [w * 0.8, legY(d + 0.8)], 6, k);
  // Laced up the front: half of it at each edge.
  b.box(0, legY(36.5), 9, h, dark(boot, 0.65)).box(w - 9, legY(36.5), 9, h, dark(boot, 0.65));
  const cord = mix(c.straps, '#e8d8b8', 0.55);
  b.lacing(-10, 10, legY(35.5), legY(8), 9, cord, 2.4).lacing(w - 10, w + 10, legY(35.5), legY(8), 9, cord, 2.4);
  b.trim([[0, legY(25)], [w, legY(25)]], 5, c.straps);
  b.shade(ROUND_LEG, true);
  b.done();

  const f = new Brush(ctx, BODY.foot, 7);
  f.box(0, 0, f.w, f.h, boot).strokes(boot, 90, 12, 0.2, undefined, 0.26);
  f.shade([[0, 0.3], [0.45, 0.02], [0.8, -0.35], [1, -0.3]]);
  f.spot(f.w * 0.84, 16, 18, 10, '#fff0d2', 0.35);
  f.line([[f.w * 0.62, 0], [f.w * 0.68, 34], [f.w * 0.62, 58]], 2, dark(boot, 0.75), 0.9).line([[f.w * 0.65, 0], [f.w * 0.71, 34], [f.w * 0.65, 58]], 1.2, light(boot, 0.4), 0.5);
  f.lacing(f.w * 0.36, f.w * 0.58, 1, 13, 1, cord);
  f.box(0, f.h - 17, f.w, 17, dark(boot, 0.78)).line([[0, f.h - 17], [f.w, f.h - 17]], 2.4, light(c.straps, 0.25), 0.9);
  f.done();
  const s = new Brush(ctx, BODY.sole, 8);
  s.box(0, 0, 64, 64, dark(boot, 0.8));
  for (let i = 4; i < 64; i += 8) s.line([[0, i], [64, i]], 2, dark(boot, 0.95));
  s.done();
};

const SHOES: Record<string, Draw> = {
  'shoes.basic': (ctx, c, o) => {
    const shoe = c.shoes;
    // Socks, seen under anything short.
    const l = onLeg(ctx, 20, 0, 49);
    if ((o.bottom?.cuff ?? 99) > 20) ribs(l, 0, legY(19), l.w, 60, '#e4dfd2');
    l.box(0, legY(o.shoes!.top), l.w, 40, shoe).line([[0, legY(o.shoes!.top)], [l.w, legY(o.shoes!.top)]], 2, dark(shoe, 0.7));
    l.done();
    const f = new Brush(ctx, BODY.foot, 33);
    // All in the shoe's color, as in the other looks.
    const rubber = light(shoe, 0.16);
    f.box(0, 0, f.w, f.h, shoe).strokes(shoe, 70, 10, 0.3).shade([[0, 0.25], [0.5, 0], [0.8, -0.35]]);
    f.lacing(f.w * 0.36, f.w * 0.62, 1, 17, 2, rubber, 2.6).line([[f.w * 0.3, 0], [f.w * 0.36, 26], [f.w * 0.66, 34]], 2, dark(shoe, 0.7), 0.9);
    f.shape([[f.w * 0.76, 14], [f.w, 10], [f.w, 60], [f.w * 0.8, 60]], dark(rubber, 0.1)).box(0, f.h - 21, f.w, 21, rubber).line([[0, f.h - 21], [f.w, f.h - 21]], 1.6, dark(shoe, 0.7)).shade([[0, 0], [1, -0.4]], false, [0, f.h - 21, f.w, 21]);
    f.done();
    const s = new Brush(ctx, BODY.sole, 34);
    s.box(0, 0, 64, 64, dark(rubber, 0.45));
    for (let i = 4; i < 64; i += 8) s.line([[0, i], [32, i + 5], [64, i]], 2, dark(rubber, 0.75));
    s.done();
  },
  'shoes.boots': lacedBoots,
  'shoes.laced': lacedBoots,
  // Plain and worn, without laces.
  'shoes.leather': (ctx, c, o) => {
    const boot = c.shoes;
    const top = o.shoes!.top;
    const b = onLeg(ctx, top + 0.4, 0, 88);
    const { w } = b;
    b.box(0, 0, w, b.h, boot).strokes(boot, 420, 16, 1.4, undefined, 0.3);
    // Creased at the ankle.
    for (const [d, x0, x1, drop, k] of [[27, 0.1, 0.5, -3, 0.2], [20, 0.4, 0.9, 2, 0.28], [16, 0, 0.5, -2, 0.36], [13, 0.3, 0.95, 1.6, 0.36], [10.5, 0, 0.4, -1, 0.34]] as const) b.fold([w * x0, legY(d)], [w * (x0 + x1) * 0.5, legY(d - 1.4)], [w * x1, legY(d + drop)], 7, k);
    b.line([[w * 0.27, 0], [w * 0.25, b.h]], 1.8, dark(boot, 0.75), 0.8).line([[0, legY(top - 0.6)], [w, legY(top - 0.6)]], 4, dark(boot, 0.45)).shade(ROUND_LEG, true).done();
    const f = new Brush(ctx, BODY.foot, 89);
    f.box(0, 0, f.w, f.h, boot).strokes(boot, 90, 12, 0.2, undefined, 0.3).shade([[0, 0.22], [0.45, 0], [0.8, -0.35], [1, -0.3]]);
    f.spot(f.w * 0.84, 15, 18, 10, '#fff0d2', 0.3).fold([f.w * 0.5, 0], [f.w * 0.56, 22], [f.w * 0.44, 50], 5, 0.6).fold([f.w * 0.62, 0], [f.w * 0.68, 18], [f.w * 0.6, 40], 5, 0.5);
    f.box(0, f.h - 12, f.w, 12, dark(boot, 0.7)).line([[0, f.h - 12], [f.w, f.h - 12]], 1.8, light(boot, 0.25), 0.7).done();
    const s = new Brush(ctx, BODY.sole, 90);
    s.box(0, 0, s.w, s.h, dark(boot, 0.8)).line([[0, 46], [s.w, 46]], 3, dark(boot, 0.95)).done();
  },
  'shoes.loafers': loafers,
  // Low slip-ons with a strap over the instep, on bare feet.
  'shoes.penny': (ctx, c) => {
    const shoe = c.shoes;
    const l = onLeg(ctx, 14, 0, 97);
    l.box(0, legY(8.6), l.w, l.h, shoe).line([[0, legY(8.6)], [l.w, legY(8.6)]], 2, dark(shoe, 0.6), 0.9).done();
    const f = new Brush(ctx, BODY.foot, 98);
    const { w, h } = f;
    f.shape([[w * 0.42, 0], [w, 0], [w, h], [0, h], [0, 20], [w * 0.3, 20]], shoe);
    f.line([[0, 20], [w * 0.3, 20], [w * 0.42, 0]], 2.4, dark(shoe, 0.6), 0.9);
    f.box(w * 0.5, 0, 12, 36, light(shoe, 0.16)).line([[w * 0.5, 0], [w * 0.5, 36], [w * 0.5 + 12, 36], [w * 0.5 + 12, 0]], 1.6, dark(shoe, 0.6), 0.9);
    f.line([[w * 0.68, 30], [w * 0.84, 22], [w, 20]], 1.8, dark(shoe, 0.55), 0.8).spot(w * 0.84, 10, 14, 8, '#fff0d2', 0.3);
    f.box(0, h - 12, w, 12, dark(shoe, 0.6)).line([[0, h - 12], [w, h - 12]], 1.8, light(shoe, 0.25), 0.8).done();
    const s = new Brush(ctx, BODY.sole, 99);
    s.box(0, 0, s.w, s.h, dark(shoe, 0.7)).line([[0, 18], [s.w, 18]], 3, dark(shoe, 0.9)).done();
  },
  'shoes.sandals': (ctx, c) => {
    const strap = c.shoes;
    const l = onLeg(ctx, 14, 7, 69);
    l.box(0, legY(12.4), l.w, 7, strap).line([[0, legY(12.4)], [l.w, legY(12.4)]], 1.4, light(strap, 0.4), 0.8).line([[0, legY(12.4) + 7], [l.w, legY(12.4) + 7]], 2, '#3a1a24', 0.6);
    l.done();
    open(ctx, strap, (f) => {
      for (const x of [0.42, 0.72]) f.line([[f.w * (x + 0.02), 0], [f.w * (x + 0.02), f.h]], 12, '#3a1a24', 0.35).line([[f.w * x, 0], [f.w * x, f.h]], 10, strap).line([[f.w * x - 3, 0], [f.w * x - 3, f.h]], 1.4, light(strap, 0.45), 0.7);
    });
  },
  'shoes.flipflops': (ctx, c) => {
    const strap = c.shoes;
    // From between the toes to both sides.
    open(ctx, strap, (f) => f.line([[f.w * 0.86, 2], [f.w * 0.72, 16], [f.w * 0.52, f.h - 10]], 9, '#3a1a24', 0.35).line([[f.w * 0.86, 0], [f.w * 0.72, 14], [f.w * 0.52, f.h - 12]], 6.5, strap).line([[f.w * 0.85, 0], [f.w * 0.71, 12], [f.w * 0.51, f.h - 14]], 1.4, light(strap, 0.5), 0.8));
  },
  'shoes.barefoot': () => {},
};

/** A bare foot on a sole, with straps over it. */
function open(ctx: CanvasRenderingContext2D, color: string, straps: (f: Brush) => void): void {
  const f = new Brush(ctx, BODY.foot, 70);
  straps(f);
  f.box(0, f.h - 13, f.w, 13, dark(color, 0.35)).line([[0, f.h - 13], [f.w, f.h - 13]], 2, light(color, 0.2), 0.9);
  f.done();
  const s = new Brush(ctx, BODY.sole, 71);
  s.box(0, 0, 64, 64, dark(color, 0.5));
  for (let i = 4; i < 64; i += 8) s.line([[0, i], [64, i]], 2, dark(color, 0.75));
  s.done();
}

const gloves: Draw = (ctx, c, o) => {
  const { id, from } = o.gloves!;
  const glove = c.gloves;
  const a = new Brush(ctx, BODY.arm, 4, [armY(from), BODY.arm[3]]);
  const { w, h } = a;
  a.box(0, armY(24), w, h, glove).strokes(glove, 200, 16, 1.5, [0, armY(24), w, h], 0.22);
  for (const [d, k] of [[29, 0.5], [31, 0.4], [33.5, 0.45], [47, 0.4], [49.5, 0.45]] as const) a.fold([20, armY(d)], [w / 2, armY(d + 2)], [w - 16, armY(d - 0.6)], 5, k);
  a.trim([[0, armY(from + 0.6)], [w, armY(24.6)]], 6, c.straps);
  a.shape([[w - 30, armY(35)], [w - 12, armY(35)], [w - 15, h], [w - 27, h]], dark(glove, 0.6)).lacing(w - 29, w - 13, armY(36), armY(50), 6, mix(c.straps, '#e8d8b8', 0.45));
  for (const d of [37, 44]) {
    a.trim([[0, armY(d)], [w - 34, armY(d)]], 6, c.straps);
    a.box(18, armY(d) - 5, 11, 10, dark(c.outfitSecondary, 0.6)).box(20, armY(d) - 3, 7, 6, light(c.outfitSecondary, 0.3)).box(22, armY(d) - 1, 3, 2, dark(c.straps, 0.6));
  }
  a.shade(ROUND_ARM, true);
  a.done();
  hand(ctx, c, true, id === 'gloves.full');
};

// ---------------------------------------------------------------- loose pieces

const skirt: Draw = (ctx, c, o) => {
  const b = new Brush(ctx, skirtRegion(o.apron), 3);
  const { w, h } = b;
  const cloth = c.outfitPrimary;
  b.box(0, 0, w, h, cloth).strokes(cloth, 260, 26, 1.5);
  b.shade([[0, -0.5], [0.18, 0], [0.55, 0.12], [1, -0.2]]);
  for (let i = 0; i < 7; i++) {
    const x = 20 + i * 21 + b.random() * 7;
    b.fold([x, 2 + b.random() * 14], [x + 4, h * 0.5], [x + (b.random() - 0.4) * 16, h], 8 + b.random() * 5, 0.55);
  }
  b.trim([[4.5, 0], [4.5, h - 6], [w, h - 6]], 8, c.outfitSecondary, 13);
  b.line([[13, 0], [13, h - 15], [w, h - 15]], 1.4, light(c.outfitSecondary, 0.2), 0.8);
  // Embroidered sprigs above the hem.
  for (let x = 30; x < w; x += 26) {
    const y = h - 25;
    b.line([[x, y + 5], [x, y - 9]], 1.5, c.outfitSecondary, 0.85);
    for (const [s, d] of [[-1, 0], [1, 0], [-0.8, -5], [0.8, -5]] as const) b.line([[x, y + 3 + d], [x + 5.5 * s, y - 2 + d]], 2.2, c.outfitSecondary, 0.85);
    b.spot(x, y - 11, 3, 3, light(c.accent, 0.2), 1);
  }
  b.done();
};

/** The tails of the long coat, its lining turned out along the front edge. */
const coatTails: Draw = (ctx, c, o) => {
  const b = new Brush(ctx, skirtRegion(o.apron), 93);
  const { w, h } = b;
  const cloth = c.outfitPrimary;
  b.box(0, 0, w, h, cloth).strokes(cloth, 220, 26, 1.5).shade([[0, 0.08], [0.5, 0], [1, -0.22]]);
  for (const [x, k] of [[34, 0.5], [58, 0.6], [84, 0.65], [112, 0.6], [138, 0.6]] as const) b.fold([x, 8], [x + 2, h * 0.5], [x + (b.random() - 0.4) * 10, h], 9, k);
  b.shape([[0, h * 0.36], [11, h], [0, h]], c.accent).line([[0, h * 0.36], [11, h]], 2.2, dark(c.accent, 0.6), 0.95);
  b.line([[1.4, 0], [1.4, h * 0.36]], 2.6, dark(cloth, 0.7)).line([[0, h - 5], [w, h - 5]], 1.4, dark(cloth, 0.6), 0.8).line([[0, h - 1], [w, h - 1]], 2.4, dark(cloth, 0.8));
  // Pocket flap.
  b.box(44, 26, 34, 11, light(cloth, 0.08)).line([[44, 37], [78, 37], [78, 26]], 2, dark(cloth, 0.7), 0.9);
  b.done();
};

/** Two rows of steel over the hips. */
const tasset: Draw = (ctx, c, o) => {
  const b = new Brush(ctx, skirtRegion(o.apron), 63);
  const steel = c.outfitPrimary;
  b.box(0, 0, b.w, b.h, steel).strokes(steel, 90, 26, 0.1, undefined, 0.2);
  for (const [y0, y1] of [[0, b.h * 0.52], [b.h * 0.52, b.h]] as const) {
    b.shade([[0, 0.06], [0.5, -0.06], [1, -0.34]], true, [0, y0, b.w, y1 - y0]).line([[0, y1 - 1], [b.w, y1 - 1]], 3, dark(steel, 0.85)).line([[0, y1 - 5], [b.w, y1 - 5]], 1.6, light(steel, 0.45), 0.7);
  }
  b.line([[1.5, 0], [1.5, b.h]], 3, light(steel, 0.4), 0.6).done();
};

/** A plain skirt, or a cloth tied around the hips. */
const plainSkirt: Draw = (ctx, c, o) => {
  const b = new Brush(ctx, skirtRegion(o.apron), 72);
  const { w, h } = b;
  const cloth = o.skirt === 'long' ? c.outfitPrimary : c.pants;
  const wrap = o.skirt === 'wrap';
  b.box(0, 0, w, h, cloth).strokes(cloth, 220, 26, 1.5).shade([[0, -0.2], [0.15, 0.05], [0.6, 0.08], [1, -0.24]]);
  for (let i = 0; i < 6; i++) {
    const x = 16 + i * 25 + b.random() * 7;
    if (wrap) b.fold([4, 6 + i * 3], [x * 0.5, h * 0.3], [x, h], 7, 0.45);
    else if (o.skirt !== 'pencil') b.fold([x, h * 0.2 + b.random() * 14], [x + 4, h * 0.6], [x + (b.random() - 0.4) * 12, h], 8 + b.random() * 4, 0.45);
  }
  if (wrap) {
    b.line([[0, h - 6], [w, h - 6]], 8, c.outfitSecondary).line([[0, h - 11], [w, h - 11]], 1.4, dark(cloth, 0.5), 0.8);
    b.spot(8, 7, 10, 7, dark(cloth, 0.45), 1).spot(7, 5, 7, 4.5, light(cloth, 0.25), 1);
  } else {
    // The skirt of a dress goes on from its top; the others have a waistband.
    if (o.skirt === 'short') b.box(0, 0, w, 12, dark(cloth, 0.16)).line([[0, 12], [w, 12]], 1.8, dark(cloth, 0.65), 0.85);
    b.line([[0, h - 9], [w, h - 9]], 1.4, dark(cloth, 0.55), 0.8);
  }
  b.line([[0, h - 1], [w, h - 1]], 2.4, dark(cloth, 0.6), 0.9);
  b.done();
};

/** Plain knife pleats under a waistband. */
const knifePleats: Draw = (ctx, c, o) => {
  const b = new Brush(ctx, skirtRegion(o.apron), 73);
  const { w, h } = b;
  const cloth = c.pants;
  b.box(0, 0, w, h, cloth).strokes(cloth, 160, 16, 0.6, undefined, 0.14);
  const wide = w / 8;
  for (let x = 0; x < w - 1; x += wide) b.shade([[0, 0.2], [0.6, 0], [1, -0.4]], true, [x, 0, wide, h]).line([[x, 8], [x, h]], 2, dark(cloth, 0.6), 0.8);
  b.shade([[0, -0.25], [0.3, 0], [1, 0.08]]).box(0, 0, w, 8, dark(cloth, 0.18)).line([[0, 8], [w, 8]], 1.6, dark(cloth, 0.6), 0.85);
  b.line([[0, h - 1], [w, h - 1]], 2.4, dark(cloth, 0.6), 0.9).done();
};

const COLLARS: Record<NonNullable<Outfit['collar']>, Draw> = {
  scarf: (ctx, c) => {
    const s = new Brush(ctx, BODY.scarf, 10);
    s.box(0, 0, s.w, s.h, c.accent).strokes(c.accent, 110, 20, 0.12, undefined, 0.24);
    for (let i = 0; i < 6; i++) {
      const y = 6 + i * 13;
      s.fold([0, y + (i % 2) * 3], [s.w * 0.3, y - 1], [s.w, y + 6 - (i % 3) * 6], 5 + (i % 3) * 2, 0.3);
    }
    s.shade([[0, 0.2], [0.45, 0], [1, -0.5]]);
    s.done();

    const t = new Brush(ctx, BODY.tail, 11);
    t.box(0, 0, t.w, t.h, c.accent).strokes(c.accent, 70, 20, 1.5, undefined, 0.24).shade([[0, -0.45], [0.3, 0], [1, 0.08]]);
    for (const x of [12, 28, 42]) t.fold([x, 0], [x + 5, 36], [x - 2, 74], 7, 0.5);
    for (const [y, w] of [[t.h - 24, 3.5], [t.h - 17, 1.6]] as const) t.line([[0, y], [t.w, y]], w, mix(c.outfitSecondary, c.accent, 0.15), 0.95);
    t.done();
    // Cut the end into a fringe.
    const [tx, ty, tw, th] = BODY.tail;
    for (let x = 0; x < tw; x += 7) ctx.clearRect(tx + x + 4, ty + th - 10, 3, 10);
  },
  hood: (ctx, c) => {
    // Lined with the trim color; its lower edge is at the bottom.
    const h = new Brush(ctx, BODY.scarf, 36);
    h.box(0, 0, h.w, h.h, c.outfitPrimary).strokes(c.outfitPrimary, 110, 18, 0.12);
    h.box(0, 0, h.w, 16, dark(c.outfitSecondary, 0.12)).line([[0, 17], [h.w, 17]], 2.4, dark(c.outfitPrimary, 0.7));
    h.fold([10, 34], [50, 48], [h.w, 40], 8, 0.5).fold([0, 58], [50, 66], [h.w, 58], 8, 0.55).shade([[0, 0], [0.3, 0.14], [1, -0.4]]);
    h.done();
  },
  roll: (ctx, c) => {
    const h = new Brush(ctx, BODY.scarf, 38);
    ribs(h, 0, 0, h.w, h.h, c.outfitPrimary);
    h.shade([[0, 0.3], [0.35, 0.05], [1, -0.4]]);
    h.done();
  },
  stand: (ctx, c, o) => {
    const h = new Brush(ctx, BODY.scarf, 37);
    const cloth = o.top!.id === 'top.tuxedo' ? c.accent : o.top!.id === 'top.padded' || ['top.vest', 'top.plates'].includes(o.top!.id) || o.bow ? c.outfitSecondary : c.outfitPrimary;
    h.box(0, 0, h.w, h.h, cloth).strokes(cloth, 90, 16, 0.1).shade([[0, 0.2], [0.4, 0], [1, -0.35]]);
    h.line([[0, 10], [h.w, 10]], 1.6, dark(cloth, 0.6), 0.8).line([[0, 40], [h.w, 40]], 1.6, dark(cloth, 0.6), 0.6).line([[2, 0], [2, h.h]], 3, dark(cloth, 0.65), 0.9);
    h.done();
  },
};

const ribbon: Draw = (ctx, c) => {
  const r = new Brush(ctx, BODY.ribbon, 12);
  r.box(0, 0, 64, 64, c.accent).strokes(c.accent, 40, 14, 0.1, undefined, 0.25).fold([0, 38], [30, 34], [64, 24], 6).fold([0, 44], [30, 50], [64, 58], 6).shade([[0, -0.5], [0.4, 0], [1, 0.15]], true);
  r.line([[0, 18], [64, 18]], 1.5, dark(c.accent, 0.7), 0.7);
  r.done();
};

const pouch: Draw = (ctx, c) => {
  const p = new Brush(ctx, BODY.pouch, 13);
  p.box(0, 0, p.w, p.h, c.straps).strokes(c.straps, 60, 10, 1, undefined, 0.3).shade([[0, 0.2], [0.5, 0], [1, -0.4]]);
  const flap = [[0, 22], [16, 30], [48, 30], [64, 22]] as const;
  p.shape([[0, 0], [64, 0], ...flap.slice().reverse()], light(c.straps, 0.1)).line(flap.map(([x, y]) => [x, y + 1.6]), 3, dark(c.straps, 0.85)).line(flap.map(([x, y]) => [x, y - 3]), 1.2, light(c.straps, 0.55), 0.8);
  p.box(27, 22, 10, 15, dark(c.outfitSecondary, 0.6)).box(29, 24, 6, 11, light(c.outfitSecondary, 0.3));
  p.done();
};

/** Steel from the ankle to above the knee, ridged in front. */
function paintGreaves(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const steel = c.outfitSecondary;
  const l = new Brush(ctx, BODY.leg, 62);
  const [t, u] = [legY(48.6), legY(12)];
  const at: Region = [0, t, l.w, u - t];
  l.box(...at, steel).strokes(steel, 120, 24, 1.5, at, 0.16).shade([[0, 0.1], [0.4, 0.04], [1, -0.25]], false, at).shade(ROUND_LEG, true, at);
  // The front is at both edges, a hinge at the side.
  for (const x of [1.5, l.w - 1.5]) l.line([[x, t], [x, u]], 3, light(steel, 0.55), 0.8);
  l.line([[l.w * 0.27, t], [l.w * 0.27, u]], 2, dark(steel, 0.7), 0.8).line([[0, legY(43.6)], [l.w, legY(43.6)]], 2.2, dark(steel, 0.65), 0.85);
  l.line([[0, t], [l.w, t]], 3, dark(steel, 0.75), 0.95).line([[0, u], [l.w, u]], 3, dark(steel, 0.75), 0.95).done();
}

/** Dresses the skin, from the inside out. */
export const paintClothes: Draw = (ctx, c, o) => {
  if (o.shoes) SHOES[o.shoes.id]?.(ctx, c, o);
  // Tucked into the boots, or hanging over the shoes.
  if (o.bottom) {
    BOTTOMS[o.bottom.id]!(ctx, c, o);
    if (o.shoes && o.shoes.top > o.bottom.cuff) SHOES[o.shoes.id]?.(ctx, c, o);
  }
  if (greaved(o)) paintGreaves(ctx, c);
  if (o.gloves) gloves(ctx, c, o);
  if (o.top) TOPS[o.top.id]!(ctx, c, o);
  if (o.skirt === 'coat') coatTails(ctx, c, o);
  else if (o.skirt === 'pleated') paintPleats(ctx, c, skirtRegion(o.apron));
  else if (o.skirt === 'midi') knifePleats(ctx, c, o);
  else if (o.skirt) (o.top?.id === 'top.laced' ? skirt : o.skirt === 'tasset' ? tasset : plainSkirt)(ctx, c, o);
  if (o.collar) COLLARS[o.collar](ctx, c, o);
  if (o.hair === 'hair.swept') ribbon(ctx, c, o);
  if (o.bow) paintBow(ctx, c);
  if (o.skirt === 'tails') pouch(ctx, c, o);
  else if (o.bottom?.id === 'bottom.patched' || o.top?.id === 'top.vest') paintPatches(ctx, c);
  if (o.apron) paintApron(ctx, c, o);
  if (o.horns) paintHorns(ctx);
};
