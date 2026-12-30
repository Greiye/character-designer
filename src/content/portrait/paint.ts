/**
 * The painted finish: soft color over the cel drawing, the way a painted
 * puppet is shaded. Glow on the skin, a jagged band of light around the hair,
 * cut-gem irises. Everything is still plain paths, so it turns with the head.
 */
import { hexToRgb, multiply, rgbToHex } from '../../core/color';
import type { CharacterData, HexColor } from '../../core/types';
import type { BodyLook } from './body';
import { CX, INK, ellipse, fill, inside, lerp, luma, mix, pen, poly, rgba, skinRamp, vertical, type Ctx, type Pt } from './kit';

/** Pushes a color away from gray. */
export function vivid(c: HexColor, by = 1.3): HexColor {
  const { r, g, b } = hexToRgb(c);
  const l = luma(c) * 255;
  const push = (v: number) => Math.min(255, Math.max(0, l + (v - l) * by));
  return rgbToHex({ r: push(r), g: push(g), b: push(b) });
}

/** A patch of color with no edge. Rings of an ellipse, because gradients don't bend around the figure. */
export function soft(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: HexColor, alpha: number, turn = 0): void {
  const rings = Math.min(8, Math.ceil(Math.max(rx, ry) / 5));
  for (let i = 0; i < rings; i++) {
    const k = 1 - i / rings;
    fill(ctx, ellipse(x, y, rx * k, ry * k, turn), rgba(color, alpha / rings * (0.6 + 0.8 * (1 - k))));
  }
}

const warm = (skin: HexColor): HexColor => vivid(multiply(skin, '#ff8f7c'), 1.15);

/** Warm lids, cheeks and chin, and light on the forehead. `front` is wrapped around the head and clipped to the face. */
export function paintFace(front: Ctx, c: CharacterData, body: BodyLook): void {
  const skin = c.tints.skin!;
  const glow = warm(skin);
  const light = mix(skin, '#fffaf2', 0.75);
  const gentle = (1 - 0.55 * Math.min(1, body.masc)) * (0.45 + 0.6 * luma(skin));
  soft(front, CX, 235, 82, 58, light, 0.4);
  soft(front, CX, 474, 26, 16, light, 0.4);
  for (const s of [-1, 1]) {
    soft(front, CX + s * 74, 326, 52, 30, glow, 0.52 * gentle, -s * 0.12);
    soft(front, CX + s * 74, 402, 46, 32, glow, 0.42 * gentle);
    soft(front, CX + s * 56, 384, 22, 10, light, 0.35, s * 0.2);
    // Cool light coming back from below the jaw.
    soft(front, CX + s * 60, 470, 44, 26, multiply(skin, '#cda3c4'), 0.32);
  }
}

/** A rosy tip with a dot of light on it. */
export function paintNose(front: Ctx, c: CharacterData, body: BodyLook, y: number): void {
  const skin = c.tints.skin!;
  soft(front, CX + 1, y - 1, 17, 15, warm(skin), 0.6 * (1 - 0.4 * Math.min(1, body.masc)) * (0.4 + 0.6 * luma(skin)));
  soft(front, CX, y - 34, 5, 24, mix(skin, '#ffffff', 0.7), 0.4);
  fill(front, ellipse(CX - 2.5, y - 7, 2.6, 3.2), rgba(mix(skin, '#ffffff', 0.85), 0.85));
}

/** Rounded shoulders and collarbones under the neck's shadow. */
export function paintBody(front: Ctx, c: CharacterData, b: BodyLook): void {
  const skin = c.tints.skin!;
  const light = mix(skin, '#fffaf2', 0.7);
  soft(front, CX, 500, b.neck + 14, 26, multiply(skin, '#a884b4'), 0.35);
  const calm = 0.35 + 0.65 * luma(skin);
  soft(front, CX, 660, 110, 60, light, 0.24);
  for (const s of [-1, 1]) {
    soft(front, CX + s * (b.shoulder - 40), 670, 84, 96, warm(skin), 0.3 * calm);
    soft(front, CX + s * (b.shoulder - 66), 640, 40, 34, light, 0.22);
    soft(front, CX + s * 50, 604, 62, 20, warm(skin), 0.26 * calm);
  }
}

/** The lips' own color, for a face without lipstick. */
export const ownLips = (c: CharacterData, body: BodyLook): { color: HexColor; strength: number } => ({
  color: vivid(multiply(c.tints.skin!, '#ec7f78'), 1.15),
  strength: 0.38 - 0.32 * Math.min(1, body.masc),
});

