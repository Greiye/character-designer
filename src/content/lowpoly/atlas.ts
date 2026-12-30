/**
 * The two atlases every low-poly character shares, and the one material that
 * reads them.
 *
 * - **Color atlas** (`uv`): a grid of swatches, each a ramp from its cool,
 *   dark end to its warm, light end. A vertex points at a swatch, so changing
 *   a color only moves UVs: no new texture, no new material.
 * - **Trim atlas** (`uv1`): gray tiles that multiply the color (denim, camo,
 *   plaid, stitching, leather...). Red holds the clean version, green the
 *   hand-painted one with brush strokes.
 *
 * Both are computed per pixel, so there are no image files and no canvas.
 */
import * as THREE from 'three';
import { TEXTURE_STYLES, type TextureStyle } from '../../core/options';

// ---------------------------------------------------------------- color atlas

const GRID = 16;
const CELL = 32;
const SIZE = GRID * CELL;
/** Where on the ramp a swatch has exactly the picked color. */
export const FULL_TONE = 0.75;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** A swatch's color at `tone` (0 dark, `FULL_TONE` as picked, 1 light), sRGB 0..1. */
export function rampColor(hex: string, tone: number): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const k = clamp(tone) / FULL_TONE;
  const dark = clamp(1 - k);
  const light = clamp((k - 1) / (1 / FULL_TONE - 1));
  // Shadows lean blue, lights lean warm, like painted ones.
  const lean = [1 - 0.22 * dark, 1 - 0.1 * dark, 1 + 0.18 * dark];
  const warm = [0.16, 0.13, 0.07];
  return [16, 8, 0].map((shift, i) => {
    const base = toLinear(((n >> shift) & 255) / 255);
    const shaded = base * Math.min(1, k) ** 1.6 * lean[i]!;
    // Dark colors only glow a little, or black hair would turn olive.
    return clamp(toSrgb(clamp(shaded * (1 + 0.35 * light) + (1 - shaded) * warm[i]! * light * Math.min(1, 0.06 + base * 2))));
  }) as [number, number, number];
}

/** Hands out swatches. Characters that use the same color share one; a swatch nobody uses is painted over when needed. */
export class ColorAtlas {
  private readonly data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  readonly texture = new THREE.DataTexture(this.data, SIZE, SIZE, THREE.RGBAFormat);
  private readonly cells = new Map<string, { cell: number; users: number }>();
  /** Colors that share another one's swatch, because the grid was full when they came. */
  private readonly stand = new Map<string, string>();
  private next = 0;

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** The swatch for a color, painted if it is new. Give it back with `release`. */
  acquire(hex: string): number {
    const key = this.stand.get(hex.toLowerCase()) ?? hex.toLowerCase();
    const known = this.cells.get(key);
    if (known) {
      known.users++;
      return known.cell;
    }
    let cell = this.next;
    if (cell < GRID * GRID) this.next++;
    else {
      const free = [...this.cells].find(([, c]) => !c.users);
      if (!free) {
        const near = this.nearest(key);
        this.stand.set(key, near);
        return this.acquire(near);
      }
      this.cells.delete(free[0]);
      cell = free[1].cell;
    }
    this.cells.set(key, { cell, users: 1 });
    this.paint(cell, key);
    return cell;
  }

  release(hex: string): void {
    const key = this.stand.get(hex.toLowerCase()) ?? hex.toLowerCase();
    const entry = this.cells.get(key);
    if (!entry?.users || --entry.users) return;
    for (const [color, other] of this.stand) if (other === key) this.stand.delete(color);
  }

