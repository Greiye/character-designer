/**
 * Turning flat drawings around a figure. A `Surface` says how wide and deep
 * the figure is at every height. Art is drawn flat, as seen from straight
 * ahead or straight behind, on a context from `onto`; it wraps every line
 * around the surface and folds away what faces off the picture.
 */
import { CX, type Ctx, type Pt } from './kit';

export type Vec3 = readonly [x: number, y: number, z: number];

/** x to the viewer's right, y down, z toward the viewer, all in drawing units. */
export interface View {
  /** Radians, kept within half a turn: 0 faces the viewer, a quarter turn faces right. */
  yaw: number;
  cos: number;
  sin: number;
  /** How far near points slide down (looking down) or up. */
  pitch: number;
}

const TAU = Math.PI * 2;
export const wrapAngle = (a: number): number => a - TAU * Math.ceil((a - Math.PI) / TAU);

export function viewAt(yaw: number, pitch = 0): View {
  const y = wrapAngle(yaw);
  return { yaw: y, cos: Math.cos(y), sin: Math.sin(y), pitch };
}

/** Place on the picture, and how near it is. */
export function project(v: View, [x, y, z]: Vec3): [x: number, y: number, near: number] {
  const near = z * v.cos - x * v.sin;
  return [CX + x * v.cos + z * v.sin, y + near * v.pitch, near];
}

type Along = (y: number) => number;

export interface Surface {
  /** Half the width, and the front and back depth, at a height. */
  half: Along;
  front: Along;
  back: Along;
  /** Depth of the widest point (default 0). */
  mid?: Along;
  /** Extra depth on the front, for a nose. */
  bump?(x: number, y: number): number;
}

/**
 * Smooth line through `[y, value]` keys that never overshoots them. Flat past
 * the ends. Read from a table filled as it is used, since every point of a
 * drawing asks for a few.
 */
export function curve(keys: readonly (readonly [number, number])[]): Along {
  const exact = through(keys);
  const from = keys[0]![0];
  const last = keys[keys.length - 1]![0];
  const table = new Float64Array(Math.ceil((last - from) * FINE) + 2).fill(NaN);
  const read = (i: number): number => {
    const v = table[i]!;
    return v === v ? v : (table[i] = exact(from + i / FINE));
  };
  return (y) => {
    const at = (Math.min(last, Math.max(from, y)) - from) * FINE;
    const i = Math.floor(at);
    const a = read(i);
    return at === i ? a : a + (read(i + 1) - a) * (at - i);
  };
}

/** Table entries per drawing unit. */
const FINE = 2;

