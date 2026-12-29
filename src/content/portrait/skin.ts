/**
 * Tattoos, scars, freckles and moles on portraits. Each design is drawn flat
 * once, then its pixels are laid around the figure for the side in view, so it
 * bends with the skin and goes round the edge. Makeup is part of the face art.
 */
import { SKIN_AREAS, type SkinArea, type SkinDetail } from '../../core/skin';
import type { CharacterData } from '../../core/types';
import { DESIGNS, drawDesign } from '../skin/designs';
import { HEM, armpit, bodySurface, type BodyLook } from './body';
import { headSurface } from './face';
import { CX, type Ctx } from './kit';
import { Seen, around, curve, project, type Surface, type View } from './space';

const TAU = Math.PI * 2;
const REPEATS = new Set(DESIGNS.filter((d) => d.around).map((d) => d.id));
/** Usual way around an upper arm in centimeters, for patterns that repeat. */
const ARM_GIRTH = 25;

/** Where a detail is on a surface: an angle around it and a height, with drawing units per centimeter. */
export interface Spot {
  angle: number;
  y: number;
  cm: number;
  /** How far inside its area a place of the flat art is; below 0 is outside. */
  within(x: number, y: number): number;
}

// Face square (256 units, eyes at 21.6 and 104, mouth at 163) to the drawing. Cheeks are narrower here than on the 3D heads.
const faceX = curve([[0, 0], [21.6, 69], [30, 80], [40, 88], [70, 106]]);
const faceY = (v: number) => 350 + ((v * 256 - 104) * 100) / 59;
const everywhere = () => 1;
/** Below this the arms part from the chest. */
const PARTED = 700;

/** Finds the place of a detail, or null for areas a bust doesn't have. */
export function spotOf({ area, x, y }: Pick<SkinDetail, 'area' | 'x' | 'y'>, body: BodyLook, surface: Surface): Spot | null {
  const a = armpit(body);
  const inner = (at: number) => Math.asin(Math.min(0.97, a / surface.half(at)));
  switch (area) {
    case 'face': {
      const at = faceY(y);
      const u = x * 256;
      // As a share of the face's width, so what is on a cheek stays on it down to the chin.
      return { angle: Math.sign(u) * Math.asin(faceX(Math.abs(u)) / 113), y: at, cm: 15, within: everywhere };
    }
    case 'neck':
      return { angle: x * TAU, y: 455 + 115 * y, cm: 9, within: everywhere };
    case 'torso': {
      const at = 540 + 687 * y;
      // Arms take up the sides of the outline, so a quarter turn ends at the armpit.
      const side = Math.min(1, Math.abs(x) * 4);
      const angle = Math.abs(x) <= 0.25 ? side * inner(at) : Math.PI - (2 - Math.abs(x) * 4) * inner(at);
      return { angle: Math.sign(x) * angle, y: at, cm: 11, within: (px, py) => (py < PARTED ? 1 : a - Math.abs(px)) };
    }
    case 'leftArm':
    case 'rightArm': {
      const s = area === 'leftArm' ? 1 : -1;
      const at = 610 + 825 * y;
      // 0 is the outside of the arm, a quarter turn its front.
      const forward = -s * x;
      return { angle: s * (Math.PI / 2 - forward * 2 * (Math.PI / 2 - inner(at))), y: at, cm: 11, within: (px, py) => s * px - (py < PARTED ? a - 24 : a + 5) };
    }
    default:
      return null;
  }
}

/** A flat design's pixels, `side` by `side`. */
export interface Tile {
  side: number;
  data: Uint8ClampedArray;
}

