/** Small painting tools: everything is drawn in a region's own pixels, clipped to it. */
import { mix, withAlpha } from '../placeholder/face-realistic';
import type { Region } from './regions';

export { mix, withAlpha };
type Point = readonly [number, number];

/** Shadows lean to cool violet and lights to warm cream, like the painted textures of the time. */
export const dark = (color: string, k: number) => mix(color, '#170f1e', k);
export const light = (color: string, k: number) => mix(color, '#fff0d2', k);

function random(seed: number): () => number {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Brush {
  readonly w: number;
  readonly h: number;
  readonly random: () => number;
  /** What shadows and lights mix toward; skin and hair have warmer ones. */
  darkTone = '#170f1e';
  lightTone = '#fff0d2';

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    region: Region,
    seed = 1,
    /** Rows of the region it may paint, for one garment of several on a strip. */
    [from, to]: readonly [number, number] = [0, region[3]],
  ) {
    this.random = random(seed);
    [, , this.w, this.h] = region;
    ctx.save();
    ctx.beginPath();
    ctx.rect(region[0], region[1] + from, region[2], Math.max(0, to - from));
    ctx.clip();
    ctx.translate(region[0], region[1]);
    ctx.lineCap = ctx.lineJoin = 'round';
  }

  done(): void {
    this.ctx.restore();
  }

  shape(points: readonly Point[], color: string | CanvasGradient): this {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    return this;
  }

  box(x: number, y: number, w: number, h: number, color: string): this {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
    return this;
  }

  line(points: readonly Point[], width: number, color: string, alpha = 1): this {
    const { ctx } = this;
    ctx.strokeStyle = withAlpha(color, alpha);
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    return this;
  }

  /** Bands of light and shadow down the region: stops of [0..1, amount], positive lighter. */
  shade(stops: readonly (readonly [number, number])[], across = false, [x, y, w, h]: Region = [0, 0, this.w, this.h]): this {
    const g = across ? this.ctx.createLinearGradient(x, 0, x + w, 0) : this.ctx.createLinearGradient(0, y, 0, y + h);
    for (const [at, k] of stops) g.addColorStop(at, withAlpha(k < 0 ? this.darkTone : this.lightTone, Math.abs(k)));
    this.ctx.fillStyle = g;
    this.ctx.fillRect(x, y, w, h);
    return this;
  }

  /** Loose strokes that break up a flat color. */
  strokes(color: string, count: number, length: number, angle: number, [x, y, w, h]: Region = [0, 0, this.w, this.h], strength = 0.16): this {
    const { ctx, random } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (let i = 0; i < count; i++) {
      const [px, py] = [x - length / 2 + random() * (w + length), y + random() * h];
      const a = angle + (random() - 0.5) * 0.5;
      const l = length * (0.5 + random());
      const tone = random() < 0.55 ? mix(color, this.darkTone, 0.55) : mix(color, this.lightTone, 0.45);
      this.line([[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l]], 1 + random() * 3, tone, strength * random());
    }
    ctx.restore();
    return this;
  }

  /** A fold in cloth: a soft valley with a lit ridge beside it. */
  fold(from: Point, bend: Point, to: Point, width: number, strength = 0.5): this {
    const { ctx } = this;
    const side = (offset: number, w: number, color: string, alpha: number) => {
      for (const k of [1, 0.6, 0.3]) {
        ctx.strokeStyle = withAlpha(color, alpha * 0.45);
        ctx.lineWidth = w * k;
        ctx.beginPath();
        ctx.moveTo(from[0] + offset, from[1]);
        ctx.quadraticCurveTo(bend[0] + offset, bend[1], to[0] + offset * 0.4, to[1]);
        ctx.stroke();
      }
    };
    side(0, width, this.darkTone, strength);
    side(width * 0.75, width * 0.6, this.lightTone, strength * 0.55);
    return this;
  }

  /** A soft round spot. */
  spot(x: number, y: number, rx: number, ry: number, color: string, alpha: number): this {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, withAlpha(color, alpha));
    g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    return this;
  }

  /** A sewn-on band along a line: dark edge, body, lit edge and a pattern of small leaves. */
  trim(points: readonly Point[], width: number, color: string, leaves = 0): this {
    this.line(points, width + 2.5, dark(color, 0.75)).line(points, width, dark(color, 0.12)).line(points.map(([x, y]) => [x, y - width * 0.25] as const), width * 0.3, light(color, 0.5), 0.7);
    if (!leaves) return this;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      for (let d = leaves / 2; d < long; d += leaves) {
        const [x, y] = [a[0] + dx * d, a[1] + dy * d];
        const r = width * 0.32;
        this.shape([[x - dx * r * 1.6, y - dy * r * 1.6], [x + dy * r, y - dx * r], [x + dx * r * 1.6, y + dy * r * 1.6], [x - dy * r, y + dx * r]], dark(color, 0.62));
      }
    }
    return this;
  }

  /** Crossed cords between two edges, `x0` and `x1`. */
  lacing(x0: number, x1: number, y0: number, y1: number, rungs: number, color: string, width = 2.2): this {
    const step = (y1 - y0) / rungs;
    for (const [shift, tone, w] of [[1.3, dark(color, 0.8), width + 1], [0, color, width]] as const) {
      for (let i = 0; i < rungs; i++) {
        const y = y0 + i * step + shift;
        this.line([[x0, y], [x1, y + step]], w, tone).line([[x1, y], [x0, y + step]], w, tone);
      }
    }
    for (let i = 0; i <= rungs; i++) for (const x of [x0, x1]) this.spot(x, y0 + i * step, 2.4, 2.4, '#fff0d2', 0.8);
    return this;
  }
}
