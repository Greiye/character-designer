/**
 * Paints clothes on the PSX look's shared layout: the same strips for every
 * body, so any garment fits any character. Each one stops at the edges that
 * `wear.ts` gives its shape.
 */
import { Brush, dark, light, mix } from './brush';
import { flush, type PsxColors } from './colors';
import { BODY, armY, legY, torsoY } from './regions';
import type { Outfit } from './wear';

type Draw = (ctx: CanvasRenderingContext2D, c: PsxColors, o: Outfit) => void;

/** Brushes for a garment's part of the torso, arm and leg. */
const onTorso = (ctx: CanvasRenderingContext2D, hem: number, seed: number) => new Brush(ctx, BODY.torso, seed, [0, torsoY(hem)]);
const onArm = (ctx: CanvasRenderingContext2D, cuff: number, seed: number) => new Brush(ctx, BODY.arm, seed, [0, armY(cuff)]);
const onLeg = (ctx: CanvasRenderingContext2D, from: number, to: number, seed: number) => new Brush(ctx, BODY.leg, seed, [legY(from), legY(to)]);

/** Light on a round limb: the top of the arm, or the front of the leg, is at the left and right edges. */
const ROUND_ARM = [[0, 0.2], [0.25, 0.03], [0.5, -0.42], [0.75, -0.05], [1, 0.2]] as const;
const ROUND_LEG = [[0, 0.1], [0.25, 0], [0.5, -0.36], [0.78, -0.3], [1, 0.1]] as const;

