/**
 * Paints the PSX character's two textures with the 2D canvas API: no image
 * files. Clothes, skin and hair take the character's own tints.
 */
import type { FaceLayout } from '../placeholder/face';
import { HUMANOID_FACE_LAYOUT, HUMANOID_FACE_SPACE } from '../humanoid';
import { Brush, dark, light, mix } from './brush';
import { paintClothes, paintSkin } from './clothes';
import { flush, type PsxColors } from './colors';
import { BODY, BODY_SIZE, EAR_X, FACE_SCALE, FACE_TOP, HAIR, HAIR_SIZE } from './regions';
import type { Outfit } from './wear';

/** The man's features: heavier brows over narrower eyes. */
export const PSX_MAN_LAYOUT: FaceLayout = { ...HUMANOID_FACE_LAYOUT, eyeX: 23, browY: 92, mouthY: 160, featureScale: 0.5, style: 'realistic' };
/** Painted features instead of outlines, a little narrower set than on the Humanoid. */
export const PSX_FACE_LAYOUT: FaceLayout = { ...HUMANOID_FACE_LAYOUT, eyeX: 23, browY: 89, mouthY: 160, featureScale: 0.55, style: 'realistic' };

/** Large eyes, set lower and wider, over a small mouth. */
export const animeLayout = (own: FaceLayout): FaceLayout => ({ ...own, eyeX: 26, eyeY: own.eyeY + 3, browY: own.browY - 1, mouthY: own.mouthY + 2, featureScale: 0.78, style: 'anime' });

function face(ctx: CanvasRenderingContext2D, c: PsxColors, { figure, hair, beard, anime }: Outfit): void {
  const b = new Brush(ctx, BODY.face, 1);
  const man = figure === 'man';
  /** How strong the planes of the face are. */
  const k = anime ? 0.3 : 1;
  const [mid, y] = [b.w / 2, (cm: number) => (FACE_TOP - cm) * FACE_SCALE];
  const shadow = mix(flush(c.skin, 0.3), '#3a1a24', 0.5);
  b.darkTone = '#4a1c20';
  b.box(0, 0, b.w, b.h, c.skin);
  b.strokes(flush(c.skin, 0.15), 90, 14, 1.3, undefined, 0.04);
  // Shadow of the fringe, then the planes of the face.
  if (hair) b.shade([[0, -0.5], [0.16, -0.3], [0.33, 0]]);
  for (const s of [-1, 1]) {
    b.spot(mid + s * 66, y(165), 34, 60, shadow, 0.36 * k); // side of the face
    b.spot(mid + s * 108, y(168), 46, 130, shadow, 0.5 * k); // toward the ear
    b.spot(mid + s * 31, y(165.4), 20, 12, flush(c.skin, 0.6), (man ? 0.12 : 0.26) * k); // cheeks
    b.spot(mid + s * 40, y(160.6), 24, 13, shadow, 0.35 * k); // under the cheekbone
    b.spot(mid + s * 23, y(166.6), 15, 7, light(c.skin, 0.6), 0.5);
    b.spot(mid + s * 9, y(167), 6, 17, shadow, 0.28 * k); // beside the nose
  }
  b.spot(mid, y(174.6), 30, 14, light(c.skin, 0.6), 0.4);
  b.spot(mid, y(168), 4, 22, light(c.skin, 0.8), 0.55);
  b.spot(mid, y(159.2), 10, 6, light(c.skin, 0.6), 0.45);
  b.spot(mid, y(160.4), 11, 3.5, shadow, 0.4 * k);
  if (man) {
    // A stronger brow and cheekbones.
    for (const s of [-1, 1]) b.spot(mid + s * 24, y(170.6), 20, 8, shadow, 0.3).spot(mid + s * 46, y(162), 16, 22, shadow, 0.3);
  }
  if (beard) {
    const full = beard === 'beard.full';
    const [tone, k] = beard === 'beard.stubble' ? [mix(c.hair, c.skin, 0.35), 0.3] : [dark(c.hair, 0.15), full ? 0.95 : 0.7];
    for (const s of [-1, 1]) {
      b.spot(mid + s * 38, y(158.4), 38, 26, tone, k).spot(mid + s * 74, y(162), 24, 34, tone, k).spot(mid + s * 10, y(163), 14, 5, tone, k);
      if (full) {
        // Up the cheeks to the ears, and around the mouth.
        b.spot(mid + s * 88, y(165), 16, 34, tone, k).spot(mid + s * 80, y(160.4), 30, 30, tone, k);
        for (const [w, alpha] of [[13, 0.3], [7, 0.4]] as const) b.line([[mid + s * 5, y(163)], [mid + s * 17, y(162.4)], [mid + s * 27, y(160)]], w, tone, alpha);
        b.spot(mid + s * 38, y(158.6), 26, 22, tone, k).spot(mid + s * 56, y(160.4), 26, 22, tone, k * 0.8);
      }
    }
    if (full) b.spot(mid, y(156.8), 34, 16, tone, k);
    b.spot(mid, y(156.6), 40, 22, tone, k);
    if (beard !== 'beard.stubble') {
      const hairs = dark(c.hair, 0.5);
      for (let i = 0; i < 90; i++) {
        const a = (i / 89 - 0.5) * 2;
        const [x, v] = [mid + a * 80, y(156.6 + 4 * a * a + b.random() * 2.4)];
        b.line([[x, v], [x + a * 3, v + 8]], 1.4, i % 3 ? hairs : light(c.hair, 0.3), 0.5);
      }
    }
    b.spot(mid, y(160.6), 13, 4, mix(c.skin, '#c8504a', 0.2), 0.8); // clear of the lips
  }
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
  if (hair) for (const s of [-1, 1]) b.spot(mid + s * 128, y(176), 34, 62, dark(c.hair, 0.3), 1);
  b.done();
}

