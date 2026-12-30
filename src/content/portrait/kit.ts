/** Drawing kit for the portraits: canvas size, color ramps, tapered shapes. Everything is drawn with plain canvas paths. */
import { hexToRgb, multiply, rgbToHex } from '../../core/color';
import type { HexColor } from '../../core/types';

export type Ctx = CanvasRenderingContext2D;
export type Pt = readonly [number, number];
/** Adds a closed or open shape to the current path. */
export type Shape = (ctx: Ctx) => void;

/** Units the art is drawn in. The renderer scales them to its canvas. */
export const PORTRAIT_SIZE = { width: 900, height: 960 } as const;
export const CX = PORTRAIT_SIZE.width / 2;
export const INK = '#2b2030';

export function mix(a: HexColor, b: HexColor, t: number): HexColor {
  const p = hexToRgb(a);
  const q = hexToRgb(b);
  return rgbToHex({ r: p.r + (q.r - p.r) * t, g: p.g + (q.g - p.g) * t, b: p.b + (q.b - p.b) * t });
}

export function luma(hex: HexColor): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Cel ramp of one color: lit, base, shadow, deep shadow and line art. */
export interface Ramp {
  light: HexColor;
  base: HexColor;
  shade: HexColor;
  deep: HexColor;
  line: HexColor;
}

const cache = new Map<string, Ramp>();
function ramp(kind: string, color: HexColor, make: () => Ramp): Ramp {
  const key = kind + color;
  let found = cache.get(key);
  if (!found) {
    if (cache.size > 300) cache.clear(); // someone is dragging a color picker
    cache.set(key, (found = make()));
  }
  return found;
}

/** Skin shadows go warm. */
export const skinRamp = (c: HexColor): Ramp =>
  ramp('s', c, () => ({
    light: mix(c, '#fffaf4', 0.5),
    base: mix(c, '#fff3ec', 0.2),
    shade: multiply(mix(c, '#fff3ec', 0.2), '#e4b9b4'),
    deep: multiply(c, '#c98583'),
    line: mix(multiply(c, '#5a2c28'), '#24100d', 0.55),
  }));

/** Hair and cloth shadows go cool. Dark colors get a lifted base, so their folds stay visible. */
export const clothRamp = (c: HexColor): Ramp =>
  ramp('c', c, () => {
    const dark = Math.max(0, 0.22 - luma(c));
    const base = mix(c, '#8f8ba8', dark * 0.9);
    return {
      light: mix(base, '#ffffff', 0.16 + dark * 0.35),
      base,
      shade: multiply(base, '#d3c6d2'),
      deep: multiply(base, '#a18fae'),
      line: mix(multiply(base, '#4b3a55'), INK, 0.45),
    };
  });

export function fill(ctx: Ctx, shape: Shape, style: string | CanvasGradient): void {
  ctx.beginPath();
  shape(ctx);
  ctx.fillStyle = style;
  ctx.fill();
}

export function stroke(ctx: Ctx, shape: Shape, style: string, width = 2): void {
  ctx.beginPath();
  shape(ctx);
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Brighter without going grey. */
export function brighter(c: HexColor, by: number): HexColor {
  const { r, g, b } = hexToRgb(c);
  const up = Math.max(1, Math.min(by, 250 / Math.max(r, g, b, 1)));
  return rgbToHex({ r: r * up, g: g * up, b: b * up });
}

/** Hair shadows keep the hair's own warmth. */
export const hairRamp = (c: HexColor): Ramp =>
  ramp('h', c, () => {
    const r = clothRamp(c);
    // Fair hair keeps a warm, lighter shadow; on dark hair it has to be stronger to show.
    const fair = Math.min(1, Math.max(0, (luma(r.base) - 0.35) / 0.4));
    return {
      ...r,
      light: mix(brighter(r.base, 1.4), '#fffdf5', 0.16 + 0.34 * fair),
      shade: multiply(r.base, mix('#aa9aae', '#dcbb98', fair)),
      deep: multiply(r.base, mix('#85748c', '#b8906f', fair)),
      line: mix(multiply(r.base, '#4a3436'), '#140d14', 0.5),
    };
  });

/** Runs `draw` with everything outside `shape` masked off. */
export function inside(ctx: Ctx, shape: Shape, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  shape(ctx);
  ctx.clip();
  draw();
  ctx.restore();
}

export function vertical(ctx: Ctx, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

export const rgba = (hex: HexColor, a: number): string => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

export const ellipse =
  (x: number, y: number, rx: number, ry: number, turn = 0): Shape =>
  (ctx) => ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);

export const poly =
  (points: Pt[], close = true): Shape =>
  (ctx) => {
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (close) ctx.closePath();
  };

/** Smooth line through the points (Catmull-Rom), as `n + 1` samples. */
export function spline(points: Pt[], n = 16): Pt[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))]!;
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const u = (k / n) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(u));
    const t = u - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const f = (j: 0 | 1) =>
      0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
    out.push([f(0), f(1)]);
  }
  return out;
}

/** The two edges of a stroke with changing width along a line. `width` takes 0 (root) to 1 (tip). */
export function edges(line: Pt[], width: (t: number) => number): { left: Pt[]; right: Pt[] } {
  const left: Pt[] = [];
  const right: Pt[] = [];
  line.forEach(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)]!;
    const [bx, by] = line[Math.min(line.length - 1, i + 1)]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const w = width(i / (line.length - 1)) / 2;
    const nx = (-(by - ay) / len) * w;
    const ny = ((bx - ax) / len) * w;
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  });
  return { left, right };
}

/** A pen stroke: thin ends, thick middle. `end` thins out toward its end only, `root` mostly toward its start. */
export function pen(ctx: Ctx, points: Pt[], width: number, color: string, taper: 'both' | 'end' | 'root' = 'both'): void {
  const line = spline(points, 12);
  const w = (t: number) => width * (taper === 'both' ? Math.sin(Math.PI * (0.06 + 0.88 * t)) : taper === 'end' ? 1 - t * 0.9 : Math.min(1, 0.05 + 2.2 * t, 0.15 + 5 * (1 - t)));
  const { left, right } = edges(line, w);
  fill(ctx, poly([...left, ...right.reverse()]), color);
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
