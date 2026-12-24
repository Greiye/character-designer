/**
 * Humanoid base mesh: 402 triangles, 1.8 m, T-pose, facing +Z, feet at 0.
 * Source: assets-src/humanoid (Humanoid.fbx, two UV layouts).
 *
 * This module is three-free: it decodes the mesh data, knows which body
 * region every triangle belongs to, and paints the character texture
 * (skin, outfit regions, face decals) with the 2D canvas API. The 3D pack
 * builds the geometry from the same data.
 */
import type { CharacterData } from '../../core';
import {
  HUMANOID_REGIONS,
  HUMANOID_TRIANGLES,
  POSITIONS_CM100,
  TRIANGLE_REGIONS,
  UV_NON_OVERLAPPING,
  UV_OVERLAPPING,
} from './mesh.data';
import type { FaceLayout } from '../placeholder/face';

export type HumanoidRegion = (typeof HUMANOID_REGIONS)[number];
export type UvLayout = 'nonOverlapping' | 'overlapping';
export { HUMANOID_REGIONS, HUMANOID_TRIANGLES };

export function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64'));
}

const view = <T>(bytes: Uint8Array, Ctor: new (b: ArrayBuffer, o: number, l: number) => T, size: number): T => {
  const copy = new Uint8Array(bytes); // aligned copy
  return new Ctor(copy.buffer, 0, copy.byteLength / size);
};

let cache: { positions: Float32Array; uv: Record<UvLayout, Float32Array>; regions: Uint8Array } | null = null;

/** Positions in centimeters, both UV sets, and a region index per triangle. */
export function humanoidData() {
  if (cache) return cache;
  const p = view(decodeBase64(POSITIONS_CM100), Int16Array, 2);
  const positions = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) positions[i] = p[i]! / 100;
  const uv = (b64: string) => {
    const raw = view(decodeBase64(b64), Uint16Array, 2);
    const out = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw[i]! / 65535;
    return out;
  };
  cache = {
    positions,
    uv: { nonOverlapping: uv(UV_NON_OVERLAPPING), overlapping: uv(UV_OVERLAPPING) },
    regions: decodeBase64(TRIANGLE_REGIONS),
  };
  return cache;
}

export interface TriangleInfo {
  index: number;
  region: HumanoidRegion;
  /** Centroid, centimeters. */
  center: [number, number, number];
  /** Face normal (unit). */
  normal: [number, number, number];
}

let triangles: TriangleInfo[] | null = null;

export function humanoidTriangles(): TriangleInfo[] {
  if (triangles) return triangles;
  const { positions, regions } = humanoidData();
  triangles = [];
  for (let t = 0; t < HUMANOID_TRIANGLES; t++) {
    const v = (k: number, i: number) => positions[(3 * t + k) * 3 + i]!;
    const center: [number, number, number] = [0, 1, 2].map((i) => (v(0, i) + v(1, i) + v(2, i)) / 3) as [number, number, number];
    const e1 = [0, 1, 2].map((i) => v(1, i) - v(0, i));
    const e2 = [0, 1, 2].map((i) => v(2, i) - v(0, i));
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    triangles.push({
      index: t,
      region: HUMANOID_REGIONS[regions[t]!]!,
      center,
      normal: [n[0]! / len, n[1]! / len, n[2]! / len],
    });
  }
  return triangles;
}

/**
 * Face decal layout for this head: eye, brow and mouth lines in face units,
 * calibrated on the eye and mouth marks of the supplied textures (eyes at
 * x ±2.7 cm, y 169 cm; mouth at y 161.6 cm). One face unit is 0.125 cm and
 * the 256-unit face square is centered on (0, 166 cm), covering the head.
 */
export const HUMANOID_FACE_SPACE = { cmPerUnit: 0.125, centerY: 166 } as const;
export const HUMANOID_FACE_LAYOUT: FaceLayout = {
  units: 256,
  eyeX: 21.6,
  eyeY: 104,
  browY: 90,
  mouthY: 163,
  featureScale: 0.5,
  head: { cx: 128, cy: 136, rx: 66, ry: 118 },
  style: 'anime',
};

/** Face units -> centimeters on the front of the head (x, y). */
export function faceUnitToCm(fx: number, fy: number): [number, number] {
  return [(fx - 128) * HUMANOID_FACE_SPACE.cmPerUnit, HUMANOID_FACE_SPACE.centerY - (fy - 128) * HUMANOID_FACE_SPACE.cmPerUnit];
}

// ---------------------------------------------------------------- outfits as texture regions

type Paint = { channel: string; shade?: number } | null;
/** Picks a color for one triangle; null keeps what's below (skin). */
export type OutfitRule = (t: TriangleInfo) => Paint;

