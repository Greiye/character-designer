/**
 * The realistic human: one mesh topology for every body, face, outfit and
 * hairstyle, built from the MakeHuman base mesh and targets (CC0). Three-free
 * maths only: decode the asset file, mix bodies, sliders and expressions into
 * vertex positions, drape clothes over them, and fit everything else on top.
 *
 * All parts are bound to base vertices (up to four with weights), so clothes,
 * lashes, teeth, beard and hair follow any face or body change by themselves.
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
}

export interface GarmentInfo {
  verts: number;
  tris: number;
  tint: string;
  mat: string;
  shade: number;
}

export interface HumanMeta {
  count: number;
  bones: string[];
  bodies: Record<string, BodyInfo>;
  parts: Record<string, GarmentInfo>;
  outfits: Record<string, { bit: number; parts: string[] }>;
  hair: Record<string, { groups: [number, number][]; verts: number; tris: number }>;
  sliders: { id: string; label: string; group: string; min: number }[];
  units: string[];
  /** Average of the skin texture, linear and sRGB, so a tint lands on the picked color. */
  skinMean: [number, number, number];
  skinMeanSrgb: [number, number, number];
  sections: Record<string, Section>;
}

type Num = Int16Array | Uint16Array | Uint8Array | Int8Array | Uint32Array;

export interface Morph {
  index: Uint16Array;
  delta: Int16Array;
  scale: number;
}

/** `gear.json`: more garments on the same base vertices, with their own binary file. */
export type GearMeta = Pick<HumanMeta, 'parts' | 'sections'>;

/** Decoded view on `human.bin`, and on `gear.bin` if there is one. */
export class HumanAsset {
  private readonly cache = new Map<string, Morph | null>();
  constructor(
    readonly meta: HumanMeta,
    private readonly buffer: ArrayBuffer,
    private readonly gear?: { meta: GearMeta; buffer: ArrayBuffer },
  ) {}

  has(name: string): boolean {
    return !!this.section(name);
  }

  private section(name: string): Section | undefined {
    return this.meta.sections[name] ?? this.gear?.meta.sections[name];
  }

  garment(name: string): GarmentInfo | undefined {
    return this.meta.parts[`g.${name}`] ?? this.gear?.meta.parts[`g.${name}`];
  }

  raw(name: string): Num {
    const s = this.section(name);
    if (!s) throw new Error(`Realistic asset has no "${name}"`);
    const buffer = name in this.meta.sections ? this.buffer : this.gear!.buffer;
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

  /** A sparse shape change (slider side `jaw+`, or expression unit `x.mouth-open`). */
  morph(name: string): Morph | null {
    let m = this.cache.get(name);
    if (m === undefined) {
      m = this.has(`m.${name}.i`)
        ? { index: this.raw(`m.${name}.i`) as Uint16Array, delta: this.raw(`m.${name}.d`) as Int16Array, scale: this.scale(`m.${name}.d`) }
        : null;
      this.cache.set(name, m);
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

/** Edge list of a triangle mesh and how many edges each vertex has. */
export function meshEdges(tris: ArrayLike<number>, count: number): { edges: Uint32Array; degree: Uint16Array; verts: Uint32Array } {
  const seen = new Set<number>();
  const edges: number[] = [];
  const degree = new Uint16Array(count);
  for (let i = 0; i < tris.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[i + k]!, b = tris[i + ((k + 1) % 3)]!;
      const key = Math.min(a, b) * count + Math.max(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push(a, b);
      degree[a]!++;
      degree[b]!++;
    }
  }
  const verts: number[] = [];
  for (let v = 0; v < count; v++) if (degree[v]) verts.push(v);
  return { edges: new Uint32Array(edges), degree, verts: new Uint32Array(verts) };
}

/**
 * Lets the clothing base hang: smooths it so creases (between the legs, the
 * spine, ribs) fill in, then pushes it back out wherever the body would poke
 * through. Works in place on the vertices the edges touch.
 */
export function drape(p: Float32Array, normals: Float32Array, mesh: ReturnType<typeof meshEdges>): void {
  const { edges, degree, verts } = mesh;
  const original = p.slice();
  const sum = new Float32Array(p.length);
  const smooth = (rounds: number) => {
    for (let r = 0; r < rounds; r++) {
      sum.fill(0);
      for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i]! * 3, b = edges[i + 1]! * 3;
        for (let k = 0; k < 3; k++) {
          sum[a + k] = sum[a + k]! + p[b + k]!;
          sum[b + k] = sum[b + k]! + p[a + k]!;
        }
      }
      for (const v of verts) for (let k = 0; k < 3; k++) p[v * 3 + k] = p[v * 3 + k]! * 0.4 + (sum[v * 3 + k]! / degree[v]!) * 0.6;
    }
  };
  smooth(24);
  for (const v of verts) {
    const i = v * 3;
    const out =
      (original[i]! - p[i]!) * normals[i]! + (original[i + 1]! - p[i + 1]!) * normals[i + 1]! + (original[i + 2]! - p[i + 2]!) * normals[i + 2]!;
    if (out > 0) for (let k = 0; k < 3; k++) p[i + k] = p[i + k]! + normals[i + k]! * out;
  }
  smooth(3);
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

/** What the eye and mouth parts mean on a real face. */
const PART_UNITS: Record<string, Units> = {
  'eyes.sleepy': eyes('closure', 0.28),
  'eyes.wide': eyes('opened-up', 0.45),
  'eyes.narrow': eyes('slit', 0.55),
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