  private nearest(hex: string): string {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const to = rgb(hex);
    const far = (h: string) => rgb(h).reduce((sum, v, i) => sum + (v - to[i]!) ** 2, 0);
    return [...this.cells.keys()].reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  private paint(cell: number, hex: string): void {
    const [x0, y0] = [(cell % GRID) * CELL, Math.floor(cell / GRID) * CELL];
    for (let y = 0; y < CELL; y++) {
      const color = rampColor(hex, (y + 0.5) / CELL).map((v) => Math.round(v * 255));
      for (let x = 0; x < CELL; x++) this.data.set(color, ((y0 + y) * SIZE + x0 + x) * 4);
    }
    this.texture.needsUpdate = true;
  }

  /** Texture coordinates of a tone in a swatch, clear of its neighbors. */
  static uv(cell: number, tone: number): [number, number] {
    const v = clamp(tone, 1 / CELL, 1 - 1 / CELL);
    return [((cell % GRID) + 0.5) / GRID, (Math.floor(cell / GRID) + v) / GRID];
  }
}

let colors: ColorAtlas | null = null;
export const colorAtlas = (): ColorAtlas => (colors ??= new ColorAtlas());

// ---------------------------------------------------------------- trim atlas

const TILE_GRID = 4;
const TILE = 256;
/** Each tile repeats a little around its edge, so filtering never reaches the next one. */
const GUTTER = 16;

/** Repeating noise, 0..1. `fx` and `fy` are whole numbers of bumps per tile. */
function noise(u: number, v: number, fx: number, fy: number, seed: number): number {
  const at = (i: number, j: number) => {
    const s = Math.sin((((i % fx) + fx) % fx) * 127.1 + (((j % fy) + fy) % fy) * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [x, y] = [u * fx, v * fy];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [a, b] = [ease(x - i), ease(y - j)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}
/** 1 within `half` of a line at `at` (repeating). */
const line = (t: number, at: number, half: number) => (Math.abs(((t - at + 1.5) % 1) - 0.5) < half ? 1 : 0);
const wave = (t: number, n: number) => 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * n);

type TileDef = {
  /** Centimeters one repeat covers. */
  size: number;
  /** Multiplier on the color, 1 is neutral. `u` runs around a limb, `v` along it. */
  draw(u: number, v: number): number;
};

const dashes = (u: number, v: number, at: number, n: number) => line(v, at, 0.02) * (wave(u, n) > 0.35 ? 1 : 0);

const TILES = {
  plain: { size: 40, draw: () => 1 },
  /** Fabric with a double row of stitches, for hems and cuffs. */
  stitch: { size: 7, draw: (u, v) => 0.9 + 0.45 * (dashes(u, v, 0.3, 5) + dashes(u, v, 0.7, 5)) },
  belt: { size: 6, draw: (u, v) => 0.8 - 0.35 * (line(v, 0.06, 0.05) + line(v, 0.94, 0.05)) + 0.5 * dashes(u, v, 0.18, 6) + 0.5 * dashes(u, v, 0.82, 6) },
  camo: {
    size: 42,
    draw: (u, v) => {
      const a = noise(u, v, 5, 4, 1) * 0.7 + noise(u, v, 11, 9, 2) * 0.3;
      const b = noise(u, v, 4, 5, 3) * 0.7 + noise(u, v, 10, 11, 4) * 0.3;
      return a > 0.57 ? 0.5 : b > 0.55 ? 1.35 : a < 0.33 ? 0.72 : 0.95;
    },
  },
  plaid: {
    size: 15,
    draw: (u, v) => {
      const band = (t: number) => (line(t, 0.25, 0.14) ? 0.62 : line(t, 0.7, 0.03) ? 1.6 : line(t, 0.25, 0.17) ? 1.25 : 1);
      return band(u) * band(v);
    },
  },
  denim: {
    size: 13,
    draw: (u, v) => 0.86 + 0.22 * wave(u + v, 24) + 0.16 * (noise(u, v, 24, 5, 5) - 0.5) + 0.12 * noise(u, v, 3, 3, 6),
  },
  /** Ribs, for cuffs and knitted hats. */
  knit: { size: 8, draw: (u, v) => 0.72 + 0.42 * wave(u, 8) ** 0.7 - 0.12 * (wave(v, 12) > 0.8 ? 1 : 0) },
  leather: {
    size: 26,
    draw: (u, v) => 0.86 + 0.3 * noise(u, v, 7, 7, 8) - 0.14 * (Math.abs(noise(u, v, 16, 16, 9) - 0.5) < 0.035 ? 1 : 0) + 0.1 * (noise(u, v, 40, 40, 10) - 0.5),
  },
  hair: { size: 9, draw: (u, v) => 0.8 + 0.4 * noise(u, v, 14, 1, 11) + 0.12 * (noise(u, v, 34, 2, 12) - 0.5) },
  metal: {
    size: 34,
    draw: (u, v) => 0.94 + 0.12 * noise(u, v, 4, 4, 13) + (noise(u + v, v, 60, 5, 14) > 0.93 ? 0.5 : 0) - (noise(u, v, 9, 9, 15) > 0.86 ? 0.22 : 0),
  },
  weave: { size: 5, draw: (u, v) => 0.92 + 0.14 * (wave(u, 10) > 0.5 !== wave(v, 10) > 0.5 ? 1 : -1) * 0.7 },
  stripes: { size: 12, draw: (_u, v) => (line(v, 0.5, 0.13) ? 1.7 : 1) },
  /** Crossed laces over a dark tongue. */
  laces: { size: 6, draw: (u, v) => (Math.abs(((v * 2 + u) % 1) - 0.5) < 0.09 || Math.abs(((v * 2 - u + 1) % 1) - 0.5) < 0.09 ? 1.7 : 0.6) },
  quilt: {
    size: 11,
    draw: (u, v) => {
      const [a, b] = [(u + v) % 1, (u - v + 1) % 1];
      const edge = Math.min(a, 1 - a, b, 1 - b);
      return edge < 0.025 ? 0.55 : 0.92 + 0.35 * edge;
    },
  },
  sole: { size: 5, draw: (u) => (wave(u, 3) > 0.35 ? 1.1 : 0.6) },
  skin: { size: 40, draw: () => 1 },
} satisfies Record<string, TileDef>;

export type TileName = keyof typeof TILES;
export const TILE_NAMES = Object.keys(TILES) as TileName[];
export const tileIndex = (name: TileName): number => TILE_NAMES.indexOf(name);
export const tileSize = (name: TileName): number => TILES[name].size;

/** Loose brush strokes over a tile, softer on skin. */
function brushed(name: TileName, u: number, v: number): number {
  const wobble = 0.03 * (noise(u, v, 5, 5, 20) - 0.5);
  const base = TILES[name].draw((u + wobble + 1) % 1, (v + wobble + 1) % 1);
  const strokes = noise((u + 0.35 * v) % 1, v, 9, 26, 21) - 0.5 + 0.6 * (noise(u, (v + 0.25 * u) % 1, 22, 7, 22) - 0.5);
  const blotch = noise(u, v, 3, 3, 23) - 0.5;
  const amount = name === 'skin' ? 0.45 : 1;
  return base * (1 + amount * (0.42 * strokes + 0.3 * blotch));
}

/** Multiplier of a tile at a point, as the shader reads it. */
export function tileValue(name: TileName, u: number, v: number, painted = false): number {
  return painted ? brushed(name, u, v) : TILES[name].draw(u, v);
}

let trim: THREE.DataTexture | null = null;
export function trimAtlas(): THREE.DataTexture {
  if (trim) return trim;
  const size = TILE_GRID * TILE;
  const inner = TILE - 2 * GUTTER;
  const data = new Uint8Array(size * size * 4);
  TILE_NAMES.forEach((name, t) => {
    const [x0, y0] = [(t % TILE_GRID) * TILE, Math.floor(t / TILE_GRID) * TILE];
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const u = (((x + 0.5 - GUTTER) / inner) + 1) % 1;
        const v = (((y + 0.5 - GUTTER) / inner) + 1) % 1;
        const [clean, painted] = [false, true].map((p) => Math.round(clamp(tileValue(name, u, v, p) / 2) * 255));
        data.set([clean!, painted!, 0, 255], ((y0 + y) * size + x0 + x) * 4);
      }
    }
  });
  trim = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  trim.magFilter = THREE.LinearFilter;
  trim.minFilter = THREE.LinearMipmapLinearFilter;
  trim.generateMipmaps = true;
  trim.anisotropy = 4;
  trim.needsUpdate = true;
  return trim;
}

// ---------------------------------------------------------------- material

/**
 * One material for the whole character. Geometry it draws has `uv` (swatch,
 * with the gradient's tone), `uv1` (trim tile, in repeats) and `look`
 * (the flat tone's v in the color atlas, and the tile's number).
 */
export function atlasMaterial(): THREE.MeshLambertMaterial & { setStyle(style: TextureStyle): void; plainUv(geometry: THREE.BufferGeometry): Float32Array | null } {
  const style = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ map: colorAtlas().texture, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.textureStyle = style;
    shader.uniforms.trimAtlas = { value: trimAtlas() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nattribute vec2 look;\nvarying vec2 vTrim;\nvarying vec2 vLook;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvTrim = uv1;\nvLook = look;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float textureStyle;\nuniform sampler2D trimAtlas;\nvarying vec2 vTrim;\nvarying vec2 vLook;')
      .replace(
        '#include <map_fragment>',
        `diffuseColor *= texture2D( map, vec2( vMapUv.x, textureStyle < 0.5 ? vLook.x : vMapUv.y ) );
        {
          const float inner = ${((TILE - 2 * GUTTER) / (TILE * TILE_GRID)).toFixed(6)};
          float tile = floor( vLook.y + 0.5 );
          vec2 corner = ( vec2( mod( tile, ${TILE_GRID}.0 ), floor( tile / ${TILE_GRID}.0 ) ) + ${(GUTTER / TILE).toFixed(6)} ) / ${TILE_GRID}.0;
          vec4 trim = textureGrad( trimAtlas, corner + fract( vTrim ) * inner, dFdx( vTrim ) * inner, dFdy( vTrim ) * inner );
          diffuseColor.rgb *= textureStyle < 1.5 ? 1.0 : 2.0 * ( textureStyle < 2.5 ? trim.r : trim.g );
        }`,
      );
  };
  return Object.assign(material, {
    setStyle: (name: TextureStyle) => void (style.value = Math.max(0, TEXTURE_STYLES.indexOf(name))),
    /** Texture coordinates that give the same colors without this shader. None for the styles with patterns. */
    plainUv: (geometry: THREE.BufferGeometry) => {
      if (style.value >= 2) return null;
      const [uv, look] = [geometry.getAttribute('uv'), geometry.getAttribute('look')];
      return Float32Array.from({ length: uv.count * 2 }, (_, i) => (i % 2 ? (style.value ? uv.getY(i >> 1) : look.getX(i >> 1)) : uv.getX(i >> 1)));
    },
  });
}
