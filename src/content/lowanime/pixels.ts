/**
 * The pixel art of the ultra low poly standard. Nothing takes light, so light
 * is painted in: every texel gets one of four tones by the way its place on
 * the body faces.
 */
import { mix } from '../psx/brush';
import { BODY, TORSO_SPAN, skirtRegion, type Region } from '../psx/regions';
import type { TorsoTable } from '../psx/shapes';

type Ctx = CanvasRenderingContext2D;
/** Canvas pixels to a pixel of the picture. Eyes and mouth are finer. */
export const GRAIN = 2;

/** Dark, shade, the color itself, light: what is multiplied in. Skin has its light tone for its color. */
const CLOTH = [[0.5, 0.5, 0.58], [0.72, 0.72, 0.79], [1, 1, 1], [1.16, 1.14, 1.1]] as const;
const SKIN = [[0.7, 0.55, 0.53], [0.85, 0.71, 0.67], [0.95, 0.87, 0.835], [1, 1, 1]] as const;
/** What light adds to dark cloth, where multiplying does nothing. */
const SHEEN = 11;

const NOISE = (() => {
  let a = 77;
  return Array.from({ length: 4096 }, () => ((a = (a * 16807) % 2147483647) / 2147483647) - 0.5);
})();
/** -0.5 to 0.5, the same for a few pixels side by side: edges of light are ragged, not dotted. */
export const ragged = (x: number, y: number, size = 3): number => NOISE[(Math.floor(y / size) % 64) * 64 + (Math.floor(x / size) % 64)]!;

/** How much light falls on a surface that faces up by `ny` and forward by `nz`. The back is lit too, a little less. */
const light = (ny: number, nz: number) => 0.72 * ny + 0.69 * (nz < 0 ? -0.72 * nz : nz) + 0.04;
const toned = (l: number) => (l > 0.86 ? 3 : l > 0.3 ? 2 : l > -0.12 ? 1 : 0);

type Lit = (u: number, v: number) => number;
/** Around the trunk from front to back, with the slope of the chest and the seat. */
const trunkLight = (table: TorsoTable, [top, bottom]: readonly [number, number]): Lit => {
  const radius = (y: number, c: number, s: number) => {
    let i = 1;
    while (i < table.length - 1 && table[i]![0] < y) i++;
    const [a, b] = [table[i - 1]!, table[i]!];
    const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0] || 1)));
    const at = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * k;
    return Math.hypot(s * at(1), c * at(c > 0 ? 2 : 3));
  };
  return (u, v) => {
    const a = u * Math.PI;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const y = top + (bottom - top) * v;
    const slope = (radius(y - 2.5, c, s) - radius(y + 2.5, c, s)) / 5;
    const long = Math.hypot(1, slope);
    return light(slope / long, c / long);
  };
};
/** Around a leg from the front; the shin and calf lean a little. */
const legLight: Lit = (u, v) => light([0.05, -0.1, 0.12, -0.12][Math.min(3, Math.floor(v * 4))]!, Math.cos(u * Math.PI * 2));
/** Around an arm from the top, over the front. */
const armLight: Lit = (u) => light(0.86 * Math.cos(u * Math.PI * 2), 0.98 * Math.sin(u * Math.PI * 2));