/** A picture and the corner it goes to, in drawing units; `scale` pixels to the unit. */
export interface Patch {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const COLUMNS = 40;
const ROW = 6;

/** What is seen at a few places across one height: place on the picture, way along the skin from the detail, nearness. */
function across(seen: Seen, flat: Surface, spot: Spot, y: number, band: boolean): Float64Array {
  const { surface, view } = seen;
  const { l, r } = seen.row(y);
  const out = new Float64Array((COLUMNS + 1) * 4);
  // Lengths along the skin, counted from the detail.
  const point = (a: number) => around(flat, a, y);
  const from = l - view.yaw;
  const step = (r - l) / COLUMNS;
  let [px, , pz] = point(from);
  let run = 0;
  for (let i = 0; i <= COLUMNS; i++) {
    const a = from + i * step;
    const [x, , z] = point(a);
    run += Math.hypot(x - px, z - pz);
    [px, pz] = [x, z];
    const [sx, , near] = project(view, around(surface, a, y));
    out.set([sx, run, near, spot.within(x, y)], i * 4);
  }
  // Where the detail's middle falls: inside this span, or past one of its ends.
  let to = spot.angle - from;
  to -= TAU * Math.round((to - (r - l) / 2) / TAU);
  let middle: number;
  if (to >= 0 && to <= r - l) {
    const i = Math.min(COLUMNS - 1, Math.floor(to / step));
    middle = out[i * 4 + 1]! + (out[i * 4 + 5]! - out[i * 4 + 1]!) * (to / step - i);
  } else {
    const end = to < 0 ? 0 : r - l;
    const n = 12;
    middle = to < 0 ? 0 : run;
    let last = point(from + end);
    for (let i = 1; i <= n; i++) {
      const p = point(from + end + ((to - end) * i) / n);
      middle += Math.sign(to) * Math.hypot(p[0] - last[0], p[2] - last[2]);
      last = p;
    }
  }
  if (band) {
    // Patterns that repeat go by the share of the arm instead, so they meet themselves.
    const inner = Math.abs(spot.angle) < 1e-9 ? 1 : Math.asin(Math.min(0.97, armOf(spot, flat, y)));
    for (let i = 0; i <= COLUMNS; i++) {
      const a = from + i * step - spot.angle;
      out[i * 4 + 1] = ((a - TAU * Math.round(a / TAU)) / (2 * (Math.PI / 2 - inner))) * 0.5;
    }
  } else for (let i = 0; i <= COLUMNS; i++) out[i * 4 + 1]! -= middle;
  return out;
}

/** Share of the half width at which the arm begins. */
const armOf = (spot: Spot, surface: Surface, y: number): number => {
  const half = surface.half(y);
  let x = half;
  while (x > 1 && spot.within(Math.sign(spot.angle) * x, y) > 0) x -= 2;
  return x / half;
};

/** Lays a design's pixels around a surface. Null when none of it is in view. */
export function lay(tile: Tile, detail: Pick<SkinDetail, 'design' | 'size' | 'angle'>, spot: Spot, seen: Seen, scale: number, bottom = HEM): Patch | null {
  const { view } = seen;
  const band = REPEATS.has(detail.design);
  const turn = band ? 0 : ((detail.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const size = detail.size * spot.cm;
  const reach = (size / 2) * (band ? 1 : Math.abs(cos) + Math.abs(sin));
  const times = band ? Math.max(3, Math.round(ARM_GIRTH / detail.size)) : 1;
  const flat: Surface = { half: seen.surface.half, front: seen.surface.front, back: seen.surface.back, ...(seen.surface.mid ? { mid: seen.surface.mid } : {}) };
  const slide = Math.abs(view.pitch) * 160;
  const y0 = Math.floor(spot.y - reach - slide);
  const y1 = Math.min(bottom, Math.ceil(spot.y + reach + slide));
  if (y1 <= y0) return null;

  const rows: Float64Array[] = [];
  let [x0, x1] = [Infinity, -Infinity];
  for (let y = y0; y <= y1 + ROW; y += ROW) {
    const row = across(seen, flat, spot, y, band);
    rows.push(row);
    for (let i = 0; i <= COLUMNS; i++) {
      // One place further than the design, so its edge isn't cut.
      const near = band || [i - 1, i, i + 1].some((k) => k >= 0 && k <= COLUMNS && Math.abs(row[k * 4 + 1]!) <= reach) || (i < COLUMNS && row[i * 4 + 1]! < 0 && row[i * 4 + 5]! > 0) || (i > 0 && row[i * 4 - 3]! < 0 && row[i * 4 + 1]! > 0);
      if (!near) continue;
      x0 = Math.min(x0, row[i * 4]!);
      x1 = Math.max(x1, row[i * 4]!);
    }
  }
  if (x1 <= x0) return null;
  x0 = Math.floor(x0);
  const width = Math.ceil((x1 - x0) * scale) + 1;
  const height = Math.ceil((y1 - y0) * scale);
  const data = new Uint8ClampedArray(width * height * 4);
  const { side, data: from } = tile;
  let any = false;

  for (let v = 0; v < height; v++) {
    const py = y0 + (v + 0.5) / scale;
    const at = (py - y0) / ROW;
    const k = Math.min(rows.length - 2, Math.floor(at));
    const [upper, lower, t] = [rows[k]!, rows[k + 1]!, at - k];
    const read = (i: number) => upper[i]! + (lower[i]! - upper[i]!) * t;
    let [ax, as, an, aw] = [read(0), read(1), read(2), read(3)];
    for (let i = 1; i <= COLUMNS; i++) {
      const [bx, bs, bn, bw] = [read(i * 4), read(i * 4 + 1), read(i * 4 + 2), read(i * 4 + 3)];
      const first = Math.max(0, Math.ceil((ax - x0) * scale - 0.5));
      const last = Math.min(width - 1, Math.ceil((bx - x0) * scale - 0.5) - 1);
      if ((aw > 0 || bw > 0) && (band || (Math.min(as, bs) <= reach && Math.max(as, bs) >= -reach))) {
        for (let u = first; u <= last; u++) {
          const f = ((u + 0.5) / scale + x0 - ax) / (bx - ax);
          if (aw + (bw - aw) * f <= 0) continue;
          const s = as + (bs - as) * f;
          const dy = py - (an + (bn - an) * f) * view.pitch - spot.y;
          let tx: number;
          let ty: number;
          if (band) {
            tx = s * times;
            tx -= Math.floor(tx);
            ty = dy / size + 0.5;
          } else {
            tx = (s * cos + dy * sin) / size + 0.5;
            ty = (dy * cos - s * sin) / size + 0.5;
          }
          if (tx < 0 || tx >= 1 || ty < 0 || ty >= 1) continue;
          // Blend the four nearest pixels by how solid they are.
          const gx = tx * side - 0.5;
          const gy = ty * side - 0.5;
          const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
          const [fx, fy] = [gx - ix, gy - iy];
          let [r, g, b, alpha] = [0, 0, 0, 0];
          for (let c = 0; c < 4; c++) {
            let qx = ix + (c & 1);
            const qy = iy + (c >> 1);
            if (band) qx = (qx + side) % side;
            if (qx < 0 || qy < 0 || qx >= side || qy >= side) continue;
            const p = (qy * side + qx) * 4;
            const w = (c & 1 ? fx : 1 - fx) * (c >> 1 ? fy : 1 - fy) * from[p + 3]!;
            r += from[p]! * w;
            g += from[p + 1]! * w;
            b += from[p + 2]! * w;
            alpha += w;
          }
          if (alpha < 0.5) continue;
          const o = (v * width + u) * 4;
          data[o] = r / alpha;
          data[o + 1] = g / alpha;
          data[o + 2] = b / alpha;
          data[o + 3] = alpha;
          any = true;
        }
      }
      [ax, as, an, aw] = [bx, bs, bn, bw];
    }
  }
  return any ? { x: x0, y: y0, width, height, data } : null;
}

// ---------------------------------------------------------------- drawing

/** Pixels to the drawing unit. Large designs make do with fewer. */
const scaleFor = (size: number) => (size > 200 ? 1.5 : 2);
const MOST = 80;

const tiles = new Map<string, Tile | null>();
function tileOf({ design, color }: SkinDetail, tone: string, side: number): Tile | null {
  const key = [design, color, tone, side].join();
  let tile = tiles.get(key);
  if (tile !== undefined) return tile;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (g) {
    g.translate(side / 2, side / 2);
    g.scale(side, side);
    drawDesign(g, design, color, tone);
  }
  tile = g ? { side, data: g.getImageData(0, 0, side, side).data } : null;
  if (tiles.size >= MOST) tiles.clear(); // someone is dragging a color picker
  tiles.set(key, tile);
  return tile;
}

interface Laid {
  canvas: HTMLCanvasElement;
  tile: Tile;
  surface: Surface;
  yaw: number;
  pitch: number;
  at: Patch | null;
}
/** The last picture of each detail, kept while the figure holds still. */
const laid = new Map<string, Laid>();

/** Draws the details of some areas as seen from one side. */
function drawDetails(ctx: Ctx, c: CharacterData, body: BodyLook, surface: Surface, view: View, areas: readonly SkinArea[], bottom: number): void {
  const details = c.skin?.details;
  if (!details || typeof document === 'undefined') return;
  for (const d of details) {
    if (!areas.includes(d.area)) continue;
    const spot = spotOf(d, body, surface);
    if (!spot) continue;
    const size = d.size * spot.cm;
    const scale = scaleFor(size);
    const tile = tileOf(d, c.tints.skin!, Math.min(640, Math.max(16, Math.ceil(size * scale))));
    if (!tile) continue;
    // Steps too small to see, so the idle sway doesn't redraw every frame.
    const [yaw, pitch] = [Math.round(view.yaw * 400) / 400, Math.round(view.pitch * 400) / 400];
    const key = [d.design, d.area, d.x, d.y, d.size, d.angle].join();
    let known = laid.get(key);
    if (!known || known.tile !== tile || known.surface !== surface || known.yaw !== yaw || known.pitch !== pitch) {
      const canvas = known?.canvas ?? document.createElement('canvas');
      const at = lay(tile, d, spot, new Seen(surface, { yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), pitch }), scale, bottom);
      if (at) {
        canvas.width = at.width;
        canvas.height = at.height;
        canvas.getContext('2d')?.putImageData(new ImageData(at.data, at.width, at.height), 0, 0);
      }
      known = { canvas, tile, surface, yaw, pitch, at };
      if (laid.size >= MOST) laid.clear();
      laid.set(key, known);
    }
    const { at, canvas } = known;
    if (!at) continue;
    ctx.save();
    ctx.globalAlpha = d.opacity ?? 1;
    ctx.drawImage(canvas, at.x, at.y, at.width / scale, at.height / scale);
    ctx.restore();
  }
}

const ON_BODY = SKIN_AREAS.filter((a) => a !== 'face');

/** What is on the neck, chest, back and arms, over the skin and under the clothes. */
export const drawBodySkin = (ctx: Ctx, c: CharacterData, body: BodyLook, view: View): void =>
  drawDetails(ctx, c, body, bodySurface(body), view, ON_BODY, HEM);

/** The neck again, for when it is drawn over the jaw from behind. */
export function drawNapeSkin(ctx: Ctx, c: CharacterData, body: BodyLook, view: View): void {
  if (!c.skin?.details?.some((d) => d.area === 'neck')) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(CX - 120, 428, 240, 80);
  ctx.clip();
  drawDetails(ctx, c, body, bodySurface(body), view, ['neck'], HEM);
  ctx.restore();
}

export const drawFaceDetails = (ctx: Ctx, c: CharacterData, body: BodyLook, view: View): void => {
  if (!c.skin?.details?.some((d) => d.area === 'face')) return;
  const head = headSurface(c, body);
  drawDetails(ctx, c, body, head, view, ['face'], head.chin);
};