function through(keys: readonly (readonly [number, number])[]): Along {
  const n = keys.length;
  const slope = keys.slice(1).map(([y, v], i) => (v - keys[i]![1]) / (y - keys[i]![0]));
  const tangent = keys.map((_, i) => {
    const [a, b] = [slope[i - 1], slope[i]];
    if (a === undefined) return b!;
    if (b === undefined) return a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (y) => {
    if (y <= keys[0]![0]) return keys[0]![1];
    if (y >= keys[n - 1]![0]) return keys[n - 1]![1];
    let i = 0;
    while (y > keys[i + 1]![0]) i++;
    const [y0, v0] = keys[i]!;
    const [y1, v1] = keys[i + 1]!;
    const h = y1 - y0;
    const t = (y - y0) / h;
    return (
      v0 * (2 * t ** 3 - 3 * t * t + 1) + tangent[i]! * h * (t ** 3 - 2 * t * t + t) +
      v1 * (3 * t * t - 2 * t ** 3) + tangent[i + 1]! * h * (t ** 3 - t * t)
    );
  };
}

/** Point on the surface at an angle around it: 0 the front, a quarter turn the viewer's right. */
export function around(s: Surface, a: number, y: number, lift = 1): Vec3 {
  const c = Math.cos(a);
  const x = s.half(y) * Math.sin(a) * lift;
  const mid = s.mid?.(y) ?? 0;
  const depth = c > 0 ? s.front(y) - mid : mid - s.back(y);
  return [x, y, mid + c * depth * lift + (c > 0 && s.bump ? s.bump(x, y) : 0)];
}

// Angles tried when looking for the outline; closer together at the front, where the nose is.
const ANGLES: number[] = [];
for (let d = -180; d < 180; d += 5) ANGLES.push((d * Math.PI) / 180);
for (const d of [1.2, 2.5, 3.7, 6.5, 8]) ANGLES.push((d * Math.PI) / 180, (-d * Math.PI) / 180);
const SINES = ANGLES.map(Math.sin);
const COSINES = ANGLES.map(Math.cos);

interface Row {
  /** Angle to the viewer's line of sight where the surface turns away, left and right. */
  l: number;
  r: number;
}

/** A surface seen from one side: knows its outline. */
export class Seen {
  private readonly rows = new Map<number, Row>();

  constructor(
    readonly surface: Surface,
    readonly view: View,
  ) {}

  row(y: number): Row {
    const key = Math.round(y);
    let row = this.rows.get(key);
    if (row) return row;
    row = { l: -Math.PI / 2, r: Math.PI / 2 };
    if (this.surface.half(key) > 0.5) {
      let min = Infinity;
      let max = -Infinity;
      const s = this.surface;
      const { cos, sin, yaw } = this.view;
      const [half, front, back, mid] = [s.half(key), s.front(key), s.back(key), s.mid?.(key) ?? 0];
      for (let i = 0; i < ANGLES.length; i++) {
        const a = ANGLES[i]!;
        const [sa, ca] = [SINES[i]!, COSINES[i]!];
        const x = half * sa;
        const z = mid + ca * (ca > 0 ? front - mid : mid - back) + (ca > 0 && s.bump ? s.bump(x, key) : 0);
        const px = x * cos + z * sin;
        const b = wrapAngle(a + yaw);
        // The near half decides, so a flat side doesn't flip the ends over.
        if (px < min && b < 0.6) (min = px), (row.l = b);
        if (px > max && b > -0.6) (max = px), (row.r = b);
      }
    }
    this.rows.set(key, row);
    return row;
  }

  /** Point `b` radians from the line of sight. */
  at(b: number, y: number): Pt {
    const [x, py] = project(this.view, around(this.surface, b - this.view.yaw, y));
    return [x, py];
  }

  /** Left and right edge between two heights, top down, closer together near the top, where it is round. */
  sides(y0: number, y1: number, step = 7): { left: Pt[]; right: Pt[] } {
    const left: Pt[] = [];
    const right: Pt[] = [];
    const n = Math.max(1, Math.ceil((y1 - y0) / step));
    for (let i = 0; i <= n; i++) {
      const y = y0 + (y1 - y0) * (i / n) ** 1.7;
      const row = this.row(y);
      left.push(this.at(row.l, y));
      right.push(this.at(row.r, y));
    }
    return { left, right };
  }

  outline(y0: number, y1: number, step?: number): Pt[] {
    const { left, right } = this.sides(y0, y1, step);
    return [...left, ...right.reverse()];
  }
}

interface Mark {
  x: number;
  y: number;
  /** -1 or 1 when folded onto the left or right edge, else 0. */
  hidden: number;
  /** Radians from the nearer edge; below 0 is out of sight. */
  inward: number;
  /** On the line where front and back art meet. */
  seam: boolean;
}

/**
 * A closed line that goes round the far side comes back along the edge of the
 * picture. Only the stretch between where it leaves and returns is outline;
 * anything past that would be a line beside nothing.
 */
function trimFolds(path: Mark[]): Mark[] {
  const n = path.length;
  const first = path.findIndex((m) => !m.hidden);
  if (first < 0) return path;
  // It can start anywhere, so start where it shows.
  const line = [...path.slice(first, n - 1), ...path.slice(0, first + 1)];
  const out: Mark[] = [];
  for (let i = 0; i < line.length; ) {
    const { hidden } = line[i]!;
    let end = i;
    while (end < line.length && line[end]!.hidden === hidden) end++;
    const run = line.slice(i, end);
    const [from, to] = [line[i - 1], line[end]];
    if (hidden && from && to) {
      const [low, high] = [Math.min(from.y, to.y) - 1, Math.max(from.y, to.y) + 1];
      out.push(...run.filter((m) => m.y >= low && m.y <= high));
    } else out.push(...run);
    i = end;
  }
  return out;
}

/** Longest straight piece of a path, so lines bend with the surface. */
const PIECE = 16;

/** The parts of a canvas context the portrait art uses, wrapped around a surface. */
class Wrapped {
  private paths: Mark[][] = [];
  private closed = new Set<Mark[]>();
  private pen: [number, number] = [0, 0];
  private start: [number, number] = [0, 0];
  private readonly offset: number;

  constructor(
    private readonly ctx: Ctx,
    private readonly seen: Seen,
    private readonly side: 'front' | 'back',
  ) {
    // Keeps the art's middle within half a turn of the viewer, so it folds to the nearer edge.
    const { yaw } = seen.view;
    this.offset = side === 'front' ? yaw : yaw > 0 ? yaw - Math.PI : yaw + Math.PI;
  }

  private mark(x: number, y: number): Mark {
    const w = Math.max(0.5, this.seen.surface.half(y));
    const s = Math.min(1, Math.max(-1, (x - CX) / w));
    const seam = Math.abs(s) > 0.994;
    // Front and back art overlap a little where they meet, or the background shines through.
    const b = Math.asin(s) + this.offset + (seam ? Math.sign(s) * 0.012 : 0);
    const { l, r } = this.seen.row(y);
    const hidden = b <= l + 0.035 ? -1 : b >= r - 0.035 ? 1 : 0;
    const [px, py] = this.seen.at(hidden < 0 ? l : hidden > 0 ? r : b, y);
    return { x: px, y: py, hidden, inward: Math.min(b - l, r - b), seam };
  }

  private add(x: number, y: number): void {
    const [fx, fy] = this.pen;
    const n = Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / PIECE));
    const path = this.paths[this.paths.length - 1];
    if (!path) return this.moveTo(x, y);
    for (let i = 1; i <= n; i++) path.push(this.mark(fx + ((x - fx) * i) / n, fy + ((y - fy) * i) / n));
    this.pen = [x, y];
  }

  beginPath(): void {
    this.paths = [];
    this.closed.clear();
  }
  moveTo(x: number, y: number): void {
    this.paths.push([this.mark(x, y)]);
    this.pen = this.start = [x, y];
  }
  lineTo(x: number, y: number): void {
    this.add(x, y);
  }
  closePath(): void {
    if (!this.paths.length) return;
    this.add(...this.start);
    this.closed.add(this.paths[this.paths.length - 1]!);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    const [fx, fy] = this.pen;
    this.bezierCurveTo(fx + ((cx - fx) * 2) / 3, fy + ((cy - fy) * 2) / 3, x + ((cx - x) * 2) / 3, y + ((cy - y) * 2) / 3, x, y);
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void {
    const [fx, fy] = this.pen;
    const size = Math.hypot(ax - fx, ay - fy) + Math.hypot(bx - ax, by - ay) + Math.hypot(x - bx, y - by);
    const n = Math.min(24, Math.max(5, Math.ceil(size / 11)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const k = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3] as const;
      this.add(k[0] * fx + k[1] * ax + k[2] * bx + k[3] * x, k[0] * fy + k[1] * ay + k[2] * by + k[3] * y);
    }
  }
  ellipse(x: number, y: number, rx: number, ry: number, turn: number, from: number, to: number): void {
    const n = Math.min(36, Math.max(12, Math.ceil((rx + ry) / 1.6)));
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      const [ex, ey] = [rx * Math.cos(a), ry * Math.sin(a)];
      const px = x + ex * Math.cos(turn) - ey * Math.sin(turn);
      const py = y + ex * Math.sin(turn) + ey * Math.cos(turn);
      if (i) this.add(px, py);
      else this.moveTo(px, py);
    }
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }

  /** Whether a path shows at all: some of it faces the viewer, or it spans the picture. The last sliver of something going round the edge is left out. */
  private shows(path: Mark[]): boolean {
    const first = path[0]!.hidden;
    return path.some((m) => m.inward > 0.2) || path.every((m) => !m.hidden) || path.some((m) => m.hidden && m.hidden !== (first || m.hidden));
  }
  private trace(): boolean {
    this.ctx.beginPath();
    let any = false;
    for (const path of this.paths) {
      if (!this.shows(path)) continue;
      any = true;
      path.forEach((m, i) => (i ? this.ctx.lineTo(m.x, m.y) : this.ctx.moveTo(m.x, m.y)));
    }
    return any;
  }
  fill(rule: CanvasFillRule = 'nonzero'): void {
    if (this.trace()) this.ctx.fill(rule);
  }
  clip(rule: CanvasFillRule = 'nonzero'): void {
    this.trace(); // an empty path hides everything, as it should
    this.ctx.clip(rule);
  }
  stroke(): void {
    this.ctx.beginPath();
    for (const whole of this.paths) {
      if (!this.shows(whole)) continue;
      const closed = this.closed.has(whole);
      const path = closed ? trimFolds(whole) : whole;
      let down = false;
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!];
        const folded = a.hidden && b.hidden;
        // No line where front and back art join, except along the outline. An open line, like trim, ends at the edge.
        if (folded ? !closed : a.seam && b.seam) {
          down = false;
          continue;
        }
        if (!down) this.ctx.moveTo(a.x, a.y);
        this.ctx.lineTo(b.x, b.y);
        down = true;
      }
    }
    this.ctx.stroke();
  }

  save(): void { this.ctx.save(); }
  restore(): void { this.ctx.restore(); }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient {
    return this.ctx.createLinearGradient(x0, y0, x1, y1);
  }
  set fillStyle(v: string | CanvasGradient) { this.ctx.fillStyle = v; }
  set strokeStyle(v: string) { this.ctx.strokeStyle = v; }
  set lineWidth(v: number) { this.ctx.lineWidth = v; }
  set lineCap(v: CanvasLineCap) { this.ctx.lineCap = v; }
  set globalAlpha(v: number) { this.ctx.globalAlpha = v; }
}

/**
 * A context that wraps flat art around a surface. `front` art is drawn as
 * seen from ahead, `back` art as seen from behind. It has the path calls,
 * linear gradients and styles only; gradients stay flat, so keep them vertical.
 */
export const onto = (ctx: Ctx, seen: Seen, side: 'front' | 'back'): Ctx => new Wrapped(ctx, seen, side) as unknown as Ctx;

/** Keeps the last few results of making something from numbers, like a surface for a body. */
export function remember<T>(make: (...from: number[]) => T, most = 40): (...from: number[]) => T {
  const kept = new Map<string, T>();
  return (...from) => {
    const key = from.join();
    let value = kept.get(key);
    if (!value) {
      if (kept.size >= most) kept.clear();
      kept.set(key, (value = make(...from)));
    }
    return value;
  };
}

/** Whether that side can be seen at all. */
export const facing = (view: View, side: 'front' | 'back'): number => (side === 'front' ? view.cos : -view.cos);