export interface IrisState {
  x: number;
  y: number;
  r: number;
  ry: number;
  color: HexColor;
  /** How far the lights in it are shaken off their place, in drawing units. */
  shakeX: number;
  shakeY: number;
}

/** An iris cut like a stone: dark rim and top, lit from below, with facets around the pupil. */
export function paintIris(ctx: Ctx, s: IrisState): void {
  const { x, y, r, ry, color } = s;
  const dark = mix(multiply(color, '#54486c'), INK, 0.35);
  const bright = vivid(mix(color, '#fff6d8', 0.45), 1.35);
  const iris = ellipse(x, y, r, ry);
  fill(ctx, iris, vertical(ctx, y - ry, y + ry, [[0, dark], [0.38, vivid(multiply(color, '#b7a9c4'), 1.25)], [0.68, vivid(color, 1.25)], [1, bright]]));
  inside(ctx, iris, () => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const wild = Math.abs(Math.sin(i * 5.17 + 0.6));
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 0.5 + 0.5 * wild) / n) * Math.PI * 2];
      const low = 0.5 + 0.5 * Math.sin((a + b) / 2);
      const at = (angle: number, k: number): Pt => [x + Math.cos(angle) * r * k, y + Math.sin(angle) * ry * k];
      const facet = poly([at(a, 0.3), at(a, 0.92), at(b, 0.92)]);
      fill(ctx, facet, i % 3 ? rgba(bright, (0.1 + 0.42 * low) * (0.5 + 0.5 * wild)) : rgba(dark, 0.3));
    }
    fill(ctx, ellipse(x, y - ry * 0.02, r * 0.36, ry * 0.36), mix(dark, INK, 0.5));
    soft(ctx, x, y + ry * 0.72, r * 0.7, ry * 0.34, mix(bright, '#ffffff', 0.35), 0.75);
  });
}

/** Lights on the eye. They sit on the wet surface, so they lag behind the iris. */
export function paintSparkles(ctx: Ctx, s: IrisState): void {
  const { r, ry, shakeX, shakeY } = s;
  const x = s.x + shakeX;
  const y = s.y + shakeY;
  fill(ctx, ellipse(x - r * 0.34, y - ry * 0.42, r * 0.36, ry * 0.27, 0.35), '#ffffff');
  fill(ctx, ellipse(x + r * 0.42 + shakeX * 0.4, y + ry * 0.4, r * 0.17, ry * 0.15), 'rgba(255,255,255,0.95)');
  fill(ctx, ellipse(x + r * 0.5, y - ry * 0.2, r * 0.09, ry * 0.08), 'rgba(255,255,255,0.8)');
  // One glint of sky.
  fill(ctx, ellipse(x - r * 0.36, y + ry * 0.5 + shakeY * 0.4, r * 0.16, ry * 0.1, -0.5), 'rgba(150,226,255,0.8)');
}

/** Colors of painted hair: dark at the roots and under itself, glowing where the light goes round. */
export interface HairPaint {
  root: HexColor;
  base: HexColor;
  glow: HexColor;
  tip: HexColor;
  halo: HexColor;
  shine: HexColor;
  under: HexColor;
}

export function hairPaint(base: HexColor): HairPaint {
  const l = luma(base);
  const { r, g, b } = hexToRgb(base);
  const gray = 1 - Math.min(1, (Math.max(r, g, b) - Math.min(r, g, b)) / 60);
  // Dark hair falls off into violet; fair hair only gets warmer, and white hair a little cooler.
  const fall = mix('#7d6680', mix('#dfbd97', '#b3a8c6', gray), Math.min(1, Math.max(0, (l - 0.35) / 0.35)));
  return {
    root: vivid(multiply(base, mix(fall, '#ffffff', 0.15)), 1.1),
    base,
    glow: vivid(mix(base, '#fff4e4', 0.16 + 0.06 * (1 - l)), 1.35),
    tip: vivid(multiply(base, mix(fall, '#ffffff', 0.3)), 1.15),
    halo: vivid(mix(base, '#fff1e2', 0.36), 1.4),
    shine: mix(base, '#fffdf8', 0.58 + 0.3 * l),
    under: vivid(multiply(base, fall), 1.1),
  };
}

/** Height of the band of light around the head. */
export const BAND = 212;