const ARM: HumanoidRegion[] = ['armL', 'armR'];
const LEG: HumanoidRegion[] = ['legL', 'legR'];
const isArm = (t: TriangleInfo) => ARM.includes(t.region);
const isLeg = (t: TriangleInfo) => LEG.includes(t.region);
const absX = (t: TriangleInfo) => Math.abs(t.center[0]);
/** Hips: the bottom of the torso island. */
const isHip = (t: TriangleInfo) => t.region === 'torso' && t.center[1] < 96;
const isFoot = (t: TriangleInfo) => t.region === 'foot' || t.region === 'sole';

const pants = (t: TriangleInfo): Paint => (isLeg(t) || isHip(t) ? { channel: 'pants' } : null);
const shoes = (t: TriangleInfo): Paint => (isFoot(t) ? { channel: 'shoes', shade: t.region === 'sole' ? 0.6 : 1 } : null);

/** Outfit part id -> how each triangle is painted. Rules run in order; the first non-null wins. */
export const HUMANOID_OUTFITS: Record<string, OutfitRule[]> = {
  'outfit.tee': [
    shoes,
    pants,
    (t) => (t.region === 'torso' && t.center[1] > 147 && absX(t) < 9 ? { channel: 'outfitSecondary' } : null),
    (t) => (t.region === 'torso' || (isArm(t) && absX(t) < 30) ? { channel: 'outfitPrimary' } : null),
  ],
  'outfit.jacket': [
    shoes,
    pants,
    // Open front shows the shirt underneath.
    (t) => (t.region === 'torso' && absX(t) < 4.5 && t.center[1] > 128 && t.normal[2] > 0.3 ? { channel: 'outfitSecondary' } : null),
    (t) => (t.region === 'torso' || isArm(t) ? { channel: 'outfitPrimary' } : null),
  ],
  'outfit.robe': [
    shoes,
    (t) => (t.region === 'torso' && t.center[1] > 100 && t.center[1] < 108 ? { channel: 'outfitSecondary' } : null),
    (t) => (isArm(t) && absX(t) > 52 ? { channel: 'outfitSecondary' } : null),
    (t) => (t.region === 'torso' || isArm(t) || isLeg(t) ? { channel: 'outfitPrimary' } : null),
  ],
  'outfit.armor': [
    shoes,
    pants,
    (t) => (isArm(t) && absX(t) < 34 ? { channel: 'outfitSecondary' } : null),
    (t) => (t.region === 'torso' && t.center[1] > 96 && t.center[1] < 102 ? { channel: 'outfitSecondary' } : null),
    (t) => (t.region === 'torso' ? { channel: 'outfitPrimary', shade: 0.75 } : null),
    (t) => (isArm(t) ? { channel: 'outfitPrimary', shade: 0.6 } : null),
  ],
};

/** The scalp: head triangles under the hair, painted in a dark hair color so gaps between hair ribbons show hair, not skin. */
const isScalp = (t: TriangleInfo) => t.region === 'head' && ((t.center[2] < 0.5 && t.center[1] > 165) || t.center[1] > 175.5);

/** Shirts, pants and shoes all come from the outfit part; these are its tint channels. */
export const HUMANOID_TEXTURE_CHANNELS = ['skin', 'hair', 'outfitPrimary', 'outfitSecondary', 'pants', 'shoes'];

// ---------------------------------------------------------------- texture painting

export interface HumanoidTextureOptions {
  layout: UvLayout;
  /** The face square (decals for the current expression + paint), drawn onto the front of the head. */
  face?: CanvasImageSource | null;
  /** Pixel size of `face` (square). */
  faceSize?: number;
}

/**
 * Paints the whole character texture: every triangle in skin, outfit
 * regions in their tints, then the face square warped onto the head's
 * front triangles so the decals sit where the eye and mouth marks are.
 */