/** Turns what is painted in `region` into large pixels with light on them. */
function bake(ctx: Ctx, [x0, y0, w, h]: Region, lit: Lit | null, skin: readonly [number, number, number]): void {
  const image = ctx.getImageData(x0, y0, w, h);
  const { data } = image;
  for (let y = 0; y < h; y += GRAIN) {
    for (let x = 0; x < w; x += GRAIN) {
      let [r, g, b, a] = [0, 0, 0, 0];
      for (let j = 0; j < GRAIN; j++) for (let i = 0; i < GRAIN; i++) {
        const at = ((y + j) * w + x + i) * 4;
        const k = data[at + 3]!;
        r += data[at]! * k;
        g += data[at + 1]! * k;
        b += data[at + 2]! * k;
        a += k;
      }
      const solid = a > 127 * GRAIN * GRAIN;
      if (a) [r, g, b] = [r / a, g / a, b / a];
      if (lit) {
        const tone = toned(lit((x + 1) / w, (y + 1) / h) + ragged(x / GRAIN, y / GRAIN) * 0.14);
        // As warm as skin: it takes skin's shadows.
        const bare = Math.abs(r / (r + g + b + 1) - skin[0]) + Math.abs(b / (r + g + b + 1) - skin[2]) < 0.03 && r > 70;
        const k = (bare ? SKIN : CLOTH)[tone]!;
        const add = !bare && tone === 3 ? SHEEN : 0;
        [r, g, b] = [r * k[0] + add, g * k[1] + add, b * k[2] + add];
      }
      for (let j = 0; j < GRAIN; j++) for (let i = 0; i < GRAIN; i++) {
        const at = ((y + j) * w + x + i) * 4;
        data[at] = r;
        data[at + 1] = g;
        data[at + 2] = b;
        data[at + 3] = solid ? 255 : 0;
      }
    }
  }
  ctx.putImageData(image, x0, y0);
}

const chroma = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255] as const;
  const sum = c[0] + c[1] + c[2] + 1;
  return [c[0] / sum, c[1] / sum, c[2] / sum];
};

export function bakeBody(ctx: Ctx, skin: string, torso: TorsoTable, apron: boolean): void {
  const tone = chroma(skin);
  bake(ctx, BODY.torso, trunkLight(torso, TORSO_SPAN), tone);
  bake(ctx, BODY.arm, armLight, tone);
  bake(ctx, BODY.leg, legLight, tone);
  const round: Lit = (u) => light(0.02, Math.cos(u * Math.PI));
  bake(ctx, skirtRegion(apron), round, tone);
  bake(ctx, BODY.scarf, (u, v) => round(u, v) + (v < 0.5 ? 0.1 : -0.06), tone);
  // The top of the foot and its sides.
  bake(ctx, BODY.foot, (_, v) => (v < 0.34 ? 0.9 : v < 0.62 ? 0.5 : 0.1), tone);
  for (const region of [BODY.hand, BODY.pouch, BODY.ribbon, BODY.sole, BODY.horn, BODY.tail, BODY.face, BODY.neck]) bake(ctx, region, null, tone);
  if (apron) {
    const [x, y, w, h] = BODY.skirt;
    const [, , own] = skirtRegion(true);
    bake(ctx, [x + own, y, w - own, h], null, tone);
  }
}

/** Four tones of a color, dark to light. */
export function ramp(color: string, skin = false): [string, string, string, string] {
  const n = parseInt(color.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255];
  return (skin ? SKIN : CLOTH).map((k, i) => `#${c.map((v, j) => Math.min(255, Math.round(v * k[j]! + (!skin && i === 3 ? SHEEN : 0))).toString(16).padStart(2, '0')).join('')}`) as [string, string, string, string];
}
/** Hair has a wider range, up to a shine. */
export const hairRamp = (color: string): [string, string, string, string] => [mix(color, '#0d0a14', 0.55), mix(color, '#150f1e', 0.3), color, mix(color, '#ffe9d8', 0.3)];

/** Paints a region pixel by pixel. */
export function plot(ctx: Ctx, [x0, y0, w, h]: Region, color: (u: number, v: number, x: number, y: number) => string | null, grain = GRAIN): void {
  for (let y = 0; y < h; y += grain) {
    let from = 0;
    let last: string | null = null;
    // Runs of one color go down in one piece.
    for (let x = 0; x <= w; x += grain) {
      const c = x < w ? color((x + grain / 2) / w, (y + grain / 2) / h, x / grain, y / grain) : null;
      if (c === last && x < w) continue;
      if (last) {
        ctx.fillStyle = last;
        ctx.fillRect(x0 + from, y0 + y, x - from, grain);
      }
      [from, last] = [x, c];
    }
  }
}
