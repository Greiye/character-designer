/**
 * Paints the PSX character's two textures with the 2D canvas API: no image
 * files. Clothes, skin and hair take the character's own tints.
 */
import type { CharacterData } from '../../core';
import type { FaceLayout } from '../placeholder/face';
import { HUMANOID_FACE_LAYOUT, HUMANOID_FACE_SPACE } from '../humanoid';
import { placeholderRegistry } from '../placeholder/registry';
import { Brush, dark, light, mix } from './brush';
import { ARM_SPAN, BODY, BODY_SIZE, EAR_X, FACE_SCALE, FACE_TOP, HAIR, HAIR_SIZE, LEG_SPAN, TORSO_SPAN } from './regions';

/** Painted features instead of outlines, a little narrower set than on the Humanoid. */
export const PSX_FACE_LAYOUT: FaceLayout = { ...HUMANOID_FACE_LAYOUT, eyeX: 23, browY: 89, mouthY: 160, featureScale: 0.55, style: 'realistic' };

const DEFAULTS: Record<string, string> = Object.fromEntries(placeholderRegistry.tintChannels.map((c) => [c.id, c.default]));
export const PSX_TINTS = ['skin', 'hair', 'eyes', 'outfitPrimary', 'outfitSecondary', 'pants', 'shoes', 'gloves', 'straps', 'accent'] as const;
export type PsxColors = Record<(typeof PSX_TINTS)[number], string>;
export const psxColors = (tints: CharacterData['tints']): PsxColors => Object.fromEntries(PSX_TINTS.map((id) => [id, tints[id] ?? DEFAULTS[id]!])) as PsxColors;

const flush = (skin: string, k: number) => mix(skin, '#c8504a', k);

function face(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const b = new Brush(ctx, BODY.face, 1);
  const [mid, y] = [b.w / 2, (cm: number) => (FACE_TOP - cm) * FACE_SCALE];
  const shadow = mix(flush(c.skin, 0.3), '#3a1a24', 0.5);
  b.darkTone = '#4a1c20';
  b.box(0, 0, b.w, b.h, c.skin);
  b.strokes(flush(c.skin, 0.15), 90, 14, 1.3, undefined, 0.04);
  // Shadow of the fringe, then the planes of the face.
  b.shade([[0, -0.5], [0.16, -0.3], [0.33, 0]]);
  for (const s of [-1, 1]) {
    b.spot(mid + s * 66, y(165), 34, 60, shadow, 0.36); // side of the face
    b.spot(mid + s * 108, y(168), 46, 130, shadow, 0.5); // toward the ear
    b.spot(mid + s * 31, y(165.4), 20, 12, flush(c.skin, 0.6), 0.26); // cheeks
    b.spot(mid + s * 40, y(160.6), 24, 13, shadow, 0.35); // under the cheekbone
    b.spot(mid + s * 23, y(166.6), 15, 7, light(c.skin, 0.6), 0.5);
    b.spot(mid + s * 9, y(167), 6, 17, shadow, 0.28); // beside the nose
  }
  b.spot(mid, y(174.6), 30, 14, light(c.skin, 0.6), 0.4);
  b.spot(mid, y(168), 4, 22, light(c.skin, 0.8), 0.55);
  b.spot(mid, y(159.2), 10, 6, light(c.skin, 0.6), 0.45);
  b.spot(mid, y(160.4), 11, 3.5, shadow, 0.4);
  // Ears.
  for (const s of [-1, 1]) {
    const x = mid + s * EAR_X;
    b.spot(x + s * 5, y(166), 13, 24, shadow, 0.7).spot(x, y(166.3), 9, 19, light(c.skin, 0.15), 1).spot(x, y(166.3), 8, 17, c.skin, 1);
    b.line([[x - s * 5, y(165.6)], [x - s * 4, y(168)], [x + s, y(168.7)], [x + s * 5, y(167.4)], [x + s * 3, y(164.8)], [x - s * 2, y(163.9)]], 2, shadow, 0.75);
    b.line([[x - s, y(167.2)], [x + s * 2, y(166.4)], [x - s, y(165)]], 2, shadow, 0.6);
  }
  // Under the jaw.
  b.shade([[0, 0], [1, -0.55]], false, [0, y(158.4), b.w, b.h - y(158.4)]);
  // Hair roots behind the temples, so no skin shows beside the hair.
  for (const s of [-1, 1]) b.spot(mid + s * 128, y(176), 34, 62, dark(c.hair, 0.3), 1);
  b.done();
}

