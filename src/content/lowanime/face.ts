/**
 * The face of the ultra low poly standard, drawn in hard pixels twice as fine
 * as the rest: eyes 45 by 28, a mouth 40 by 20. Each feature is drawn large
 * and reduced: a pixel takes whichever color covers most of it, so nothing
 * is blurred. They lie on the skin as pieces of their own (`FACE_PIXELS`).
 */
import type { CharacterData } from '../../core';
import type { FaceDrawOptions } from '../../renderers/three/types';
import { HUMANOID_FACE_LAYOUT, HUMANOID_FACE_SPACE } from '../humanoid';
import { resolveFace, type BrowPose, type EyeKind, type FaceLayout, type MouthKind, type ResolvedFace } from '../placeholder/face';
import type { PsxFigure } from '../psx/figures';
import { mix } from '../psx/brush';
import { FACE_SCALE } from '../psx/regions';
import { drawFaceSkin, lipColor } from '../skin/face';
import { under } from './paint';

type Ctx = CanvasRenderingContext2D;
type Point = readonly [number, number];

/** The face square is laid on the head's texture at this size, pixel for pixel. */
export const FACE_PIXELS = 256 * HUMANOID_FACE_SPACE.cmPerUnit * FACE_SCALE;
/** Face units to pixels. */
const PX = FACE_PIXELS / 256;
/** Brow 55%, eyes 47%, mouth 21% up from the chin; eyes a third of the face wide. */
const LAYOUT: Record<PsxFigure, FaceLayout> = {
  heroine: { ...HUMANOID_FACE_LAYOUT, eyeX: 27.7, eyeY: 111, browY: 93, mouthY: 155.5, featureScale: 0.8 },
  man: { ...HUMANOID_FACE_LAYOUT, eyeX: 27.7, eyeY: 111, browY: 96, mouthY: 156.5, featureScale: 0.8 },
};

/** How much larger a feature is drawn than it ends up. */
const FINE = 6;
let large: Ctx | null = null;
let small: Ctx | null = null;
const sheet = (own: Ctx | null, w: number, h: number): Ctx | null => {
  const ctx = own ?? document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (ctx) [ctx.canvas.width, ctx.canvas.height] = [w, h];
  return ctx;
};

/** A feature of `w` by `h` pixels with its corner at `x`, `y`, drawn by `draw` in those pixels. */
function stamp(ctx: Ctx, x: number, y: number, w: number, h: number, mirror: boolean, draw: (g: Ctx) => void): void {
  large = sheet(large, w * FINE, h * FINE);
  small = sheet(small, w, h);
  if (!large || !small) return;
  large.scale(FINE, FINE);
  large.lineCap = large.lineJoin = 'round';
  draw(large);
  const from = new Uint32Array(large.getImageData(0, 0, w * FINE, h * FINE).data.buffer);
  const out = small.createImageData(w, h);
  const to = new Uint32Array(out.data.buffer);
  const votes = new Map<number, number>();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    votes.clear();
    let [best, most] = [0, 0];
    for (let b = 0; b < FINE; b++) for (let a = 0; a < FINE; a++) {
      const color = from[(j * FINE + b) * w * FINE + i * FINE + a]!;
      const n = (votes.get(color) ?? 0) + 1;
      votes.set(color, n);
      if (n > most) [best, most] = [color, n];
    }
    if (best >>> 24 === 255) to[j * w + (mirror ? w - 1 - i : i)] = best;
  }
  small.putImageData(out, 0, 0);
  ctx.drawImage(small.canvas, Math.round(x), Math.round(y));
}

