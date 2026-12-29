/**
 * The stylized character's asset: Quaternius' Universal Base Characters (CC0)
 * riding on a hidden control mesh, the "cage". The cage is the MakeHuman base
 * mesh (CC0) fitted onto each build. Sliders, expressions, face scans and
 * clothes all work on the cage; skin, hair and outfits follow the cage
 * triangle each of their vertices sits on. Three-free maths only.
 */

interface Section {
  /** Byte offset. */
  o: number;
  /** Element count. */
  n: number;
  t: 'i16' | 'u16' | 'u8' | 'i8' | 'u32';
  /** Multiply by this to get real units. */
  s?: number;
}

export type Sex = 'm' | 'f';
/** The build garments are cut and fitted on. */
export const STANDARD: Record<Sex, string> = { m: 'average', f: 'female' };
/** The cage hairstyles and ready-made outfits were modeled on. For men that is an earlier body, which nobody wears. */
export const MODELED_ON: Record<Sex, string> = { m: 'modeled', f: 'female' };

export interface BodyInfo {
  joints: Record<string, [number, number, number]>;
  /** Midpoint between the eyes, and half the distance between them. */
  eye: [number, number, number];
  eyeX: number;
  /** Top of the skull. */
  top: number;
  headMin: [number, number, number];
  headMax: [number, number, number];
  /** Ear lobe on the left side. */
  lobe: [number, number, number];
  /** Radius of an eyeball. */
  eyeR: number;
  /** Behind the middle of the closed lips. */
  mouth: [number, number, number];
  /** Which of the two body meshes this build uses. */
  sex: Sex;
}

export interface GarmentInfo {
  verts: number;
  tris: number;
  tint: string;
  mat: string;
  shade: number;
  /** Second tint and texture of the ready-made outfits. */
  tint2?: string;
  map?: string;
}

export interface HumanMeta {
  count: number;
  bones: string[];
  bodies: Record<string, BodyInfo>;
  parts: Record<string, GarmentInfo>;
  /** `<style>.<m|f>`; `map` is the number of its hair texture. */
  hair: Record<string, { verts: number; tris: number; map: number }>;
  sliders: { id: string; label: string; group: string; min: number }[];
  units: string[];
  /** Average skin color of each body's texture (sRGB), so a tint lands on the picked color. */
  skinMean: Record<Sex, [number, number, number]>;
  sections: Record<string, Section>;
}

type Num = Int16Array | Uint16Array | Uint8Array | Int8Array | Uint32Array;

export interface Morph {
  index: Uint16Array;
  delta: Int16Array;
  scale: number;
}

/** `gear.json` and `wardrobe.json`: more garments on the same base vertices, each with its own binary file. */
export type GearMeta = Pick<HumanMeta, 'parts' | 'sections'>;

/** Decoded view on `body.bin`, and on the garment files that come with it. */
export class HumanAsset {
  private readonly cache = new Map<string, Morph | null>();
  private readonly files: readonly { meta: GearMeta; buffer: ArrayBuffer }[];
  constructor(
    readonly meta: HumanMeta,
    buffer: ArrayBuffer,
    ...garments: readonly { meta: GearMeta; buffer: ArrayBuffer }[]
  ) {
    this.files = [{ meta, buffer }, ...garments];
  }

  has(name: string): boolean {
    return !!this.section(name);
  }

  private fileOf(name: string): { meta: GearMeta; buffer: ArrayBuffer } | undefined {
    return this.files.find(({ meta }) => name in meta.sections);
  }

  private section(name: string): Section | undefined {
    return this.fileOf(name)?.meta.sections[name];
  }

  garment(name: string): GarmentInfo | undefined {
    return this.files.find(({ meta }) => name in meta.parts)?.meta.parts[name];
  }

