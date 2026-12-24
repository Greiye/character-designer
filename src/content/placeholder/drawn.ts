/**
 * Drawings for the flat hair ribbons and accessory cards of the 3D pack.
 *
 * Each drawing is a function from a point on the card to a color, computed
 * per pixel, so it needs no canvas and no image files. Tinted drawings are
 * grayscale (white is exactly the picked color, the same rule as the 2D
 * art); alpha is cut out, never blended, so cards need no sorting.
 */
import * as THREE from 'three';

/** Gray level (or r, g, b), 0..1. `null` is cut out. */
type Ink = number | readonly [number, number, number] | null;
/** `u` left to right, `v` bottom (0) to top (1); ribbons run root (0) to tip (1). */
export type Drawing = (u: number, v: number) => Ink;

const INK = 0.2;
const LIGHT = 0.95;
const SHADE = 0.68;

const cache = new Map<string, THREE.DataTexture>();

function texture(name: string, width: number, height: number, draw: Drawing): THREE.DataTexture {
  const cached = cache.get(name);
  if (cached) return cached;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ink = draw((x + 0.5) / width, (y + 0.5) / height);
      // Cut-out pixels keep the ink color, so filtered edges stay dark instead of glowing.
      const [r, g, b] = ink === null ? [INK, INK, INK] : typeof ink === 'number' ? [ink, ink, ink] : ink;
      data.set([r * 255, g * 255, b * 255, ink === null ? 0 : 255], (y * width + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  cache.set(name, map);
  return map;
}

// ---------------------------------------------------------------- hair

/** Strand lines: where they start across the ribbon, how they drift, and the part of the length they cover. */
const STRANDS = [
  { u: 0.33, drift: -0.09, from: 0.1, to: 0.85, width: 0.014 },
  { u: 0.68, drift: 0.07, from: 0.35, to: 1, width: 0.014 },
];
/** Points the tip is cut into: center, half-width, and how far down each one reaches. */
const TIPS = [
  { u: 0.24, half: 0.26, end: 0.88 },
  { u: 0.62, half: 0.36, end: 1 },
];
const TIP_FROM = 0.6;

/** Distance inside the outline at the tip, in ribbon widths (negative outside). */
function insideTip(u: number, v: number): number {
  let best = -1;
  for (const t of TIPS) {
    const left = 1 - (v - TIP_FROM) / (t.end - TIP_FROM);
    if (left > 0) best = Math.max(best, t.half * Math.sqrt(Math.min(1, left)) - Math.abs(u - t.u));
  }
  return best;
}

export type Strands = 'crown' | 'lock';

/** A hair ribbon: ink edges, two strand lines, two flat tones; locks also get a highlight and a pointed tip. */
export function strandInk(kind: Strands): Drawing {
  return (u, v) => {
    const side = Math.min(u, 1 - u);
    const inside = kind === 'lock' && v > TIP_FROM ? Math.min(side + 0.01, insideTip(u, v)) : side;
    if (inside < 0) return null;
    if (inside < 0.028) return INK;
    for (const s of STRANDS) {
      if (v < s.from || v > s.to) continue;
      const k = (v - s.from) / (s.to - s.from);
      // Brush-like: thick in the middle, thin at both ends.
      if (Math.abs(u - (s.u + s.drift * Math.sin(k * 2.4))) < s.width * Math.sin(Math.PI * k) + 0.002) return INK + 0.12;
    }
    if (kind === 'lock' && u > 0.1 && u < 0.74 && Math.abs(v - 0.27 - 0.05 * Math.abs(((u * 3) % 1) - 0.5)) < 0.022) return 1;
    return u > 0.8 - 0.08 * Math.sin(v * 5) ? SHADE - 0.06 : 0.84;
  };
}

export const strandTexture = (kind: Strands) => texture(`hair.${kind}`, 128, 256, strandInk(kind));

// ---------------------------------------------------------------- accessories

const ring = (x: number, y: number, r: number, half: number) => Math.abs(Math.hypot(x, y) - r) < half;

/** Glasses unrolled into one strip: arm, two lenses, arm. */
const glasses = (dark: boolean): Drawing => (u, v) => {
  const frame = [0.1, 0.1, 0.12] as const;
  // The lenses take the middle 60%; the strip is about 7.5 times as wide as it is high.
  const x = (Math.abs(u - 0.5) / 0.3) * 1.12;
  const y = (v - 0.5) * 2;
  if (x > 1.12) return Math.abs(y - 0.25) < 0.13 ? frame : null;
  const dx = (x - 0.6) * 2.05;
  const d = Math.hypot(dx, y);
  if (d < 0.92 && d > 0.74) return frame;
  if (d <= 0.74) return dark ? (Math.abs(dx - y * 0.6 + 0.25) < 0.09 ? [0.55, 0.6, 0.7] : [0.13, 0.13, 0.17]) : null;
  return (x < 0.2 || x > 1) && Math.abs(y - 0.25) < 0.13 ? frame : null;
};

const DRAWINGS = {
  'glasses.clear': [256, 40, glasses(false)],
  'glasses.dark': [256, 40, glasses(true)],
  // Cloth band (headband, beanie cuff, choker, scarf wrap): hems and a shadow along the bottom.
  band: [64, 32, (u, v) => (v < 0.09 || v > 0.91 ? INK : v < 0.36 + 0.06 * Math.sin(u * 12.57) ? SHADE : LIGHT)],
  ribbed: [128, 32, (u, v) => (v < 0.08 || v > 0.92 || (u * 20) % 1 < 0.16 ? INK + 0.1 : v < 0.35 ? SHADE : 0.88)],
  // Hat crown seen as panels: a seam per panel, darker toward the hem.
  panels: [128, 64, (u, v) => (v < 0.05 || (u * 6) % 1 < 0.05 ? INK : v < 0.3 || (u * 6) % 1 > 0.78 ? SHADE : LIGHT)],
  knit: [128, 64, (u, v) => (Math.abs(((u * 14) % 1) - 0.5) < 0.06 + 0.05 * Math.sin(v * 40) ? SHADE - 0.15 : v < 0.25 ? SHADE : 0.9)],
  // Cone: a dark band above the brim, and two drawn creases.
  cone: [128, 128, (u, v) => {
    if (v < 0.13) return INK;
    if (Math.abs(v - 0.42 - 0.03 * Math.sin(u * 12.57)) < 0.009 || Math.abs(v - 0.66 - 0.04 * Math.sin(u * 12.57 + 2)) < 0.009) return INK;
    return (u * 2) % 1 > 0.6 ? SHADE : LIGHT;
  }],
  brim: [128, 128, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    return d > 1 ? null : d > 0.94 ? INK : d < 0.7 ? SHADE : 0.86;
  }],
  // Half disc: the straight side (v = 1) sits on the cap.
  visor: [128, 64, (u, v) => {
    const d = Math.hypot((u - 0.5) * 2, 1 - v);
    return d > 1 ? null : d > 0.93 ? INK : d > 0.8 && d < 0.83 ? SHADE - 0.2 : v > 0.72 ? SHADE : 0.86;
  }],
  pompom: [64, 64, (u, v) => {
    const [x, y] = [u - 0.5, v - 0.5];
    const edge = 0.42 + 0.05 * Math.sin(Math.atan2(y, x) * 9);
    const d = Math.hypot(x, y);
    return d > edge ? null : d > edge - 0.06 ? INK : y < -0.08 ? SHADE : LIGHT;
  }],
  stud: [32, 32, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5);
    return d > 0.48 ? null : d > 0.36 ? INK : Math.hypot(u - 0.4, v - 0.62) < 0.12 ? 1 : 0.8;
  }],
  hoop: [64, 64, (u, v) => (ring(u - 0.5, v - 0.5, 0.38, 0.055) ? (v > 0.5 && u < 0.5 ? 1 : 0.82) : ring(u - 0.5, v - 0.5, 0.38, 0.11) ? INK : null)],
  gem: [64, 96, (u, v) => {
    const d = Math.abs(u - 0.5) * 2 + Math.abs(v - 0.5) * 2;
    if (d > 0.98) return null;
    if (d > 0.8 || Math.abs(v - 0.62) < 0.02) return INK;
    return v > 0.62 ? 1 : u < 0.5 ? 0.86 : SHADE;
  }],
  // Necklace: a hanging curve of links.
  chain: [128, 96, (u, v) => {
    const x = (u - 0.5) * 2;
    const d = Math.abs(v - (0.07 + 0.88 * x * x));
    const slope = Math.hypot(1, 2.4 * x);
    if (d > 0.05 * slope) return null;
    return d < 0.024 * slope && (v * 9 + 9 * Math.abs(x)) % 1 > 0.25 ? [0.85, 0.8, 0.66] : [0.3, 0.27, 0.22];
  }],
  // Scarf tail, root (0) to fringe (1).
  tail: [64, 128, (u, v) => {
    const side = Math.min(u, 1 - u);
    if (v > 0.88) return (u * 6) % 1 < 0.22 ? null : INK + 0.25;
    if (side < 0.06 || Math.abs(v - 0.87) < 0.015) return INK;
    if (Math.abs(v - 0.74) < 0.035) return 1;
    return u > 0.68 + 0.08 * Math.sin(v * 7) ? SHADE : 0.88;
  }],
} satisfies Record<string, readonly [number, number, Drawing]>;

export type DrawingName = keyof typeof DRAWINGS;
export const DRAWING_NAMES = Object.keys(DRAWINGS) as DrawingName[];

export function drawnTexture(name: DrawingName): THREE.DataTexture {
  const [width, height, draw] = DRAWINGS[name];
  return texture(name, width, height, draw);
}