const trace = (g: Ctx, points: readonly Point[]) => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
};
const poly = (g: Ctx, color: string, points: readonly Point[]) => {
  trace(g, points);
  g.fillStyle = color;
  g.fill();
};
const stroke = (g: Ctx, color: string, points: readonly Point[], width: number) => {
  trace(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
};
const oval = (g: Ctx, color: string, x: number, y: number, a: number, b: number) => {
  g.beginPath();
  g.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
};
const within = (g: Ctx, points: readonly Point[], draw: () => void) => {
  g.save();
  trace(g, points);
  g.clip();
  draw();
  g.restore();
};
const STEPS = 24;
const bend = (a: Point, b: Point, c: Point, d: Point): Point[] =>
  Array.from({ length: STEPS }, (_, i) => {
    const t = i / (STEPS - 1);
    const k = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return [0, 1].map((n) => k[0]! * a[n]! + k[1]! * b[n]! + k[2]! * c[n]! + k[3]! * d[n]!) as unknown as Point;
  });

/** Works in face units: 8 of them are a centimeter. */
export function drawDollFace(ctx: Ctx, character: CharacterData, options: FaceDrawOptions, figure: PsxFigure): void {
  const face = resolveFace(character, { ...options, layout: LAYOUT[figure] });
  const { layout } = face;
  const size = ctx.canvas.width;
  const [skin, hair, iris] = [character.tints.skin ?? '#f2d0b5', character.tints.hair ?? '#3b2a2a', character.tints.eyes ?? '#5a7fb0'];
  const man = figure === 'man';
  const wide = 0.6 + 0.4 * (face.eyeStyle.rx / 8);
  const high = 0.55 + 0.45 * (face.eyeStyle.ry / 13);
  drawFaceSkin(ctx, character, { cm: [0.125, 0.125], eye: { x: layout.eyeX, y: layout.eyeY, w: 19 * wide, h: 11 * high }, mouth: { y: layout.mouthY, w: 11 * face.mouthWidth }, lips: true }, size);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.scale(size / FACE_PIXELS, size / FACE_PIXELS);
  const [mid, y] = [FACE_PIXELS / 2, (units: number) => units * PX];
  const line = mix(under(skin, [0.62, 0.46, 0.44]), '#4a1a1c', 0.3);
  const crease = under(skin, [0.76, 0.56, 0.5]);
  if (face.eyes.some((k) => k === 'closedUp' || k === 'wink')) {
    const warm = mix(skin, '#e2603f', 0.34);
    for (const s of [-1, 1]) for (let j = -8; j < 8; j++) for (let i = -15; i < 15; i++) {
      const d = ((i + 0.5) / 15) ** 2 + ((j + 0.5) / 7.5) ** 2;
      if (d > 1 || (d > 0.35 && (i + j) & 1)) continue;
      ctx.fillStyle = warm;
      ctx.fillRect(mid + s * 35 + i, y(layout.eyeY) + 22 + j, 1, 1);
    }
  }
  const mouth = 40 * face.mouthWidth;
  stamp(ctx, mid - mouth / 2, y(layout.mouthY) - 7, Math.round(mouth), 22, false, (g) => {
    g.scale(mouth / 44, 1.14);
    drawMouth(g, face.mouth, line, lipColor(line, character), crease);
  });
  ([-1, 1] as const).forEach((side, i) => {
    const [w, h] = [Math.round(50 * 0.9 * wide), Math.round(24 * 1.14 * high) + 6];
    const from = mid + side * y(layout.eyeX) - w / 2;
    stamp(ctx, from, y(layout.eyeY) - h / 2 - 1, w + 2, h, side < 0, (g) => {
      g.scale(w / 50, (h - 6) / 24);
      g.translate(0, 3);
      drawEye(g, face.eyes[i]!, face, man, side, { iris, lash: mix(hair, '#120c14', 0.86), crease });
    });
    stamp(ctx, mid + side * y(layout.eyeX) - 20, y(layout.browY) - 13, 42, 26, side < 0, (g) => {
      g.scale(0.9, 1.14);
      drawBrow(g, face.brows[i]!, face, man, mix(hair, '#1a0f16', 0.45));
    });
  });
  ctx.restore();
  if (options.paint) ctx.drawImage(options.paint, 0, 0, size, size);
}

/** In a box of 50 by 24, the nose at its left. */
function drawEye(g: Ctx, kind: EyeKind, { eyeStyle, eyeFit }: ResolvedFace, man: boolean, side: 1 | -1, { iris, lash, crease }: { iris: string; lash: string; crease: string }): void {
  const tilt = eyeStyle.tilt * 9;
  if (kind === 'closedUp' || kind === 'wink' || kind === 'closedDown') {
    const down = kind === 'closedDown';
    const c = down ? bend([5, 13], [14, 20], [32, 20], [44, 13 - tilt]) : bend([6, 17], [14, 6], [33, 6], [43, 17 - tilt]);
    stroke(g, lash, c, 2.6);
    const [near, end] = [c[STEPS - 6]!, c[STEPS - 2]!];
    stroke(g, lash, [end, [48, end[1] - (down ? 2 : -1)]], 1.6);
    stroke(g, lash, [near, [44, near[1] + (down ? 3.5 : -2)]], 1.2);
    if (down) stroke(g, crease, bend([12, 7], [20, 5], [32, 5], [40, 9]), 1);
    return;
  }
  const lower = (kind === 'wide' ? -1.6 : kind === 'half' ? 4.2 : 0) + (man ? 1.9 : 0) + (eyeStyle.lidded ? 2.8 : 0);
  const top = 5.2 + lower;
  const inner: Point = [5, 15];
  const outer: Point = [43.5, 10.5 + lower * 0.5 - tilt];
  const lift = man ? 1.6 : 0;
  const up = bend(inner, [11, top - 1], [30, top - 4], outer);
  const white = [...up, ...bend(outer, [41, 20 - lift], [30, 22.6 - lift], [18, 21.6 - lift]), inner];
  const k = (kind === 'wide' ? 0.84 : 1) * (man ? 0.95 : 1) * (eyeFit.iris ?? 1);
  const [cx, cy] = [24.5, 13.2];
  const under = (drop: number) => up.map(([x, y]): Point => [x, y + drop]);
  within(g, white, () => {
    g.fillStyle = '#f6f0ec';
    g.fillRect(0, -10, 60, 50);
    stroke(g, '#baacb8', under(1.6), 3.2);
    oval(g, mix(iris, '#0a1222', 0.66), cx, cy, 9.2 * k, 10.2 * k);
    oval(g, mix(iris, '#0a1a28', 0.12), cx, cy + 1.2, 7.7 * k, 8.2 * k);
    oval(g, mix(iris, '#eafff0', 0.48), cx, cy + 5.2 * k, 5.6 * k, 3.6 * k);
    oval(g, mix(iris, '#080c16', 0.9), cx, cy - 0.2, (man ? 3.5 : 3.1) * k, (man ? 3.5 : 4.3) * k);
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, 9.2 * k, 10.2 * k, 0, 0, Math.PI * 2);
    g.clip();
    stroke(g, mix(iris, '#080c16', 0.9), under(1.2), 3);
    g.restore();
    // Light from the same side in both eyes.
    oval(g, '#ffffff', cx - side * 3.9, Math.max(cy - 4.2, top + 3.4), 2.5, 2.3);
    oval(g, '#ffffff', cx + side * 3.6, cy + 4.8, 1.3, 1.2);
  });
  const thick = up.map(([x, y], i): Point => [x, y - (man ? 2 : 2.9) * Math.sin(Math.PI * Math.min(1, 0.16 + (0.84 * i) / (STEPS - 1))) ** 0.6 - 0.3]).reverse();
  const [, e] = outer;
  poly(g, lash, [...up, [44.5, e + 1.4], man ? [46.4, e - 0.8] : [48.6, e - 3.6], [44, e - 2]] .concat(thick as [number, number][]) as Point[]);
  if (!man) poly(g, lash, [[41.5, e + 0.5], [47.6, e + 1.6], [42.6, e + 3.2]]);
  stroke(g, mix(lash, crease, 0.25), bend([41.5, 15 + lower * 0.3 - tilt * 0.5], [38, 20.5 - lift], [30, 22.3 - lift], [20, 21.9 - lift]), 1.1);
  stroke(g, crease, bend([11, top - 2.4], [18, top - 5.2], [32, top - 5.6], [41, e - 5.4]), 1);
}