function throat(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const n = new Brush(ctx, BODY.neck, 9);
  n.darkTone = '#4a1c20';
  n.box(0, 0, n.w, n.h, c.skin).strokes(flush(c.skin, 0.2), 30, 14, 1.5, undefined, 0.1).shade([[0, -0.6], [0.5, -0.25], [1, -0.1]]).shade([[0, 0], [0.45, -0.05], [1, -0.5]], true);
  n.done();
}

/** Everything but the features of the face, which change while the character talks. */
export function paintBody(ctx: CanvasRenderingContext2D, colors: PsxColors, outfit: Outfit): void {
  ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
  face(ctx, colors, outfit);
  throat(ctx, colors);
  paintSkin(ctx, colors, outfit);
  paintClothes(ctx, colors, outfit);
  // The torso's middle line runs into its neighbor (under the hair), or skin color would bleed along it from afar.
  const [x, y, , h] = BODY.torso;
  ctx.drawImage(ctx.canvas, x, y, 1, h, x - 4, y, 4, h);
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

/** Hair that is turning gray, in streaks. */
const GRAYING = ['hair.halfup'];
/** Hair whose ends are cut unevenly. */
const UNEVEN = [...GRAYING, 'hair.sidetails'];
/** Finer strands, for smooth hair. */
const SMOOTH = ['hair.sidetails'];

/** 0 to 1: how close hair is to black. Warm light would turn it brown. */
const dim = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  const most = Math.max(n >> 16, (n >> 8) & 255, n & 255);
  return Math.min(1, Math.max(0, 2 - most / 45));
};