function torso(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const b = new Brush(ctx, BODY.torso, 2);
  const [top, bottom] = TORSO_SPAN;
  const y = (cm: number) => ((top - cm) / (top - bottom)) * b.h;
  const cloth = c.outfitPrimary;
  const { w } = b;
  // Jacket.
  b.box(0, 0, w, y(119), cloth).strokes(cloth, 260, 22, 1.4, [0, 0, w, y(119)]);
  b.shade([[0, 0.16], [0.35, 0.05], [0.52, -0.1], [0.7, 0], [1, -0.35]], false, [0, 0, w, y(119)]);
  b.spot(44, y(129), 34, 22, '#fff0d2', 0.24).spot(44, y(121), 46, 11, '#170f1e', 0.5); // chest, and the shadow below it
  b.spot(128, y(130), 26, 60, '#170f1e', 0.55); // under the arm
  b.fold([84, y(136)], [66, y(128)], [30, y(121)], 7).fold([112, y(130)], [92, y(124)], [70, y(119)], 6).fold([150, y(134)], [158, y(126)], [176, y(119)], 7, 0.4).fold([236, y(137)], [216, y(128)], [200, y(119)], 7, 0.4);
  b.line([[226, 0], [232, y(119)]], 1.6, dark(cloth, 0.7), 0.8).line([[228, 0], [234, y(119)]], 1, light(cloth, 0.5), 0.35);
  // Open neck: skin, linen, then the jacket's border.
  const neckline = [[0, y(126)], [22, y(132)], [48, y(140)], [70, y(149)]] as const;
  b.shape([[0, 0], ...neckline.slice().reverse(), [0, y(126)]], c.skin);
  b.shape([[0, 0], ...neckline.slice().reverse(), [0, y(126)]], 'rgba(60,20,30,0.18)');
  b.spot(0, y(128), 9, 26, '#4a1a28', 0.5).spot(24, y(137), 18, 12, light(c.skin, 0.5), 0.4).line([[4, y(143.5)], [48, y(145)]], 4, light(c.skin, 0.5), 0.4);
  const linen = mix(c.outfitSecondary, '#efe6d2', 0.6);
  b.line([[0, y(128.6)], [24, y(133.6)], [52, y(142)], [72, y(150)]], 9, dark(linen, 0.35)).line([[0, y(129)], [24, y(134)], [50, y(142)], [70, y(150)]], 6, linen);
  for (let i = 0; i < 7; i++) b.line([[6 + i * 8, y(129.4 + i * 1.9)], [9 + i * 8, y(131.6 + i * 1.9)]], 1.2, dark(linen, 0.5), 0.6);
  b.trim([[0, y(125)], [24, y(130.6)], [54, y(139.4)], [78, y(149)]], 9, c.outfitSecondary, 13);
  // Corset belt.
  const leather = c.straps;
  const [t, u] = [y(119.5), y(106)];
  b.box(0, t, w, u - t, leather).strokes(leather, 150, 12, 0.2, [0, t, w, u - t], 0.3);
  b.shade([[0, 0.3], [0.2, 0.08], [0.6, -0.1], [1, -0.45]], false, [0, t, w, u - t]);
  for (const x of [52, 100, 150, 204]) b.line([[x, t], [x + 2, u]], 1.8, dark(leather, 0.75), 0.9).line([[x + 2.4, t], [x + 4.4, u]], 1.2, light(leather, 0.4), 0.45);
  b.box(0, t, 15, u - t, dark(leather, 0.65)).lacing(3, 17, t + 7, u - 7, 4, mix(c.accent, '#efe6d2', 0.25));
  b.trim([[0, t], [w, t]], 4.5, c.outfitSecondary).trim([[0, u], [w, u]], 4.5, c.outfitSecondary);
  // Hips, seen between the skirt's edges.
  b.box(0, u + 4, w, b.h - u, c.pants).strokes(c.pants, 120, 14, 1.5, [0, u + 4, w, b.h - u]).shade([[0, -0.6], [0.4, -0.15], [1, -0.1]], false, [0, u + 4, w, b.h - u - 4]);
  b.done();
}

