/** Paints the ultra low poly standard: hard pixels in four tones, no soft edges. No light falls on it, so all shading is here. */
import { flatPaint, mix } from '../psx/brush';
import { paintClothes, paintSkin } from '../psx/clothes';
import type { PsxColors } from '../psx/colors';
import { BODY, BODY_SIZE, EAR_X, FACE_SCALE, FACE_TOP, HAIR_SIZE, type Region } from '../psx/regions';
import type { Outfit } from '../psx/wear';
import { DOLLS } from './figures';
import { LOCKS } from './hair';
import { bakeBody, hairRamp, plot, ragged, ramp } from './pixels';
import { KNUCKLES } from './shapes';

type Ctx = CanvasRenderingContext2D;

/** Where hair begins, by the distance from the middle on the unrolled head. */
const HAIRLINE = [[0, 173.9], [3.1, 173.6], [5.8, 172.1], [8.6, 170.4], [10.6, 170.2], [11.6, 167.5], [12.3, 164]] as const;
const hairline = (ax: number): number => {
  const i = Math.max(1, HAIRLINE.findIndex(([x]) => x > ax));
  const [a, b] = ax >= 12.3 ? [HAIRLINE[6], HAIRLINE[6]] : [HAIRLINE[i - 1]!, HAIRLINE[i]!];
  return a[1] + (b[1] - a[1]) * Math.min(1, (ax - a[0]) / (b[0] - a[0] || 1));
};

/** Heights and distances from the middle in centimeters, as on the unrolled head. */
function face(ctx: Ctx, c: PsxColors, { figure, hair, beard }: Outfit): void {
  const man = figure === 'man';
  const skin = ramp(c.skin, true);
  const strands = hairRamp(c.hair);
  const stubble = ramp(mix(c.skin, c.hair, 0.3), true);
  const half = BODY.face[2] / 2;
  const fringe = !!hair && hair !== 'hair.buzz' && hair !== 'hair.afro';
  plot(ctx, BODY.face, (u, v, px, py) => {
    const ax = Math.abs(u * BODY.face[2] - half) / FACE_SCALE;
    const side = u < 0.5 ? -1 : 1;
    const y = FACE_TOP - (v * BODY.face[3]) / FACE_SCALE;
    const n = ragged(px, py, 2);
    const low = Math.max(-9, Math.min(0, y - 165));
    let tone = 3;
    if (ax > 5.6 + 0.25 * n + low * 0.17) tone = 2;
    if (man && y < 166 && ax > 3.3 + 0.42 * Math.abs(y - 160.2) + 0.25 * n) tone = 2;
    if (ax > 9 + low * 0.5 + 0.4 * n) tone = 1;
    if (y < 158.5 + 0.06 * ax ** 1.6) tone = 1;
    if (y < 157.3) tone = 0;
    if (fringe && y > (man ? 172.4 : 171.6) + 0.3 * n) tone = Math.min(tone, 2);
    if (Math.abs(y - 160.3) < 0.13 && ax < 0.75) tone = 2;
    // The side of the nose and under it, and its shine.
    if (side < 0 && ax > 0.25 && ax < 1.25 && y > 164.6 && y < 168.4 - ax * 3) tone = Math.min(tone, 2);
    if (ax < 1.15 && y < 164.75 && y > 163.9 + 0.4 * ax) tone = 1;
    if (ax < 0.28 && y > 164.95 && y < 165.8) return '#ffffff';
    if (beard) {
      const full = beard === 'beard.full';
      const edge = ax < 1.7 ? 161.3 : ax < 2.8 ? 161.3 + (ax - 1.7) * 1.9 : ax < 6 ? 163.4 - (full ? 0 : 0.7 * (ax - 2.8)) : (full ? 163.4 : 161.2) + (ax - 6) * 1.4;
      const lip = y > 163.3 + 0.1 * ax && y < 164.1 && ax < 2.6;
      if ((y < edge + 0.35 * n && y > 156) || lip) return beard === 'beard.stubble' ? stubble[tone]! : strands[tone > 2 ? 2 : tone > 1 ? 1 : 0]!;
    }
    // Hair close to the skull, under the cap.
    if (hair && y > hairline(ax) + 0.4 * n) return strands[tone > 1 && hair === 'hair.buzz' ? 2 : 1];
    return skin[tone]!;
  });
  // The ears, in the strip above the crown.
  for (const s of [-1, 1]) {
    const [x, y] = [BODY.face[0] + half + s * EAR_X - 10, BODY.face[1]];
    ctx.fillStyle = skin[2];
    ctx.fillRect(x, y, 20, 20);
    ctx.fillStyle = skin[0];
    ctx.fillRect(x + 6, y + 4, 8, 10);
  }
}

function throat(ctx: Ctx, c: PsxColors): void {
  const skin = ramp(c.skin, true);
  plot(ctx, BODY.neck, (u, v, x, y) => skin[v < 0.24 + 0.04 * Math.sin(x) ? 0 : v < 0.46 + 0.1 * ragged(x, y, 2) ? 1 : u > 0.38 && u < 0.72 ? 1 : 2]!);
}

