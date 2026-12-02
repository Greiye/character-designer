import type { HexColor } from './types';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const HEX6 = /^#[0-9a-f]{6}$/;
const HEX3 = /^#[0-9a-f]{3}$/;

/** Returns `#rrggbb` in lower case, or `null` when the input isn't a hex color. */
export function normalizeHex(input: string): HexColor | null {
  const value = input.trim().toLowerCase();
  if (HEX6.test(value)) return value;
  if (HEX3.test(value)) {
    const [, r, g, b] = value;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function isHexColor(input: unknown): input is HexColor {
  return typeof input === 'string' && normalizeHex(input) !== null;
}

export function hexToRgb(hex: HexColor): Rgb {
  const value = normalizeHex(hex);
  if (!value) throw new Error(`Not a hex color: ${hex}`);
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): HexColor {
  const channel = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** h in degrees, s and l in 0..1. */
export function hslToHex(h: number, s: number, l: number): HexColor {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgbToHex({ r: (rgb[0] + m) * 255, g: (rgb[1] + m) * 255, b: (rgb[2] + m) * 255 });
}

/** Multiply blend, the same math the 2D renderer applies to grayscale art. */
export function multiply(base: HexColor, tint: HexColor): HexColor {
  const a = hexToRgb(base);
  const b = hexToRgb(tint);
  return rgbToHex({ r: (a.r * b.r) / 255, g: (a.g * b.g) / 255, b: (a.b * b.b) / 255 });
}