/** Ribbed knit. */
function ribs(b: Brush, x: number, y: number, w: number, h: number, color: string): void {
  b.box(x, y, w, h, dark(color, 0.12));
  for (let i = x + 2; i < x + w; i += 5) b.line([[i, y], [i, y + h]], 1.6, dark(color, 0.6), 0.75).line([[i + 1.8, y], [i + 1.8, y + h]], 1, light(color, 0.4), 0.4);
  b.line([[x, y], [x + w, y]], 1.6, dark(color, 0.75), 0.8);
}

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
  if (o.figure === 'heroine') {
    // A sports top.
    b.shape([[0, torsoY(133)], [44, torsoY(137)], [56, torsoY(147)], [78, torsoY(147)], [92, torsoY(134)], [150, torsoY(133)], [186, torsoY(147)], [206, torsoY(147)], [214, torsoY(137)], [w, torsoY(135)], [w, torsoY(118)], [0, torsoY(118)]], cotton);
    b.box(0, torsoY(120), w, 7, dark(cotton, 0.3)).spot(44, torsoY(123), 46, 9, '#170f1e', 0.3);
  }
  b.box(0, torsoY(98), w, h, cotton).box(0, torsoY(98), w, 8, dark(cotton, 0.3)).shade([[0, 0], [1, -0.4]], false, [0, torsoY(98), w, h - torsoY(98)]);
  b.done();

  const a = new Brush(ctx, BODY.arm, 21);
  a.darkTone = '#4a1c20';
  a.box(0, 0, a.w, a.h, c.skin).strokes(flush(c.skin, 0.2), 110, 14, 1.5, undefined, 0.1).shade(ROUND_ARM, true).spot(a.w * 0.9, armY(27), 14, 12, flush(c.skin, 0.6), 0.25);
  a.done();
  const l = new Brush(ctx, BODY.leg, 22);
  l.darkTone = '#4a1c20';
  l.box(0, 0, l.w, l.h, c.skin).strokes(flush(c.skin, 0.2), 160, 16, 1.5, undefined, 0.09);
  for (const x of [0, l.w]) l.spot(x, legY(51.5), 15, 14, flush(c.skin, 0.5), 0.35).spot(x, legY(53), 8, 6, light(c.skin, 0.6), 0.4).spot(x, legY(34), 8, 50, light(c.skin, 0.5), 0.3);
  l.shade(ROUND_LEG, true).box(0, 0, l.w, legY(84), cotton).line([[0, legY(84)], [l.w, legY(84)]], 2, dark(cotton, 0.6));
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
    // A sunburst on the chest.
    const y = torsoY(127.5);
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * Math.PI;
      b.line([[Math.cos(a) * 13, y + Math.sin(a) * 13], [Math.cos(a) * 21, y + Math.sin(a) * 21]], 3.4, c.outfitSecondary, 0.95);
    }
    b.shape(Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8 - 0.5) * Math.PI) * 9.5, y + Math.sin((i / 8 - 0.5) * Math.PI) * 9.5] as const), c.accent);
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
    // A broad band across the chest and back.
    b.box(0, torsoY(133), w, torsoY(124) - torsoY(133), c.outfitSecondary).strokes(c.outfitSecondary, 90, 16, 0.1, [0, torsoY(133), w, torsoY(124) - torsoY(133)], 0.2);
    for (const cm of [133, 124]) b.line([[0, torsoY(cm)], [w, torsoY(cm)]], 2, dark(cloth, 0.6), 0.8);
    b.box(0, torsoY(122.4), w, 5, c.accent);
    b.spot(48, torsoY(131), 40, 26, '#fff0d2', 0.16).spot(128, torsoY(128), 26, 70, '#170f1e', 0.5).spot(40, torsoY(118), 50, 14, '#170f1e', 0.24);
    b.fold([98, torsoY(134)], [84, torsoY(124)], [60, torsoY(114)], 7, 0.45).fold([116, torsoY(118)], [92, torsoY(108)], [66, torsoY(101)], 8, 0.5).fold([124, torsoY(107)], [104, torsoY(100)], [84, torsoY(94)], 7, 0.5);
    b.fold([150, torsoY(134)], [160, torsoY(120)], [188, torsoY(108)], 7, 0.4).fold([140, torsoY(110)], [170, torsoY(102)], [212, torsoY(97)], 8, 0.5).fold([236, torsoY(114)], [214, torsoY(104)], [190, torsoY(94)], 7, 0.35);
    // Tee, zip and pocket.
    const opening = [[0, torsoY(131)], [9, torsoY(137)], [22, torsoY(150)]] as const;
    b.shape([[0, 0], ...opening.slice().reverse()], light(c.outfitSecondary, 0.35)).shade([[0, -0.5], [1, 0]], false, [0, 0, 22, torsoY(136)]);
    b.line(opening, 5, dark(cloth, 0.55)).line(opening.map(([x, v]) => [x + 1.5, v] as const), 1.5, light(cloth, 0.45), 0.7);
    b.box(0, torsoY(131), 5, b.h, dark(cloth, 0.6)).box(0, torsoY(131), 2, b.h, light(c.straps, 0.55));
    b.line([[22, torsoY(108)], [44, torsoY(108)], [58, torsoY(95)]], 3.4, dark(cloth, 0.7), 0.9).line([[22, torsoY(107)], [44, torsoY(107)], [60, torsoY(95)]], 1.4, light(cloth, 0.45), 0.6);
    // Drawstring.
    b.line([[13, torsoY(142)], [15, torsoY(134)], [13, torsoY(126)]], 4, dark(c.outfitSecondary, 0.75)).line([[13, torsoY(142)], [15, torsoY(134)], [13, torsoY(126)]], 2.2, light(c.outfitSecondary, 0.3)).box(11, torsoY(126), 4, 7, light(c.straps, 0.5));
    ribs(b, 0, torsoY(92.4), w, 40, cloth);
    b.done();
    const a = onArm(ctx, 41, 35);
    a.box(0, 0, a.w, armY(41), cloth).strokes(cloth, 260, 20, 1.5, [0, 0, a.w, armY(41)]);
    a.box(0, armY(7), a.w, 24, c.outfitSecondary).box(0, armY(7) + 28, a.w, 5, c.accent).line([[0, armY(7)], [a.w, armY(7)]], 1.8, dark(cloth, 0.6), 0.8);
    for (const [at, k] of [[19, 0.4], [23, 0.55], [27, 0.6], [30.5, 0.6], [33.5, 0.55]] as const) a.fold([4, armY(at)], [a.w / 2, armY(at + 2.2)], [a.w - 4, armY(at - 1)], 6, k);
    ribs(a, 0, armY(36.4), a.w, armY(40.6) - armY(36.4), cloth);
    a.shade(ROUND_ARM, true);
    a.done();
  },
  'top.robe': (ctx, c) => {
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
    // Yoke, zip and pockets.
    b.box(0, 0, w, torsoY(139), c.outfitSecondary).strokes(c.outfitSecondary, 60, 14, 0.2, [0, 0, w, torsoY(139)]).line([[0, torsoY(139)], [w, torsoY(139)]], 2.4, dark(c.outfitSecondary, 0.75));
    b.box(0, 0, 8, h, dark(cloth, 0.45)).box(0, 0, 3, h, light(c.straps, 0.5)).line([[8.5, 0], [8.5, h]], 1.2, light(cloth, 0.4), 0.6);
    b.line([[40, torsoY(110)], [58, torsoY(98)]], 5, dark(cloth, 0.75)).line([[42, torsoY(110)], [60, torsoY(98)]], 1.6, c.accent);
    b.box(30, torsoY(135), 22, 9, c.accent).box(30, torsoY(135), 22, 2, light(c.accent, 0.4));
    b.spot(128, torsoY(122), 24, 84, '#170f1e', 0.5);
    ribs(b, 0, torsoY(93.4), w, 30, cloth);
    b.done();
    const a = onArm(ctx, 50, 43);
    a.box(0, 0, a.w, a.h, cloth).strokes(cloth, 160, 18, 0.1);
    rolls(a, armY(1), armY(46), 22);
    a.box(0, 0, a.w, armY(1), c.outfitSecondary);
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
};