function skirt(ctx: CanvasRenderingContext2D, c: PsxColors): void {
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
}

function arm(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const b = new Brush(ctx, BODY.arm, 4);
  const [from, to] = ARM_SPAN;
  const y = (d: number) => ((d - from) / (to - from)) * b.h;
  const { w, h } = b;
  /** Lit from above: the top of the arm is at the left and right edges. */
  const round = [[0, 0.22], [0.25, 0.04], [0.5, -0.42], [0.75, -0.05], [1, 0.22]] as const;
  // Puffed sleeve.
  const sleeve = c.outfitPrimary;
  b.box(0, 0, w, y(15), sleeve).strokes(sleeve, 150, 20, 1.5, [0, 0, w, y(15)]);
  for (let i = 0; i < 8; i++) {
    const x = 6 + i * 16;
    b.fold([x, y(-3)], [x + 5, y(5)], [x + 1, y(14)], 6 + (i % 3) * 2, 0.5);
  }
  b.shade([[0, 0], [0.6, 0.1], [1, -0.4]], false, [0, 0, w, y(14)]);
  // Bare arm.
  b.box(0, y(15), w, y(24) - y(15), c.skin).strokes(flush(c.skin, 0.2), 40, 14, 1.5, [0, y(15), w, y(24) - y(15)], 0.1);
  b.shade([[0, -0.55], [0.35, -0.05], [1, 0]], false, [0, y(15.4), w, y(24) - y(15.4)]);
  b.trim([[0, y(14.4)], [w, y(14.4)]], 9, c.outfitSecondary, 14);
  // Long glove, laced along the outside.
  const glove = c.gloves;
  b.box(0, y(24), w, h, glove).strokes(glove, 200, 16, 1.5, [0, y(24), w, h], 0.22);
  for (const [d, k] of [[29, 0.5], [31, 0.4], [33.5, 0.45], [47, 0.4], [49.5, 0.45]] as const) b.fold([20, y(d)], [w / 2, y(d + 2)], [w - 16, y(d - 0.6)], 5, k);
  b.trim([[0, y(24.6)], [w, y(24.6)]], 6, c.straps);
  b.shape([[w - 30, y(35)], [w - 12, y(35)], [w - 15, h], [w - 27, h]], dark(glove, 0.6)).lacing(w - 29, w - 13, y(36), y(50), 6, mix(c.straps, '#e8d8b8', 0.45));
  for (const d of [37, 44]) {
    b.trim([[0, y(d)], [w - 34, y(d)]], 6, c.straps);
    b.box(18, y(d) - 5, 11, 10, dark(c.outfitSecondary, 0.6)).box(20, y(d) - 3, 7, 6, light(c.outfitSecondary, 0.3)).box(22, y(d) - 1, 3, 2, dark(c.straps, 0.6));
  }
  b.shade(round, true);
  b.done();

  const p = new Brush(ctx, BODY.hand, 5);
  p.box(0, 0, p.w, p.h, c.skin).box(0, 0, p.w, 38, glove).strokes(glove, 40, 8, 1.5, [0, 0, p.w, 38], 0.25);
  p.trim([[0, 38], [p.w, 38]], 4, c.straps);
  p.shade([[0, 0], [1, -0.25]], false, [0, 41, p.w, p.h - 41]);
  // Fingers, on the back (both edges) and the palm (middle).
  for (const x of [1, 9, 55, 63, 25, 32, 39]) p.line([[x, 52], [x, p.h]], 1.8, mix(flush(c.skin, 0.4), '#3a1420', 0.5), 0.7);
  for (const x of [5, 13, 51, 59]) p.spot(x, p.h - 5, 2.6, 5, light(flush(c.skin, 0.2), 0.6), 0.9).spot(x, 50, 3, 4, flush(c.skin, 0.6), 0.4);
  p.done();
}