  raw(name: string): Num {
    const file = this.fileOf(name);
    if (!file) throw new Error(`Stylized asset has no "${name}"`);
    const { buffer } = file;
    const s = file.meta.sections[name]!;
    switch (s.t) {
      case 'i16': return new Int16Array(buffer, s.o, s.n);
      case 'u16': return new Uint16Array(buffer, s.o, s.n);
      case 'i8': return new Int8Array(buffer, s.o, s.n);
      case 'u32': return new Uint32Array(buffer, s.o, s.n);
      default: return new Uint8Array(buffer, s.o, s.n);
    }
  }

  scale(name: string): number {
    return this.section(name)?.s ?? 1;
  }

  floats(name: string): Float32Array {
    const raw = this.raw(name);
    const k = this.scale(name);
    const out = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw[i]! * k;
    return out;
  }

  /** A sparse shape change of the cage (slider side `jaw+`, or expression unit `x.mouth-open`), or of a mesh `on` it. */
  morph(name: string, on = 'm'): Morph | null {
    const key = `${on}.${name}`;
    let m = this.cache.get(key);
    if (m === undefined) {
      m = this.has(`${key}.i`)
        ? { index: this.raw(`${key}.i`) as Uint16Array, delta: this.raw(`${key}.d`) as Int16Array, scale: this.scale(`${key}.d`) }
        : null;
      this.cache.set(key, m);
    }
    return m;
  }
}

export function addMorph(out: Float32Array, morph: Morph | null, weight: number): void {
  if (!morph || !weight) return;
  const { index, delta } = morph;
  const k = morph.scale * weight;
  for (let i = 0; i < index.length; i++) {
    const v = index[i]! * 3;
    out[v] = out[v]! + delta[i * 3]! * k;
    out[v + 1] = out[v + 1]! + delta[i * 3 + 1]! * k;
    out[v + 2] = out[v + 2]! + delta[i * 3 + 2]! * k;
  }
}

/** Area-weighted normals on shared vertices, so texture seams never show. Adds onto `out`; call `normalize` after. */
export function addNormals(out: Float32Array, p: Float32Array, tris: ArrayLike<number>): void {
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]! * 3, b = tris[i + 1]! * 3, c = tris[i + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    out[a] = out[a]! + nx; out[a + 1] = out[a + 1]! + ny; out[a + 2] = out[a + 2]! + nz;
    out[b] = out[b]! + nx; out[b + 1] = out[b + 1]! + ny; out[b + 2] = out[b + 2]! + nz;
    out[c] = out[c]! + nx; out[c + 1] = out[c + 1]! + ny; out[c + 2] = out[c + 2]! + nz;
  }
}

export function normalize(n: Float32Array): void {
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i] = n[i]! / l;
    n[i + 1] = n[i + 1]! / l;
    n[i + 2] = n[i + 2]! / l;
  }
}

// ---------------------------------------------------------------- expressions

type Units = Record<string, number>;
const eyes = (unit: string, w: number): Units => ({ [`eye-left-${unit}`]: w, [`eye-right-${unit}`]: w });
const brows = (unit: string, w: number): Units => ({ [`eyebrows-left-${unit}`]: w, [`eyebrows-right-${unit}`]: w });

/** Expression id -> facial action weights (MakeHuman expression units). */
export const EXPRESSION_UNITS: Record<string, Units> = {
  neutral: {},
  happy: { 'mouth-corner-puller': 0.75, ...eyes('slit', 0.3), ...brows('up', 0.15) },
  laugh: { 'mouth-corner-puller': 1, 'mouth-open': 0.42, 'mouth-upward-retraction': 0.3, ...eyes('slit', 0.55), ...brows('up', 0.3) },
  angry: { ...brows('down', 1), ...eyes('slit', 0.35), 'nose-compression': 0.5, 'mouth-compression': 0.5, 'mouth-depression': 0.35 },
  sad: { ...brows('inner-up', 1), ...eyes('slit', 0.2), 'mouth-depression': 0.8 },
  surprised: { ...brows('up', 1), ...eyes('opened-up', 0.9), 'mouth-open': 0.5 },
  smug: { 'mouth-corner-puller': 0.45, 'eyebrows-left-extern-up': 0.9, 'eyebrows-right-down': 0.35, ...eyes('slit', 0.4) },
  wink: { 'eye-right-closure': 1, 'mouth-corner-puller': 0.7, 'eyebrows-left-up': 0.4, 'eyebrows-right-down': 0.3 },
  shout: { 'mouth-open': 0.95, 'mouth-upward-retraction': 0.4, ...brows('down', 0.8), ...eyes('slit', 0.2), 'nose-compression': 0.4 },
  sleepy: { ...eyes('closure', 0.55), ...brows('up', 0.2) },
};

