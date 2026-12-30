/** Paints the low-poly anime look: soft pink skin, cel-shaded clothes, hair in clumps with cut tips. No light falls on it, so all shading is here. */
import { Brush, celPaint, mix, withAlpha } from '../psx/brush';
import { paintClothes, paintSkin } from '../psx/clothes';
import { onArm, onTorso, torsoLine } from '../psx/cloth';
import type { PsxColors } from '../psx/colors';
import { BODY, BODY_SIZE, EAR_X, FACE_SCALE, FACE_TOP, HAIR_SIZE, armY, torsoY, type Region } from '../psx/regions';
import type { Outfit } from '../psx/wear';
import { EARS_OUT, FRINGED, LOCKS } from './hair';

type Ctx = CanvasRenderingContext2D;
type Points = readonly (readonly [number, number])[];

/** `color` as if light of another color fell on it. */
export const under = (color: string, light: readonly [number, number, number]): string => {
  const n = parseInt(color.slice(1), 16);
  return `#${light.map((k, i) => Math.round(((n >> (16 - 8 * i)) & 255) * k).toString(16).padStart(2, '0')).join('')}`;
};
export const blushed = (skin: string, k: number) => mix(skin, under(mix(skin, '#ff9d8c', 0.4), [0.9, 0.66, 0.66]), k);
const clothShadow = (cloth: string, k = 1) => mix(cloth, under(cloth, [0.76, 0.72, 0.88]), k);

const HAIR_TONES = (hair: string) => ({ base: hair, dark: under(mix(hair, '#a04a70', 0.08), [0.87, 0.77, 0.83]), deep: under(hair, [0.62, 0.48, 0.58]), light: mix(hair, '#fff4ee', 0.42) });

function face(ctx: Ctx, c: PsxColors, { figure, hair, beard }: Outfit): void {
  const b = new Brush(ctx, BODY.face, 1);
  const [mid, y] = [b.w / 2, (cm: number) => (FACE_TOP - cm) * FACE_SCALE];
  b.box(0, 0, b.w, b.h, c.skin);
  for (const s of [-1, 1]) {
    b.spot(mid + s * 112, y(164), 62, 150, blushed(c.skin, 1), 0.5);
    b.spot(mid + s * 40, y(162.8), 20, 11, '#f0685f', 0.3);
    for (const [dx, dy] of [[-7, 0], [0, 0.6], [7, 1.2]] as const) b.line([[mid + s * (40 + dx) + 2.5, y(163.2) - dy], [mid + s * (40 + dx) - 2.5, y(162.5) - dy]], 1.1, '#e0605c', 0.3);
  }
  // Shade under the fringe: an edge, not a gradient.
  if (FRINGED(hair)) {
    const line: [number, number][] = [];
    for (let i = 0; i <= 12; i++) line.push([(i / 12) * b.w, y(i % 2 ? 171.4 : 173.4)]);
    b.shape([[0, 0], [b.w, 0], ...line.reverse()], blushed(c.skin, 0.45));
  }
  b.spot(mid, y(157), 26, 8, blushed(c.skin, 1), 0.4);
  if (beard) {
    const tone = mix(c.skin, c.hair, beard === 'beard.stubble' ? 0.28 : 0.92);
    const [cheek, low] = beard === 'beard.full' ? [166.5, 164.6] : [161.4, 160.8];
    const half: [number, number][] = [[0, y(162.6)], [13, y(162.8)], [24, y(161)], [44, y(low - 2.6)], [70, y(low)], [96, y(cheek)], [128, y(cheek)], [128, b.h], [0, b.h]];
    for (const s of [-1, 1]) b.shape(half.map(([x, v]) => [mid + s * x, v] as const), tone);
    if (beard !== 'beard.stubble') for (const [x, v] of [[-34, 158.4], [-16, 157.4], [6, 157.2], [26, 158]] as const) b.line([[mid + x, y(v)], [mid + x * 0.9, y(v - 1.6)]], 1.6, HAIR_TONES(c.hair).deep, 0.7);
    b.shape([[mid - 15, y(161.6)], [mid + 15, y(161.6)], [mid + 10, y(159.4)], [mid - 10, y(159.4)]], c.skin);
  }
  if (EARS_OUT.includes(hair)) for (const s of [-1, 1]) {
    const x = mid + s * EAR_X;
    b.spot(x, y(166.4), 15, 26, c.skin, 1).line([[x - s * 4, y(165)], [x - s, y(168.4)], [x + s * 5, y(168)], [x + s * 2, y(165.4)]], 2, blushed(c.skin, 1), 0.9);
  }
  // Under the jaw.
  b.box(0, y(figure === 'man' ? 155.2 : 156.2) + 1, b.w, b.h, blushed(c.skin, 0.5)).done();
}

function throat(ctx: Ctx, c: PsxColors): void {
  const n = new Brush(ctx, BODY.neck, 9);
  n.box(0, 0, n.w, n.h, c.skin).shape([[0, 0], [n.w, 0], [n.w, n.h], [n.w * 0.55, n.h * 0.7], [0, n.h * 0.56]], blushed(c.skin, 0.5)).done();
}