function leg(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const b = new Brush(ctx, BODY.leg, 6);
  const [top, bottom] = LEG_SPAN;
  const y = (cm: number) => ((top - cm) / (top - bottom)) * b.h;
  const { w, h } = b;
  b.box(0, 0, w, y(46), c.pants).strokes(c.pants, 200, 24, 1.55, [0, 0, w, y(46)]);
  // Knee, and creases above and behind it. The front is at both edges.
  for (const x of [0, w]) b.spot(x, y(54), 17, 17, '#fff0d2', 0.28).spot(x, y(74), 15, 50, '#fff0d2', 0.16);
  for (const [d, k] of [[62, 0.4], [57.5, 0.55], [53, 0.6], [49.5, 0.6]] as const) b.fold([w * 0.24, y(d - 1)], [w / 2, y(d + 2)], [w * 0.78, y(d - 1.4)], 6, k);
  b.fold([w * 0.1, y(82)], [w * 0.2, y(76)], [w * 0.4, y(72)], 7, 0.35).fold([w * 0.92, y(84)], [w * 0.8, y(76)], [w * 0.62, y(73)], 7, 0.35);
  b.line([[w * 0.28, 0], [w * 0.27, y(46)]], 1.6, dark(c.pants, 0.7), 0.7).line([[w * 0.28 + 2, 0], [w * 0.27 + 2, y(46)]], 1, light(c.pants, 0.4), 0.4);
  // Thigh strap.
  b.trim([[0, y(70)], [w, y(70)]], 7, c.straps);
  b.box(w * 0.2, y(70) - 6, 13, 12, dark(c.outfitSecondary, 0.6)).box(w * 0.2 + 2, y(70) - 4, 9, 8, light(c.outfitSecondary, 0.3)).box(w * 0.2 + 5, y(70) - 1.5, 4, 3, dark(c.straps, 0.6));
  b.shade([[0, -0.25], [0.35, -0.1], [0.9, 0], [1, -0.35]], false, [0, 0, w, y(46.6)]);
  // Tall boot with a folded cuff.
  const boot = c.shoes;
  b.box(0, y(47), w, h, boot).strokes(boot, 260, 18, 1.5, [0, y(47), w, h], 0.26);
  b.shade([[0, 0.25], [1, 0.04]], false, [0, y(47), w, y(38.6) - y(47)]);
  b.shade([[0, -0.6], [0.25, 0]], false, [0, y(38.4), w, y(20) - y(38.4)]);
  b.trim([[0, y(38.8)], [w, y(38.8)]], 5, c.outfitSecondary);
  for (const [d, k] of [[31, 0.4], [20, 0.5], [16.5, 0.6], [13, 0.6]] as const) b.fold([w * 0.16, y(d)], [w * 0.4, y(d - 2)], [w * 0.8, y(d + 0.8)], 6, k);
  // Laced up the front: half of it at each edge.
  b.box(0, y(36.5), 9, h, dark(boot, 0.65)).box(w - 9, y(36.5), 9, h, dark(boot, 0.65));
  const cord = mix(c.straps, '#e8d8b8', 0.55);
  b.lacing(-10, 10, y(35.5), y(8), 9, cord, 2.4).lacing(w - 10, w + 10, y(35.5), y(8), 9, cord, 2.4);
  b.trim([[0, y(25)], [w, y(25)]], 5, c.straps);
  // Rounds the leg: dark behind and inside.
  b.shade([[0, 0.1], [0.25, 0], [0.5, -0.38], [0.78, -0.3], [1, 0.1]], true);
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
}

function bits(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const n = new Brush(ctx, BODY.neck, 9);
  n.darkTone = '#4a1c20';
  n.box(0, 0, n.w, n.h, c.skin).strokes(flush(c.skin, 0.2), 30, 14, 1.5, undefined, 0.1).shade([[0, -0.6], [0.5, -0.25], [1, -0.1]]).shade([[0, 0], [0.45, -0.05], [1, -0.5]], true);
  n.done();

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

  const r = new Brush(ctx, BODY.ribbon, 12);
  r.box(0, 0, 64, 64, c.accent).strokes(c.accent, 40, 14, 0.1, undefined, 0.25).fold([0, 38], [30, 34], [64, 24], 6).fold([0, 44], [30, 50], [64, 58], 6).shade([[0, -0.5], [0.4, 0], [1, 0.15]], true);
  r.line([[0, 18], [64, 18]], 1.5, dark(c.accent, 0.7), 0.7);
  r.done();

  const p = new Brush(ctx, BODY.pouch, 13);
  p.box(0, 0, p.w, p.h, c.straps).strokes(c.straps, 60, 10, 1, undefined, 0.3).shade([[0, 0.2], [0.5, 0], [1, -0.4]]);
  const flap = [[0, 22], [16, 30], [48, 30], [64, 22]] as const;
  p.shape([[0, 0], [64, 0], ...flap.slice().reverse()], light(c.straps, 0.1)).line(flap.map(([x, y]) => [x, y + 1.6]), 3, dark(c.straps, 0.85)).line(flap.map(([x, y]) => [x, y - 3]), 1.2, light(c.straps, 0.55), 0.8);
  p.box(27, 22, 10, 15, dark(c.outfitSecondary, 0.6)).box(29, 24, 6, 11, light(c.outfitSecondary, 0.3));
  p.done();
}

