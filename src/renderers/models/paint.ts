/** Painting on a model's textures, one whole pixel at a time. Nothing is blended or smoothed. */

/** One stroke, to take back or repeat. */
export interface Stroke {
  paper: Paper;
  at: Uint32Array;
  before: Uint32Array;
  after: Uint32Array;
}
/** Only what was painted, to keep. */
export interface PaintedPixels {
  at: Uint32Array;
  colors: Uint32Array;
}
/** Which pixels a stroke may touch. */
export type Within = ((index: number) => boolean) | null;

/** A color as `#rrggbb`, in the byte order of picture data. */
export const colorOf = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
};
export const hexOf = (color: number): string => `#${[color & 255, (color >> 8) & 255, (color >> 16) & 255].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

export class Paper {
  readonly pixels: Uint32Array;
  readonly original: Uint32Array;
  /** Paints everything twice: 'x' left and right of an upright axis, 'y' above and below a level one. */
  mirror: 'x' | 'y' | null = null;
  /** Where the axes lie, in pixels from the left and the top. Halves go through the middle of a pixel. */
  readonly axis: { x: number; y: number };
  private stroke: Map<number, number> | null = null;

  constructor(
    /** Its place in the file's list of images. */
    readonly image: number,
    readonly name: string,
    readonly width: number,
    readonly height: number,
    /** RGBA; painted in place. */
    readonly data: Uint8Array,
  ) {
    this.pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
    this.original = this.pixels.slice();
    this.axis = { x: width / 2, y: height / 2 };
  }

  get painted(): boolean {
    return this.pixels.some((c, i) => c !== this.original[i]);
  }
  color(x: number, y: number): number {
    return this.pixels[y * this.width + x]!;
  }

  begin(): void {
    this.stroke = new Map();
  }
  end(): Stroke | null {
    const changed = [...(this.stroke ?? [])].filter(([i, before]) => this.pixels[i] !== before);
    this.stroke = null;
    if (!changed.length) return null;
    const at = Uint32Array.from(changed, ([i]) => i);
    return { paper: this, at, before: Uint32Array.from(changed, ([, c]) => c), after: at.map((i) => this.pixels[i]!) };
  }

  /** Takes the stroke so far back and goes on with it, to draw a shape anew while it is dragged. */
  rewind(): void {
    this.stroke?.forEach((before, i) => (this.pixels[i] = before));
    this.stroke?.clear();
  }

  /** A square of `size` pixels. Without a color it brings the original pixels back. */
  stamp(x: number, y: number, size: number, color: number | null, within: Within = null): void {
    const [left, top] = [x - ((size - 1) >> 1), y - ((size - 1) >> 1)];
    this.box(left, top, size, size, color, within);
  }

  /** Stamps every pixel on the way, so fast strokes have no gaps. */
  line(x0: number, y0: number, x1: number, y1: number, size: number, color: number | null, within: Within = null): void {
    const [dx, dy] = [Math.abs(x1 - x0), -Math.abs(y1 - y0)];
    const [sx, sy] = [Math.sign(x1 - x0), Math.sign(y1 - y0)];
    const back = (size - 1) >> 1;
    let error = dx + dy;
    this.stamp(x0, y0, size, color, within);
    for (;;) {
      if (x0 === x1 && y0 === y1) return;
      const twice = 2 * error;
      const [across, down] = [twice >= dy, twice <= dx];
      if (across) {
        error += dy;
        x0 += sx;
      }
      if (down) {
        error += dx;
        y0 += sy;
      }
      // Only the brush's front edges are new.
      if (across) this.box(x0 - back + (sx > 0 ? size - 1 : 0), y0 - back, 1, size, color, within);
      if (down) this.box(x0 - back, y0 - back + (sy > 0 ? size - 1 : 0), size, 1, color, within);
    }
  }

  /** From corner to corner: an outline as thick as the brush, or filled. */
  rect(x0: number, y0: number, x1: number, y1: number, size: number, color: number | null, filled = false, within: Within = null): void {
    if (filled) return this.box(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) + 1, Math.abs(y1 - y0) + 1, color, within);
    this.line(x0, y0, x1, y0, size, color, within);
    this.line(x1, y0, x1, y1, size, color, within);
    this.line(x1, y1, x0, y1, size, color, within);
    this.line(x0, y1, x0, y0, size, color, within);
  }

  /** Fills the pixels of one color that touch each other. With a mirror, also the ones around the pixel on the other side. */
  fill(x: number, y: number, color: number, within: Within = null): void {
    const start = y * this.width + x;
    const twin = this.twin(start);
    this.flood(start, color, within);
    if (twin >= 0) this.flood(twin, color, within && ((i) => this.twin(i) >= 0 && within(this.twin(i))));
  }

  private flood(start: number, color: number, within: Within): void {
    const from = this.pixels[start]!;
    if (from === color) return;
    const next = [start];
    while (next.length) {
      const i = next.pop()!;
      if (this.pixels[i] !== from || (within && !within(i))) continue;
      this.put(i, color);
      const u = i % this.width;
      if (u > 0) next.push(i - 1);
      if (u < this.width - 1) next.push(i + 1);
      if (i >= this.width) next.push(i - this.width);
      if (i < this.pixels.length - this.width) next.push(i + this.width);
    }
  }

  /** The pixel on the other side of the mirror; -1 without one. */
  private twin(i: number): number {
    if (!this.mirror) return -1;
    let [u, v] = [i % this.width, Math.floor(i / this.width)];
    if (this.mirror === 'x') u = 2 * this.axis.x - 1 - u;
    else v = 2 * this.axis.y - 1 - v;
    return u >= 0 && v >= 0 && u < this.width && v < this.height ? v * this.width + u : -1;
  }

  private box(left: number, top: number, width: number, height: number, color: number | null, within: Within): void {
    for (let v = Math.max(0, top); v < Math.min(this.height, top + height); v++) {
      for (let u = Math.max(0, left); u < Math.min(this.width, left + width); u++) {
        const i = v * this.width + u;
        if (within && !within(i)) continue;
        this.put(i, color);
        const twin = this.twin(i);
        if (twin >= 0) this.put(twin, color);
      }
    }
  }

  private put(i: number, color: number | null): void {
    if (this.stroke && !this.stroke.has(i)) this.stroke.set(i, this.pixels[i]!);
    this.pixels[i] = color ?? this.original[i]!;
  }

  /** What differs from the file. */
  changes(): PaintedPixels {
    const at: number[] = [];
    this.pixels.forEach((c, i) => c !== this.original[i] && at.push(i));
    return { at: Uint32Array.from(at), colors: Uint32Array.from(at, (i) => this.pixels[i]!) };
  }
  restore({ at, colors }: PaintedPixels): void {
    at.forEach((i, n) => i < this.pixels.length && (this.pixels[i] = colors[n]!));
  }
}

export function repeat({ paper, at, before, after }: Stroke, back: boolean): void {
  paper.restore({ at, colors: back ? before : after });
}

/** The patches a texture is cut into, so a brush on the model doesn't spill onto a part that only lies next to it in the texture. */
export class Patches {
  private readonly owners: Int32Array;
  private readonly links: number[] = [];

  constructor(private readonly width: number, private readonly height: number) {
    this.owners = new Int32Array(width * height).fill(-1);
  }

  /** `uv` holds three corners per triangle, in pixels. Gives the patch of every triangle. */
  add(uv: ArrayLike<number>): number[] {
    const corners = new Map<string, number>();
    const own: number[] = [];
    for (let t = 0; t < uv.length / 6; t++) {
      const patch = this.links.push(this.links.length) - 1;
      own.push(patch);
      for (let k = 0; k < 3; k++) {
        const key = `${Math.round(uv[t * 6 + k * 2]! * 64)},${Math.round(uv[t * 6 + k * 2 + 1]! * 64)}`;
        const other = corners.get(key);
        if (other === undefined) corners.set(key, patch);
        else this.join(other, patch);
      }
    }
    own.forEach((patch, t) => this.draw(uv, t * 6, patch));
    return own;
  }

  /** The pixels of a patch, with the ones at its rim that no other patch has. */
  within(patch: number): Within {
    const root = this.root(patch);
    const { width, height, owners } = this;
    const is = (i: number) => owners[i]! >= 0 && this.root(owners[i]!) === root;
    return (i) => {
      if (owners[i]! >= 0) return is(i);
      const [u, v] = [i % width, Math.floor(i / width)];
      for (let y = Math.max(0, v - 1); y <= Math.min(height - 1, v + 1); y++) for (let x = Math.max(0, u - 1); x <= Math.min(width - 1, u + 1); x++) if (is(y * width + x)) return true;
      return false;
    };
  }

  private root(patch: number): number {
    while (this.links[patch] !== patch) patch = this.links[patch] = this.links[this.links[patch]!]!;
    return patch;
  }
  private join(a: number, b: number): void {
    this.links[this.root(b)] = this.root(a);
  }

  private draw(uv: ArrayLike<number>, o: number, patch: number): void {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2, 3, 4, 5].map((i) => uv[o + i]!) as [number, number, number, number, number, number];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const range = (a: number, b: number, c: number, size: number) => {
      const from = Math.floor(Math.min(a, b, c));
      return [from, Math.min(from + size, Math.ceil(Math.max(a, b, c)))] as const;
    };
    const [left, right] = range(ax, bx, cx, this.width);
    const [top, bottom] = range(ay, by, cy, this.height);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const s = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
        const t = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const wrap = (n: number, size: number) => ((n % size) + size) % size;
        const i = wrap(y, this.height) * this.width + wrap(x, this.width);
        const inside = s > 1e-4 && t > 1e-4 && s + t < 1 - 1e-4;
        // Mirrored halves share their pixels: painting one paints both.
        if (this.owners[i]! < 0) this.owners[i] = patch;
        else if (inside) this.join(this.owners[i]!, patch);
      }
    }
  }
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** Writes a PNG with exactly these pixels. A canvas would change the see-through ones. */
export async function encodePng(width: number, height: number, rgba: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const rows = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const zip = new CompressionStream('deflate');
  const writer = zip.writable.getWriter();
  void writer.write(rows);
  void writer.close();
  const body = new Uint8Array(await new Response(zip.readable).arrayBuffer());
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 6], 8); // eight bits, RGBA
  const chunks = ([['IHDR', head], ['IDAT', body], ['IEND', new Uint8Array(0)]] as const).map(([type, data]) => {
    const chunk = new Uint8Array(data.length + 12);
    const at = new DataView(chunk.buffer);
    at.setUint32(0, data.length);
    chunk.set(new TextEncoder().encode(type), 4);
    chunk.set(data, 8);
    let crc = 0xffffffff;
    for (const b of chunk.subarray(4, data.length + 8)) crc = CRC[(crc ^ b) & 255]! ^ (crc >>> 8);
    at.setUint32(data.length + 8, ~crc >>> 0);
    return chunk;
  });
  const out = new Uint8Array(8 + chunks.reduce((n, c) => n + c.length, 0));
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** The exact pixels of loaded pictures, see-through ones included. */
export function readPixels(images: readonly TexImageSource[]): Uint8Array[] {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('this browser has no WebGL 2');
  const texture = gl.createTexture();
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const all = images.map((image) => {
    const { width, height } = image as ImageBitmap;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  });
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return all;
}