/** Large folds with hard edges, as on a shirt several sizes too big. */
function tee(ctx: Ctx, c: PsxColors): void {
  const cloth = c.outfitPrimary;
  const [shade, deep, trim] = [clothShadow(cloth, 0.72), clothShadow(cloth, 1), under(mix(cloth, c.outfitSecondary, 0.5), [0.7, 0.66, 0.84])];
  const b = onTorso(ctx, 82, 40);
  const { w, h } = b;
  const at = (...points: [number, number][]) => torsoLine(...points);
  b.box(0, 0, w, h, cloth);
  for (const fold of [
    // Under the chest, a broad shadow that breaks into folds running down to the hip.
    at([128, 140], [104, 134], [78, 132], [40, 127], [0, 129], [0, 117], [22, 120], [48, 114], [30, 106], [62, 112], [80, 106], [58, 95], [44, 89], [82, 97], [102, 104], [98, 94], [86, 84], [128, 84]),
    at([0, 101], [18, 96], [36, 86], [18, 89], [0, 91]),
    at([128, 139], [152, 130], [178, 118], [160, 119], [186, 104], [160, 108], [168, 90], [146, 102], [128, 112]),
    at([w, 136], [226, 126], [206, 108], [222, 110], [212, 92], [236, 104], [w, 96]),
  ]) b.shape(fold, shade);
  b.shape(at([128, 134], [114, 122], [104, 112], [116, 114], [112, 96], [128, 92], [144, 98], [140, 114], [152, 112], [142, 124]), deep);
  // Crew neck, and a line above the hem.
  b.shape([[0, 0], [0, torsoY(143)], [30, torsoY(143.2)], [56, torsoY(145)], [84, 0]], c.skin).line([[0, torsoY(142.5)], [31, torsoY(142.7)], [60, torsoY(144.8)], [89, torsoY(149.2)]], 4, trim).line([[8, torsoY(145)], [40, torsoY(145.8)]], 1.6, blushed(c.skin, 1), 0.5).box(0, 0, w, 3, trim);
  b.line([[0, torsoY(86.6)], [w, torsoY(86.6)]], 2.6, trim).done();

  const a = onArm(ctx, 23, 41);
  a.box(0, 0, a.w, a.h, cloth).shape([[a.w * 0.36, 0], [a.w * 0.3, armY(8)], [a.w * 0.42, armY(7)], [a.w * 0.34, armY(17)], [a.w * 0.48, armY(12)], [a.w * 0.5, a.h], [a.w * 0.78, a.h], [a.w * 0.72, armY(10)], [a.w * 0.8, armY(4)], [a.w * 0.7, 0]], shade);
  a.shape([[0, armY(3)], [a.w * 0.16, armY(9)], [a.w * 0.05, armY(8)]], shade).line([[0, armY(20.4)], [a.w, armY(20.4)]], 2.4, trim).done();
}

export function paintBody(ctx: Ctx, colors: PsxColors, outfit: Outfit): void {
  ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
  face(ctx, colors, outfit);
  throat(ctx, colors);
  celPaint(() => {
    paintSkin(ctx, colors, outfit);
    paintClothes(ctx, colors, outfit);
  });
  if (outfit.top?.id === 'top.tee') tee(ctx, colors);
  const [x, y, , h] = BODY.torso;
  ctx.drawImage(ctx.canvas, x, y, 1, h, x - 4, y, 4, h);
}

// ---------------------------------------------------------------- hair

/** One clump of hair from its root to its tip. */
function clump(ctx: Ctx, x: number, w: number, y: number, tip: Points[number], color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x, y + (tip[1] - y) * 0.6, x + w * 0.1, y + (tip[1] - y) * 0.85, tip[0], tip[1]);
  ctx.bezierCurveTo(x + w, y + (tip[1] - y) * 0.8, x + w, y + (tip[1] - y) * 0.5, x + w, y);
  ctx.closePath();
  ctx.fill();
}

const GRAYING = ['hair.halfup'];