const VISEME_UNITS: Record<string, Units> = {
  closed: { 'mouth-compression': 0.25 },
  a: { 'mouth-open': 0.5 },
  e: { 'mouth-open': 0.2, 'mouth-retraction': 0.5 },
  o: { 'mouth-open': 0.35, 'mouth-pursing': 0.6 },
};

/** What the eye, brow and mouth parts do to the face. */
const PART_UNITS: Record<string, Units> = {
  'eyes.sleepy': eyes('closure', 0.28),
  'eyes.wide': eyes('opened-up', 0.45),
  'eyes.narrow': eyes('slit', 0.55),
  'brows.straight': { ...brows('down', 0.22), 'eyebrows-left-extern-up': 0.12, 'eyebrows-right-extern-up': 0.12 },
  'brows.stern': brows('down', 0.6),
  'brows.worried': brows('inner-up', 0.6),
  'mouth.smile': { 'mouth-corner-puller': 0.3 },
  'mouth.smirk': { 'mouth-corner-puller': 0.2, 'mouth-compression': 0.2 },
  'mouth.open': { 'mouth-open': 0.14 },
};
/** The same for parts that read as bone structure: nudges on the sliders. */
export const PART_SHAPE: Record<string, Record<string, number>> = {
  'eyes.sharp': { eyeTilt: 0.8 },
  'eyes.round': { eyeOpen: 0.15 },
};

const MOUTH = /^mouth-/;

/** All facial action weights for a moment: expression, parts, a viseme over the mouth, a blink over the eyes. */
export function faceUnits(
  parts: Record<string, string | null>,
  state: { expression: string | null; mouth: string | null; blink: number },
): Units {
  const out: Units = {};
  const add = (units: Units | undefined, k = 1, skip?: RegExp) => {
    for (const [u, w] of Object.entries(units ?? {})) if (!skip?.test(u)) out[u] = (out[u] ?? 0) + w * k;
  };
  const expression = EXPRESSION_UNITS[state.expression ?? 'neutral'];
  const own = !expression || Object.keys(expression).length === 0;
  const viseme = state.mouth && state.mouth !== 'rest' ? VISEME_UNITS[state.mouth] : undefined;
  // While talking, keep a trace of the expression's mouth (a smile stays a smile).
  if (viseme) add(Object.fromEntries(Object.entries(expression ?? {}).filter(([u]) => MOUTH.test(u) && u !== 'mouth-open')), 0.4);
  add(expression, 1, viseme ? MOUTH : undefined);
  add(PART_UNITS[parts.eyes ?? '']);
  add(PART_UNITS[parts.brows ?? '']);
  if (own && !viseme) add(PART_UNITS[parts.mouth ?? '']);
  add(viseme);
  for (const side of ['left', 'right']) {
    const shut = `eye-${side}-closure`;
    const k = Math.max(out[shut] ?? 0, state.blink);
    if (state.blink) for (const u of ['slit', 'opened-up']) if (out[`eye-${side}-${u}`]) out[`eye-${side}-${u}`]! *= 1 - state.blink;
    // A squint plus a blink must not close past shut.
    out[shut] = Math.min(k, 1 - 0.35 * Math.min(1, out[`eye-${side}-slit`] ?? 0));
    if (!out[shut]) delete out[shut];
  }
  return out;
}