export function paintHair(ctx: CanvasRenderingContext2D, colors: PsxColors, id = ''): void {
  ctx.clearRect(0, 0, HAIR_SIZE, HAIR_SIZE);
  const base = colors.hair;
  const gray = GRAYING.includes(id) ? mix(base, '#e9e6f2', 0.8) : null;
  const warm = gray ? mix(base, '#dcd8ea', 0.6) : mix(mix('#ffc890', light(base, 0.6), 0.5), mix(base, '#a3a8b8', 0.45), dim(base));
  const cap = new Brush(ctx, HAIR.cap, 20);
  cap.lightTone = warm;
  cap.box(0, 0, cap.w, cap.h, dark(base, 0.12)).strokes(base, 420, 34, Math.PI / 2, undefined, 0.5);
  // A band of light around the head, and darker roots and nape.
  cap.shade([[0, -0.15], [0.3, 0.02], [0.45, 0.3], [0.6, 0.04], [1, -0.4]]).strokes(base, 160, 30, Math.PI / 2, undefined, 0.35);
  cap.shade([[0, 0], [0.6, 0], [1, -0.3]], true);
  if (gray) {
    // One broad streak down the back and finer ones over the top.
    cap.shape([[cap.w - 5, 0], [cap.w, 0], [cap.w, 96], [cap.w - 9, 60]], gray);
    for (const [x, from, to, w] of [[238, 20, 100, 2], [214, 30, 90, 1.6], [150, 8, 64, 2], [96, 20, 96, 1.6], [52, 6, 70, 2.4], [30, 14, 96, 3.4], [22, 30, 100, 1.6]] as const) cap.line([[x, from], [x + 3, (from + to) / 2], [x, to]], w, gray, 0.8);
  }
  cap.done();

  const tail = new Brush(ctx, HAIR.tail, 21);
  tail.lightTone = warm;
  tail.box(0, 0, tail.w, tail.h, dark(base, 0.12)).strokes(base, 300, 44, Math.PI / 2, undefined, 0.5);
  tail.shade([[0, -0.5], [0.16, 0], [0.32, 0.32], [0.5, 0], [0.7, 0.14], [1, -0.3]]);
  for (const x of [6, 31, 47, 78, 99]) tail.fold([x, 8], [x + 7, 70], [x - 4, 146], 4 + (x % 3) * 2, SMOOTH.includes(id) ? 0.16 : 0.4);
  if (gray) {
    // Lighter toward the ends, which are cut unevenly.
    tail.shade([[0, 0], [1, 0]]);
    ctx.globalAlpha = 0.45;
    tail.strokes(gray, 60, 60, Math.PI / 2, [0, 40, tail.w, tail.h - 40], 0.9);
    ctx.globalAlpha = 1;
    for (const x of [104, 92, 60, 24]) tail.line([[x, 10], [x + 3, 70], [x - 1, 140]], x > 100 ? 7 : 2, gray, 0.75);
  }
  tail.done();
  if (UNEVEN.includes(id)) {
    const [tx, ty, tw, th] = HAIR.tail;
    for (let x = 0; x < tw; x += 14) {
      ctx.save();
      ctx.beginPath();
      const deep = 22 + ((x * 7) % 5) * 6;
      ctx.moveTo(tx + x, ty + th);
      ctx.lineTo(tx + x + 6, ty + th - deep);
      ctx.lineTo(tx + Math.min(tw, x + 13), ty + th);
      ctx.clip();
      ctx.clearRect(tx + x, ty + th - deep, 14, deep);
      ctx.restore();
    }
  }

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
      const tone = gray && (i === 3 ? s % 4 : s % 9 === 8) ? mix(gray, base, 0.35 * locks.random()) : s < 14 ? dark(base, 0.4) : locks.random() < 0.5 ? dark(base, 0.1) : mix(base, warm, 0.2);
      const bend = (x0 + x1) / 2 + 2;
      locks.shape([[x0 - thick, -2], [bend - thick * 0.9, end * 0.5], [x1, end], [bend + thick * 0.9, end * 0.5], [x0 + thick, -2]], tone);
    }
  }
  // Light only where there is hair.
  ctx.globalCompositeOperation = 'source-atop';
  locks.shade([[0, -0.4], [0.25, 0], [0.42, 0.26], [0.6, 0], [1, -0.12]]);
  locks.done();
}

/** The hair's texture for a character without any. */
export function paintScalp(ctx: CanvasRenderingContext2D, c: PsxColors): void {
  const b = new Brush(ctx, [0, 0, HAIR_SIZE, HAIR_SIZE], 15);
  b.darkTone = '#4a1c20';
  b.box(0, 0, b.w, b.h, c.skin);
  b.done();
}
