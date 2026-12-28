/**
 * What the Humanoid rig's users share without needing three.js: base64 for
 * the clip library, and where the face sits on the head.
 */
import type { FaceLayout } from '../placeholder/face';

export function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(b64, 'base64'));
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
  style: 'cartoon',
};

/** Face units -> centimeters on the front of the head (x, y). */
export function faceUnitToCm(fx: number, fy: number): [number, number] {
  return [(fx - 128) * HUMANOID_FACE_SPACE.cmPerUnit, HUMANOID_FACE_SPACE.centerY - (fy - 128) * HUMANOID_FACE_SPACE.cmPerUnit];
}