export function paintHair(ctx: Ctx, colors: PsxColors, id = ''): void {
  ctx.clearRect(0, 0, HAIR_SIZE, HAIR_SIZE);
  const tone = HAIR_TONES(colors.hair);
  const gray = GRAYING.includes(id) ? mix(colors.hair, '#e9e6f2', 0.75) : null;
  /** Fine lines along the hair. */
  const lines = (b: Brush, count: number, from: number, to: number, seed: number) => {
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5 + 0.7 * Math.sin(i * 2.4 + seed)) / count) * b.w;
      const [y0, y1] = [from + (((i * 37) % 10) / 10) * 0.25, to - (((i * 23) % 10) / 10) * 0.3];
      b.line([[x, b.h * y0], [x + 2 * Math.sin(i), b.h * y1]], 1 + (i % 3) * 0.8, i % 5 === 0 ? tone.deep : i % 3 ? tone.dark : tone.light, i % 5 ? 0.26 : 0.16);
    }
  };

  const cap = new Brush(ctx, LOCKS.cap, 20);
  cap.box(0, 0, cap.w, cap.h, tone.base);
  lines(cap, 30, 0, 1, 1);
  // The shine: a band around the head with a ragged edge.
  if (id !== 'hair.buzz' && id !== 'hair.afro') {
    const shine: [number, number][] = [];
    for (let i = 0; i <= 28; i++) shine.push([(i / 28) * cap.w, cap.h * (i % 2 ? 0.3 : 0.4 + 0.05 * Math.sin(i * 3))]);
    for (let i = 28; i >= 0; i--) shine.push([(i / 28) * cap.w, cap.h * (i % 2 ? 0.44 : 0.58 + 0.06 * Math.sin(i * 5))]);
    cap.shape(shine, withAlpha(tone.light, 0.6));
  }
  const rim = ctx.createLinearGradient(0, cap.h * 0.6, 0, cap.h);
  rim.addColorStop(0, withAlpha(tone.dark, 0));
  rim.addColorStop(1, withAlpha(tone.dark, 0.95));
  cap.box(0, 0, cap.w, cap.h, rim as unknown as string);
  if (gray) for (const [x, w] of [[24, 5], [92, 3], [170, 4], [244, 12]] as const) cap.line([[x, 4], [x + 3, cap.h]], w, gray, 0.85);
  cap.done();

  const fringe = new Brush(ctx, LOCKS.fringe, 21);
  const TIPS: Points = [[2, 62], [22, 50], [41, 61], [58, 47], [73, 60], [90, 49], [108, 58], [124, 63]];
  TIPS.forEach((tip, i) => clump(ctx, (i / TIPS.length) * 128 - 6, 28, -2, tip, i % 2 ? mix(tone.dark, tone.base, 0.35) : tone.base));
  TIPS.forEach((tip, i) => i % 2 || clump(ctx, (i / TIPS.length) * 128 - 5, 22, -2, tip, tone.base));
  ctx.globalCompositeOperation = 'source-atop';
  lines(fringe, 17, 0, 1, 2);
  for (let i = 0; i < 14; i++) fringe.shape([[i * 9.5, 12 + (i % 3) * 3], [i * 9.5 + 4, 22 + (i % 2) * 6], [i * 9.5 + 7, 11 + (i % 2) * 3]], withAlpha(tone.light, 0.6));
  if (gray) fringe.line([[96, 0], [104, 64]], 7, gray, 0.85);
  ctx.globalCompositeOperation = 'source-over';
  fringe.done();

  const back = new Brush(ctx, LOCKS.back, 22);
  const ENDS: Points = [[4, 156], [22, 138], [38, 159], [56, 143], [74, 158], [92, 140], [108, 159], [126, 150]];
  ENDS.forEach((tip, i) => clump(ctx, i * 16 - 8, 32, -2, tip, i % 2 ? mix(tone.dark, tone.base, 0.5) : tone.base));
  ENDS.forEach((tip, i) => i % 2 || clump(ctx, i * 16 - 6, 25, -2, tip, tone.base));
  ctx.globalCompositeOperation = 'source-atop';
  lines(back, 22, 0, 1, 3);
  const fall = ctx.createLinearGradient(0, 0, 0, back.h);
  for (const [k, alpha] of [[0, 0], [0.5, 0.1], [1, 0.9]] as const) fall.addColorStop(k, withAlpha(tone.dark, alpha));
  back.box(0, 0, back.w, back.h, fall as unknown as string);
  if (gray) for (const x of [12, 60, 104]) back.line([[x, 0], [x + 4, back.h]], 4, gray, 0.8);
  ctx.globalCompositeOperation = 'source-over';
  back.done();

  for (const [region, tips] of [[LOCKS.side, [[14, 78], [48, 82], [34, 95]]], [LOCKS.tail, [[20, 84], [44, 78], [30, 95]]]] as const) {
    const b = new Brush(ctx, region, 23);
    clump(ctx, 2, 32, -2, tips[0], mix(tone.dark, tone.base, 0.4));
    clump(ctx, 28, 34, -2, tips[1], mix(tone.dark, tone.base, 0.4));
    clump(ctx, 10, 42, -2, tips[2], tone.base);
    ctx.globalCompositeOperation = 'source-atop';
    lines(b, 13, 0, 1, 4);
    b.shape([[0, 30], [10, 40], [20, 28], [30, 42], [42, 29], [52, 40], [64, 30], [64, 22], [0, 22]], withAlpha(tone.light, 0.4));
    if (gray) b.line([[40, 0], [36, 96]], 7, gray, 0.8);
    ctx.globalCompositeOperation = 'source-over';
    b.done();
  }
}

export function paintScalp(ctx: Ctx, c: PsxColors): void {
  ctx.fillStyle = c.skin;
  ctx.fillRect(0, 0, HAIR_SIZE, HAIR_SIZE);
}