/** Down the whole head of hair, so locks and the hair they grow from match. */
export function hairFill(ctx: Ctx, p: HairPaint, end: number): CanvasGradient {
  const [top, bottom] = [88, Math.max(BAND + 120, end + 60)];
  const at = (y: number) => Math.min(1, Math.max(0, (y - top) / (bottom - top)));
  const stops: [number, string][] = [[0, mix(p.root, p.base, 0.35)], [at(140), p.base], [at(BAND), p.glow], [at(BAND + 78), p.base]];
  // Long hair catches the light once more on its way down.
  if (end > 560) stops.push([at(lerp(BAND, end, 0.5)), mix(p.base, p.root, 0.3)], [at(lerp(BAND, end, 0.72)), p.glow]);
  return vertical(ctx, top, bottom, [...stops, [1, p.tip]]);
}

/** Darkens hair toward the sides of the head, to round it off. */
export function hairSides(ctx: Ctx, p: HairPaint, left: number, right: number): CanvasGradient {
  const g = ctx.createLinearGradient(left, 0, right, 0);
  for (const [at, alpha] of [[0, 0.55], [0.12, 0.26], [0.3, 0], [0.74, 0], [0.9, 0.3], [1, 0.6]] as const) g.addColorStop(at, rgba(p.under, alpha));
  return g;
}

/**
 * One piece of the band of light, with torn edges. `at` gives the place `u`
 * across the lock (0 to 1) and `v` units along it from the middle of the band.
 */
export function paintShine(ctx: Ctx, p: HairPaint, at: (u: number, v: number) => Pt, seed: number, size = 1): void {
  const wild = (i: number) => Math.abs(Math.sin(seed * 9.13 + i * 4.71));
  const patch = (high: number, low: number, from: number, to: number) => {
    const n = 6;
    const top: Pt[] = [];
    const bottom: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const u = lerp(from, to, i / n);
      const ends = i === 0 || i === n ? 0.45 : 1;
      top.push(at(u, -high * ends * (i % 2 ? 0.45 : 0.75 + 0.5 * wild(i))));
      bottom.push(at(u, low * ends * (i % 2 ? 0.75 + 0.6 * wild(i + 9) : 0.4)));
    }
    return poly([...top, ...bottom.reverse()]);
  };
  fill(ctx, patch(24 * size, 30 * size, 0, 1), rgba(p.halo, 0.3));
  fill(ctx, patch(13 * size, 18 * size, 0.03, 0.97), rgba(p.halo, 0.6));
  fill(ctx, patch(4.5 * size, 7 * size, 0.07, 0.93), rgba(p.shine, 0.92));
}

/** Dark roots, a lit edge and a soft shadow side for one lock. */
export function paintLock(ctx: Ctx, p: HairPaint, d: { line: Pt[]; left: Pt[]; right: Pt[]; lock: { fine?: boolean } }, shape: (ctx: Ctx) => void): void {
  const n = d.line.length;
  const [a, z] = [d.line[0]!, d.line[n - 1]!];
  if (Math.hypot(z[0] - a[0], z[1] - a[1]) < 4) return;
  const g = ctx.createLinearGradient(a[0], a[1], z[0], z[1]);
  for (const [at, alpha] of (d.lock.fine ? [[0, 0], [0.6, 0], [1, 0.4]] : [[0, 0.3], [0.3, 0.08], [0.45, 0], [0.78, 0], [1, 0.45]]) as [number, number][]) g.addColorStop(at, rgba(p.under, alpha));
  fill(ctx, shape, g);
  // Shadow side in steps, so it has no edge.
  const strip = (edge: Pt[], deep: number, from: number, to: number): Pt[] => {
    const [i, j] = [Math.floor(n * from), Math.floor(n * to)];
    const inner = d.line.slice(i, j).map(([mx, my], k): Pt => {
      const [ex, ey] = edge[i + k]!;
      const w = deep * Math.sin((Math.PI * (k + 0.5)) / (j - i));
      return [ex + (mx - ex) * w, ey + (my - ey) * w];
    });
    return [...edge.slice(i, j), ...inner.reverse()];
  };
  for (const k of [1.1, 0.75, 0.4]) fill(ctx, poly(strip(d.right, k, 0.2, 1)), rgba(p.under, 0.2));
  for (const k of [0.6, 0.3]) fill(ctx, poly(strip(d.left, k, 0.3, 0.92)), rgba(p.halo, 0.22));
}

/** Eye color showing in the middle of the lashes. */
export const paintLash = (ctx: Ctx, line: Pt[], width: number, color: HexColor): void =>
  pen(ctx, line, width, rgba(vivid(mix(color, INK, 0.45), 1.2), 0.75));

/** Skin shadow under the jaw and at the far cheeks, from edge to nothing. */
export const cheekShade = (c: CharacterData): HexColor => mix(skinRamp(c.tints.skin!).shade, warm(c.tints.skin!), 0.25);