/** The palm's back is at both edges of the strip, the fingers share its lower half. */
function hands(ctx: Ctx, c: PsxColors, gloves: Outfit['gloves']): void {
  const skin = ramp(c.skin, true);
  const glove = ramp(c.gloves);
  const strap = ramp(c.straps);
  const whole = gloves?.id === 'gloves.full';
  plot(ctx, BODY.hand, (u, v) => {
    // Light comes from above, where the back of the hand is.
    const up = Math.cos(u * Math.PI * 2);
    const tone = up > 0.72 ? 3 : up > -0.1 ? 2 : up > -0.75 ? 1 : 0;
    if (v < KNUCKLES) {
      const at = v / KNUCKLES;
      if (!gloves) return skin[at > 0.55 && at < 0.62 && up > 0.5 ? 2 : Math.max(1, tone)]!;
      if (at < 0.16) return strap[Math.max(1, tone)]!;
      if (at < 0.22) return glove[0];
      return at > 0.55 && at < 0.74 && up > 0.68 ? glove[3] : glove[Math.min(2, tone)]!;
    }
    const at = (v - KNUCKLES) / (1 - KNUCKLES);
    if (gloves && (whole || at < 0.42)) return at > 0.38 && !whole ? glove[0] : glove[Math.min(2, tone)]!;
    return at > 0.84 && up > 0.68 ? mix(c.skin, '#ffffff', 0.35) : skin[Math.max(1, tone)]!;
  });
}

export function paintBody(ctx: Ctx, colors: PsxColors, outfit: Outfit): void {
  ctx.clearRect(0, 0, BODY_SIZE, BODY_SIZE);
  flatPaint(() => {
    paintSkin(ctx, colors, outfit);
    paintClothes(ctx, colors, outfit);
  });
  bakeBody(ctx, colors.skin, DOLLS[outfit.figure].torso, outfit.apron);
  face(ctx, colors, outfit);
  throat(ctx, colors);
  hands(ctx, colors, outfit.gloves);
}

// ---------------------------------------------------------------- hair

const GRAYING = ['hair.halfup'];

export function paintHair(ctx: Ctx, colors: PsxColors, id = ''): void {
  ctx.clearRect(0, 0, HAIR_SIZE, HAIR_SIZE);
  const tone = hairRamp(colors.hair);
  const gray = GRAYING.includes(id) ? hairRamp(mix(colors.hair, '#e9e6f2', 0.75)) : null;
  /** Lighter and darker strands along the hair, -0.5 to 0.5, and every so often a gray one. */
  const strand = (x: number, seed: number) => 0.5 * ragged(x, seed * 3, 1) + 0.5 * ragged(x, seed * 7 + 30, 3);
  const pick = (x: number, seed: number) => (gray && ragged(x, seed * 11 + 5, 2) > 0.28 ? gray : tone);
  /** `light` is how lit a place is: 0 in the dark, 0.5 the hair's own color. */
  const fill = (region: Region, seed: number, light: (u: number, v: number, s: number) => number) =>
    plot(ctx, region, (u, v, x) => {
      const s = strand(x, seed);
      const l = light(u, v, s) + s * 0.5;
      return pick(x, seed)[l > 0.85 ? 3 : l > 0.38 ? 2 : l > 0.1 ? 1 : 0]!;
    });
  const short = id === 'hair.buzz';
  const shine = (v: number, at: number, s: number, wide: number) => (Math.abs(v - at - 0.12 * s) < wide ? 1 : 0);
  // Lit from above and in front; the back of the head is at the right.
  fill(LOCKS.cap, 1, (u, v, s) => 0.52 - 0.3 * Math.max(0, v - 0.55) - 0.16 * Math.sin(Math.PI * u) - (v > 0.93 ? 0.5 : 0) + (short ? 0 : shine(v, 0.36, s, 0.05)) - (id === 'hair.afro' ? 0.6 * v - 0.25 : 0));
  fill(LOCKS.lock, 2, (u, v, s) => (u < 0.06 || u > 0.94 ? -1 : 0.62 - 0.8 * Math.abs(u - 0.42) - (v > 0.72 ? 0.25 : 0) + (Math.abs(u - 0.45) < 0.34 ? shine(v, 0.34, s, 0.05) : 0)));
  fill(LOCKS.tail, 3, (u, v, s) => 0.42 + 0.2 * Math.cos(u * Math.PI * 4) - 0.3 * Math.max(0, v - 0.6) + shine(v, 0.3, s, 0.04));
  fill(LOCKS.back, 4, (u, v, s) => 0.5 - 0.14 * Math.sin(Math.PI * u) - 0.34 * v + shine(v, 0.16, s, 0.035));
}

export function paintScalp(ctx: Ctx, c: PsxColors): void {
  ctx.fillStyle = c.skin;
  ctx.fillRect(0, 0, HAIR_SIZE, HAIR_SIZE);
}

/** `color` as if light of another color fell on it. */
export const under = (color: string, light: readonly [number, number, number]): string => {
  const n = parseInt(color.slice(1), 16);
  return `#${light.map((k, i) => Math.round(((n >> (16 - 8 * i)) & 255) * k).toString(16).padStart(2, '0')).join('')}`;
};