/** In a box of 44 by 20, the nose at its left. */
function drawBrow(g: Ctx, pose: BrowPose, { browStyle }: ResolvedFace, man: boolean, color: string): void {
  const a = (pose.angle + browStyle.angle) * 7.4;
  const up = -pose.lift * 0.42;
  const arch = (pose.arch + browStyle.arch - 4) * 0.3;
  const thick = (man ? 2.7 : 1.9) * (browStyle.width / 5);
  const line = bend([4, 13 + a + up], [14, 9.4 + a * 0.5 + up - arch], [28, 7.4 - a * 0.3 + up - arch], [40, 12 - a * 0.5 + up]);
  const edge = (k: number) => line.map(([x, y], i): Point => [x, y + k * thick * (1 - 0.75 * (i / (STEPS - 1)) ** 2)]);
  poly(g, color, [...edge(-1), ...edge(0.6).reverse()]);
}

const INSIDE = '#7a2228';
const TONGUE = '#de706c';
/** In a box of 44 by 18. */
function drawMouth(g: Ctx, kind: MouthKind, line: string, lip: string, crease: string): void {
  const curve = (points: readonly Point[], width = 1.3) => stroke(g, lip, points, width);
  const hole = (edge: readonly Point[], teeth: number, tongue: readonly [number, number, number] | null) => {
    poly(g, INSIDE, edge);
    within(g, edge, () => {
      if (tongue) oval(g, TONGUE, 22, ...tongue);
      if (teeth) {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, 44, teeth);
      }
    });
    stroke(g, lip, [...edge, edge[0]!], 1);
  };
  const open = (w: number, h: number) => [...bend([22 - w, 5], [18, 6.2], [26, 6.2], [22 + w, 5]), ...bend([22 + w, 5], [22 + w * 0.6, 5 + h * 1.3], [22 - w * 0.6, 5 + h * 1.3], [22 - w, 5])];
  switch (kind) {
    case 'line': return curve([[16.5, 7.8], [27.5, 7.8]], 1.2);
    case 'smile':
      curve(bend([12.5, 6.4], [17.5, 9.8], [26.5, 9.8], [31.5, 6.4]));
      return stroke(g, crease, [[19.5, 12.2], [24.5, 12.2]], 1);
    case 'frown': return curve(bend([14.5, 9.6], [19, 6.8], [25, 6.8], [29.5, 9.6]));
    case 'smirk':
      curve(bend([14, 8.8], [19, 10], [27, 9.6], [32.5, 5]));
      return stroke(g, crease, [[33.5, 3.5], [34.2, 6]], 1);
    case 'o':
      oval(g, lip, 22, 8.5, 3.9, 4.6);
      oval(g, INSIDE, 22, 8.5, 2.9, 3.6);
      return oval(g, TONGUE, 22, 11, 1.9, 1.1);
    case 'open': return hole(open(8.5, 8), 7.7, [12.6, 4.6, 2.6]);
    case 'grin': return hole(open(11.5, 7.5), 9.4, null);
    case 'laugh': return hole([...bend([10, 4.4], [18, 5.8], [26, 5.8], [34, 4.4]), ...bend([34, 4.4], [30.5, 18.5], [13.5, 18.5], [10, 4.4])], 8, [15, 6, 2.8]);
    case 'shout': return hole([...bend([14, 3], [19, 1.6], [25, 1.6], [30, 3]), ...bend([30, 3], [33, 18.5], [11, 18.5], [14, 3])], 5.2, [15.6, 5, 2.6]);
    case 'grit': {
      const edge: Point[] = [[13, 5.4], [31, 5.4], [32.4, 8], [31, 11.4], [13, 11.4], [11.6, 8]];
      poly(g, '#ffffff', edge);
      for (const x of [17.5, 22.5, 27.5]) stroke(g, '#baacb8', [[x, 6.2], [x, 10.8]], 1);
      stroke(g, line, [...edge, edge[0]!], 1.1);
      stroke(g, line, [[12, 8.5], [32, 8.5]], 1);
    }
  }
}