// ---------------------------------------------------------------- bottoms

/** The part of the torso between the waist and the legs. */
function hips(ctx: CanvasRenderingContext2D, color: string, straps: string | null): void {
  const b = new Brush(ctx, BODY.torso, 31, [torsoY(108), BODY.torso[3]]);
  b.box(0, 0, b.w, b.h, color).strokes(color, 160, 14, 1.5, [0, torsoY(108), b.w, b.h]).shade([[0, -0.5], [0.5, -0.12], [1, -0.3]], false, [0, torsoY(105), b.w, b.h - torsoY(105)]);
  if (straps) b.trim([[0, torsoY(104.4)], [b.w, torsoY(104.4)]], 9, straps).box(0, torsoY(104.4) - 6, 9, 12, light(straps, 0.6));
  b.line([[1, torsoY(101)], [1, torsoY(86)]], 2, dark(color, 0.7), 0.8);
  b.done();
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
};

// ---------------------------------------------------------------- shoes and gloves

const SHOES: Record<string, Draw> = {
  'shoes.basic': (ctx, c, o) => {
    const shoe = c.shoes;
    // Socks, seen under anything short.
    const l = onLeg(ctx, 20, 0, 49);
    if ((o.bottom?.cuff ?? 99) > 20) ribs(l, 0, legY(19), l.w, 60, '#e4dfd2');
    l.box(0, legY(o.shoes!.top), l.w, 40, shoe).line([[0, legY(o.shoes!.top)], [l.w, legY(o.shoes!.top)]], 2, dark(shoe, 0.7));
    l.done();
    const f = new Brush(ctx, BODY.foot, 33);
    const rubber = '#e4dfd2';
    f.box(0, 0, f.w, f.h, shoe).strokes(shoe, 70, 10, 0.3).shade([[0, 0.25], [0.5, 0], [0.8, -0.35]]);
    f.lacing(f.w * 0.36, f.w * 0.62, 1, 17, 2, rubber, 2.6).line([[f.w * 0.3, 0], [f.w * 0.36, 26], [f.w * 0.66, 34]], 2, dark(shoe, 0.7), 0.9);
    f.shape([[8, 50], [40, 24], [48, 26], [18, 54]], c.accent).line([[8, 50], [40, 24]], 1.4, dark(c.accent, 0.6), 0.8);
    f.shape([[f.w * 0.76, 14], [f.w, 10], [f.w, 60], [f.w * 0.8, 60]], dark(rubber, 0.1)).box(0, f.h - 21, f.w, 21, rubber).line([[0, f.h - 21], [f.w, f.h - 21]], 1.6, dark(shoe, 0.7)).line([[0, f.h - 11], [f.w, f.h - 11]], 2, c.accent, 0.9).shade([[0, 0], [1, -0.4]], false, [0, f.h - 21, f.w, 21]);
    f.done();
    const s = new Brush(ctx, BODY.sole, 34);
    s.box(0, 0, 64, 64, dark(rubber, 0.45));
    for (let i = 4; i < 64; i += 8) s.line([[0, i], [32, i + 5], [64, i]], 2, dark(rubber, 0.75));
    s.done();
  },
  'shoes.boots': (ctx, c, o) => {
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
  },
};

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

const skirt: Draw = (ctx, c) => {
  const b = new Brush(ctx, BODY.skirt, 3);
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
  stand: (ctx, c, o) => {
    const h = new Brush(ctx, BODY.scarf, 37);
    const cloth = o.top!.id === 'top.padded' ? c.outfitSecondary : c.outfitPrimary;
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

/** Dresses the skin, from the inside out. */
export const paintClothes: Draw = (ctx, c, o) => {
  if (o.shoes) SHOES[o.shoes.id]?.(ctx, c, o);
  // Tucked into the boots, or hanging over the shoes.
  if (o.bottom) {
    BOTTOMS[o.bottom.id]!(ctx, c, o);
    if (o.shoes && o.shoes.top > o.bottom.cuff) SHOES[o.shoes.id]?.(ctx, c, o);
  }
  if (o.gloves) gloves(ctx, c, o);
  if (o.top) TOPS[o.top.id]!(ctx, c, o);
  if (o.skirt) skirt(ctx, c, o);
  if (o.collar) COLLARS[o.collar](ctx, c, o);
  if (o.hair === 'hair.swept') ribbon(ctx, c, o);
  if (o.skirt === 'tails') pouch(ctx, c, o);
};
