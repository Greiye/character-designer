/** Paints the character's skin texture: tint, scalp and stubble over Quaternius' hand-painted one. */

export interface SkinPaint {
  skin: string;
  hair: string;
  beard: string | null;
  /** Darken the scalp under hair. */
  scalp: boolean;
  /** Swimwear is on: the underwear painted into the skin image goes, since it is cut differently. */
  swim?: boolean;
  /** Average color of the skin image (sRGB, 0 to 1). */
  mean: [number, number, number];
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mask channel -> canvas that is opaque where the channel is bright, once per image and channel. */
const masks = new WeakMap<HTMLImageElement, (HTMLCanvasElement | null)[]>();
function maskOf(image: HTMLImageElement, channel: 0 | 1): HTMLCanvasElement {
  let set = masks.get(image);
  if (!set) masks.set(image, (set = [null, null]));
  let c = set[channel];
  if (c) return c;
  c = document.createElement('canvas');
  c.width = image.naturalWidth;
  c.height = image.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i + channel]!;
    d[i] = d[i + 1] = d[i + 2] = 255;
  }
  g.putImageData(data, 0, 0);
  set[channel] = c;
  return c;
}

/** Where a skin image shows skin and not the painted underwear, which is blue: a small map, white on skin. Once per image. */
const bare = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function bareSkin(image: HTMLImageElement): HTMLCanvasElement {
  let c = bare.get(image);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0, 512, 512);
  const data = g.getImageData(0, 0, 512, 512);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) d.set([0, 0, 0].fill(d[i]! > d[i + 2]! ? 255 : 0), i);
  g.putImageData(data, 0, 0);
  bare.set(image, c);
  return c;
}

let scratch: HTMLCanvasElement | null = null;
/** Draws a mask in one color. */
function stamp(g: CanvasRenderingContext2D, mask: HTMLCanvasElement, color: string, alpha: number): void {
  scratch ??= document.createElement('canvas');
  scratch.width = mask.width;
  scratch.height = mask.height;
  const s = scratch.getContext('2d')!;
  s.drawImage(mask, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = color;
  s.fillRect(0, 0, mask.width, mask.height);
  s.globalCompositeOperation = 'source-over';
  g.globalAlpha = alpha;
  g.drawImage(scratch, 0, 0, g.canvas.width, g.canvas.height);
  g.globalAlpha = 1;
}

const swimSkins = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
/** The skin image with its dark gray underwear painted over, from the skin above and below it. */
function withoutUnderwear(skin: HTMLImageElement): HTMLCanvasElement {
  let c = swimSkins.get(skin);
  if (c) return c;
  c = document.createElement('canvas');
  const [w, h] = [(c.width = skin.naturalWidth), (c.height = skin.naturalHeight)];
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(skin, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  paintOver(data.data, w, h);
  g.putImageData(data, 0, 0);
  swimSkins.set(skin, c);
  return c;
}

/** Fills dark gray runs of every column with a blend of the colors around them. */
export function paintOver(d: Uint8ClampedArray, w: number, h: number): void {
  const gray = (i: number) => {
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    return Math.max(r, g, b) < 125 && Math.max(r, g, b) - Math.min(r, g, b) < 34;
  };
  const margin = Math.max(1, Math.round(h / 200));
  for (let x = 0; x < w; x++) {
    // The face is at the top left, and has dark places of its own.
    for (let y = x < w * 0.37 ? Math.ceil(h * 0.33) : 0; y < h; y++) {
      if (!gray((y * w + x) * 4)) continue;
      let end = y;
      while (end < h && gray((end * w + x) * 4)) end++;
      const [above, below] = [y - margin, end - 1 + margin];
      const from = above >= 0 ? above : below;
      const to = below < h ? below : above;
      if (from < h && to >= 0) {
        for (let row = Math.max(0, above + 1); row < Math.min(h, below); row++) {
          const t = (row - above) / (below - above);
          for (let k = 0; k < 3; k++) d[(row * w + x) * 4 + k] = d[(from * w + x) * 4 + k]! * (1 - t) + d[(to * w + x) * 4 + k]! * t;
        }
      }
      y = Math.max(y, below);
    }
  }
}

const darker = (hex: string, k: number) => `rgb(${rgb(hex).map((c) => Math.round(c * k)).join(',')})`;

/** `mask`: scalp in red, beard shadow in green. */
export function paintSkin(canvas: HTMLCanvasElement, skin: HTMLImageElement, mask: HTMLImageElement, o: SkinPaint): void {
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: h } = canvas;
  g.globalCompositeOperation = 'source-over';
  g.drawImage(o.swim ? withoutUnderwear(skin) : skin, 0, 0, w, h);
  // Shift the texture's average onto the picked color, keeping its detail.
  const k = rgb(o.skin).map((c, i) => c / 255 / o.mean[i]!) as [number, number, number];
  if (k.some((x) => Math.abs(x - 1) > 0.004)) {
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    const lut = k.map((x) => Uint8ClampedArray.from({ length: 256 }, (_, i) => i * x));
    for (let i = 0; i < d.length; i += 4) {
      d[i] = lut[0]![d[i]!]!;
      d[i + 1] = lut[1]![d[i + 1]!]!;
      d[i + 2] = lut[2]![d[i + 2]!]!;
    }
    g.putImageData(data, 0, 0);
  }
  if (o.scalp) stamp(g, maskOf(mask, 0), darker(o.hair, 0.55), 0.85);
  if (o.beard) stamp(g, maskOf(mask, 1), darker(o.hair, 0.7), o.beard === 'beard.stubble' ? 0.4 : 0.5);
}
