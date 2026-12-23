/** Paints the realistic skin texture: tint, brows, scalp and stubble, or a face scan. */

export interface SkinImages {
  /** Skin detail around its average color. */
  skin: HTMLImageElement;
  /** Red: scalp. Green: beard shadow. Blue: lips. */
  mask: HTMLImageElement;
  /** Red: soft, green: straight, blue: stern brows. */
  brow: HTMLImageElement;
  /** Red: worried brows. */
  brow4: HTMLImageElement;
}

export interface SkinPaint {
  skin: string;
  hair: string;
  brows: string | null;
  beard: string | null;
  /** Darken the scalp under hair. */
  scalp: boolean;
  /** Average color of the skin image (sRGB, 0 to 1). */
  mean: [number, number, number];
  scan: { image: HTMLImageElement; mean: [number, number, number] } | null;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mask channel -> canvas that is opaque where the channel is bright, once per image and channel. */
const masks = new WeakMap<HTMLImageElement, (HTMLCanvasElement | null)[]>();
function maskOf(image: HTMLImageElement, channel: 0 | 1 | 2): HTMLCanvasElement {
  let set = masks.get(image);
  if (!set) masks.set(image, (set = [null, null, null]));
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

const darker = (hex: string, k: number) => `rgb(${rgb(hex).map((c) => Math.round(c * k)).join(',')})`;

const BROWS: Record<string, ['brow' | 'brow4', 0 | 1 | 2]> = {
  'brows.soft': ['brow', 0],
  'brows.straight': ['brow', 1],
  'brows.stern': ['brow', 2],
  'brows.worried': ['brow4', 0],
};

export function paintSkin(canvas: HTMLCanvasElement, images: SkinImages, o: SkinPaint): void {
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: h } = canvas;
  const image = o.scan?.image ?? images.skin;
  const mean = o.scan?.mean ?? o.mean;
  g.globalCompositeOperation = 'source-over';
  g.drawImage(image, 0, 0, w, h);
  // Shift the texture's average onto the picked color, keeping its detail.
  const k = rgb(o.skin).map((c, i) => c / 255 / mean[i]!) as [number, number, number];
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
  // A scan has its own brows in the texture.
  const brow = o.scan ? undefined : BROWS[o.brows ?? ''];
  if (brow) stamp(g, maskOf(images[brow[0]], brow[1]), darker(o.hair, 0.5), 1);
  if (o.scalp) stamp(g, maskOf(images.mask, 0), darker(o.hair, 0.55), 0.9);
  if (o.beard) stamp(g, maskOf(images.mask, 1), darker(o.hair, 0.7), o.beard === 'beard.stubble' ? 0.62 : 0.75);
}