/** Everything but the features of the face, which change while the character talks. */
export function paintBody(ctx: CanvasRenderingContext2D, colors: PsxColors): void {
  ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
  for (const part of [face, torso, skirt, arm, leg, bits]) part(ctx, colors);
}

/** Lays a face drawn in the Humanoid's face space over the painted head. */
export function placeFace(ctx: CanvasRenderingContext2D, drawn: CanvasImageSource): void {
  const { cmPerUnit, centerY } = HUMANOID_FACE_SPACE;
  const size = 256 * cmPerUnit * FACE_SCALE;
  const [x, y, w, h] = BODY.face;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(drawn, x + w / 2 - size / 2, y + (FACE_TOP - centerY) * FACE_SCALE - size / 2, size, size);
  ctx.restore();
}

export function paintHair(ctx: CanvasRenderingContext2D, colors: PsxColors): void {
  ctx.clearRect(0, 0, HAIR_SIZE, HAIR_SIZE);
  const base = colors.hair;
  const warm = mix('#ffc890', light(base, 0.6), 0.5);
  const cap = new Brush(ctx, HAIR.cap, 20);
  cap.lightTone = warm;
  cap.box(0, 0, cap.w, cap.h, dark(base, 0.12)).strokes(base, 420, 34, Math.PI / 2, undefined, 0.5);
  // A band of light around the head, and darker roots and nape.
  cap.shade([[0, -0.15], [0.3, 0.02], [0.45, 0.3], [0.6, 0.04], [1, -0.4]]).strokes(base, 160, 30, Math.PI / 2, undefined, 0.35);
  cap.shade([[0, 0], [0.6, 0], [1, -0.3]], true);
  cap.done();

  const tail = new Brush(ctx, HAIR.tail, 21);
  tail.lightTone = warm;
  tail.box(0, 0, tail.w, tail.h, dark(base, 0.12)).strokes(base, 300, 44, Math.PI / 2, undefined, 0.5);
  tail.shade([[0, -0.5], [0.16, 0], [0.32, 0.32], [0.5, 0], [0.7, 0.14], [1, -0.3]]);
  for (const x of [6, 31, 47, 78, 99]) tail.fold([x, 8], [x + 7, 70], [x - 4, 146], 4 + (x % 3) * 2, 0.4);
  tail.done();

  const locks = new Brush(ctx, HAIR.locks, 22);
  locks.lightTone = warm;
  const width = locks.w / 4;
  for (let i = 0; i < 4; i++) {
    // Each lock is a bundle of tapering strands.
    for (let s = 0; s < 34; s++) {
      const x0 = i * width + 5 + locks.random() * (width - 10);
      const end = locks.h * (0.62 + 0.36 * locks.random());
      const x1 = i * width + width / 2 + (x0 - i * width - width / 2) * (0.75 - 0.4 * (end / locks.h)) + (locks.random() - 0.5) * 5;
      const thick = 2.6 + locks.random() * 2.4;
      const tone = s < 14 ? dark(base, 0.4) : locks.random() < 0.5 ? dark(base, 0.1) : mix(base, warm, 0.2);
      const bend = (x0 + x1) / 2 + 2;
      locks.shape([[x0 - thick, -2], [bend - thick * 0.9, end * 0.5], [x1, end], [bend + thick * 0.9, end * 0.5], [x0 + thick, -2]], tone);
    }
  }
  // Light only where there is hair.
  ctx.globalCompositeOperation = 'source-atop';
  locks.shade([[0, -0.4], [0.25, 0], [0.42, 0.26], [0.6, 0], [1, -0.12]]);
  locks.done();
}