export function drawHumanoidTexture(ctx: CanvasRenderingContext2D, character: CharacterData, options: HumanoidTextureOptions): void {
  const size = Math.min(ctx.canvas.width, ctx.canvas.height);
  const { positions, uv } = humanoidData();
  const uvs = uv[options.layout];
  const tris = humanoidTriangles();
  const rules = HUMANOID_OUTFITS[character.parts.outfit ?? ''] ?? [];
  const tint = (channel: string, shade = 1) => scale(character.tints[channel] ?? '#888888', shade);
  const px = (t: number, k: number): [number, number] => [uvs[(3 * t + k) * 2]! * size, (1 - uvs[(3 * t + k) * 2 + 1]!) * size];

  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round';
  // Stroke as well as fill: the extra pixels around each island stop seams when the texture is filtered.
  ctx.lineWidth = Math.max(2, size / 512);
  for (const t of tris) {
    let paint: Paint = null;
    for (const rule of rules) {
      paint = rule(t);
      if (paint) break;
    }
    const color = paint ? tint(paint.channel, paint.shade) : isScalp(t) ? tint('hair', 0.5) : tint('skin', t.region === 'sole' ? 0.85 : 1);
    const [a, b, c] = [px(t.index, 0), px(t.index, 1), px(t.index, 2)];
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.lineTo(...c);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (options.face) warpHumanoidFace(ctx, options.face, options.faceSize ?? 256, options.layout);
  ctx.restore();
}

/** Draws the `src` triangle of `image` onto the `dst` triangle (affine), slightly grown to hide seams. */
function warpTriangle(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  src: [number, number][],
  dst: [number, number][],
): void {
  const [s0, s1, s2] = src as [[number, number], [number, number], [number, number]];
  const [d0, d1, d2] = dst as [[number, number], [number, number], [number, number]];
  const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
  if (Math.abs(den) < 1e-9) return;
  // Solve dst = M * src + t.
  const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / den;
  const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / den;
  const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / den;
  const d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / den;
  const e = d0[0] - a * s0[0] - c * s0[1];
  const f = d0[1] - b * s0[0] - d * s0[1];
  const cx = (d0[0] + d1[0] + d2[0]) / 3;
  const cy = (d0[1] + d1[1] + d2[1]) / 3;
  const grow = (p: [number, number]): [number, number] => {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / len) * 1.5, p[1] + (dy / len) * 1.5];
  };
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...grow(d0));
  ctx.lineTo(...grow(d1));
  ctx.lineTo(...grow(d2));
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(a, b, c, d, e, f);
  ctx.drawImage(image, 0, 0);
  ctx.restore();
}

function scale(hex: string, shade: number): string {
  if (shade === 1) return hex;
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.round(((n >> s) & 255) * shade);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/**
 * Warps the face square onto the head's front triangles in an already
 * painted character texture. Cheap next to a full repaint, so talking and
 * blinking only redo this over a cached body.
 */
export function warpHumanoidFace(ctx: CanvasRenderingContext2D, face: CanvasImageSource, faceSize: number, layout: UvLayout): void {
  const size = Math.min(ctx.canvas.width, ctx.canvas.height);
  const { positions, uv } = humanoidData();
  const uvs = uv[layout];
  const px = (t: number, k: number): [number, number] => [uvs[(3 * t + k) * 2]! * size, (1 - uvs[(3 * t + k) * 2 + 1]!) * size];
  // Map each front-facing head triangle from face space (an orthographic front view) into its UVs.
  const k = faceSize / HUMANOID_FACE_LAYOUT.units;
  const toFace = (t: number, j: number): [number, number] => {
    const x = positions[(3 * t + j) * 3]!;
    const y = positions[(3 * t + j) * 3 + 1]!;
    return [(x / HUMANOID_FACE_SPACE.cmPerUnit + 128) * k, ((HUMANOID_FACE_SPACE.centerY - y) / HUMANOID_FACE_SPACE.cmPerUnit + 128) * k];
  };
  ctx.save();
  for (const t of humanoidTriangles()) {
    if (t.region !== 'head' || t.normal[2] < 0.25) continue;
    warpTriangle(ctx, face, [toFace(t.index, 0), toFace(t.index, 1), toFace(t.index, 2)], [px(t.index, 0), px(t.index, 1), px(t.index, 2)]);
  }
  ctx.restore();
}

/**
 * A `drawHumanoidTexture` that keeps the painted body (skin and outfit) and
 * only re-warps the face when nothing else changed, for face animation.
 */
export function cachedHumanoidTexture(layout: UvLayout) {
  let base: HTMLCanvasElement | null = null;
  let key = '';
  return (ctx: CanvasRenderingContext2D, character: CharacterData, face: CanvasImageSource | null, faceSize: number): void => {
    if (typeof document === 'undefined') return drawHumanoidTexture(ctx, character, { layout, face, faceSize });
    const size = Math.min(ctx.canvas.width, ctx.canvas.height);
    const next = JSON.stringify([size, character.parts, character.tints]);
    if (!base || next !== key) {
      base ??= document.createElement('canvas');
      base.width = base.height = size;
      const b = base.getContext('2d');
      if (!b) return drawHumanoidTexture(ctx, character, { layout, face, faceSize });
      drawHumanoidTexture(b, character, { layout });
      key = next;
    }
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(base, 0, 0);
    if (face) warpHumanoidFace(ctx, face, faceSize, layout);
  };
}
