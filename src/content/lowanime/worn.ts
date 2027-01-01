/** Armor, hats, glasses and jewelry in the low-poly anime look: the low-poly shapes with most of their triangles taken out, and a cel shadow in the colors. */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { Sculpt } from '../lowpoly/sculpt';
import { wornColors, wornGeometry } from '../psx/worn';

interface Simplifier {
  ready: Promise<void>;
  supported: boolean;
  simplify(index: Uint32Array, position: Float32Array, stride: number, target: number, error: number, flags?: string[]): [Uint32Array, number];
}
let tool: Simplifier | null = null;
/** Until this is done (or without WebAssembly) solid pieces keep all their triangles. */
export const slimReady: Promise<void> = (async () => {
  // @ts-expect-error three.js ships it without types
  const found = (await import('three/examples/jsm/libs/meshopt_simplifier.module.js').catch(() => null)) as { MeshoptSimplifier: Simplifier } | null;
  if (!found?.MeshoptSimplifier.supported) return;
  await found.MeshoptSimplifier.ready;
  tool = found.MeshoptSimplifier;
})();

/** The most triangles a character has, everything worn included. */
export const MOST = 2500;
/** What all solid pieces together aim for, and how far a surface may move for it, in meters: further the less room there is. */
const ERRORS = [0.014, 0.017, 0.021, 0.026, 0.034, 0.045, 0.07];
const FACE_ERROR = 0.0035;
const FINE_ERROR = 0.0009;
export const WORN_BUDGET = 600;

/** The corners to keep, three to a triangle. `fine`: something as thin as the rims of glasses is on the face. `room`: how many may be left. */
export function kept(s: Sculpt, fine = false, room = Infinity): number[] {
  const all = Array.from({ length: s.corners }, (_, i) => i);
  if (!tool) return all;
  // Small things in front of the face keep their shape; the rest shares the budget.
  const face = all.filter((i) => s.weights[i - (i % 3)]!.every(([bone]) => bone === 'head'));
  const rest = all.filter((i) => !s.weights[i - (i % 3)]!.every(([bone]) => bone === 'head'));
  const front = slim(s, face, 0, fine ? FINE_ERROR : FACE_ERROR);
  const left = room - front.length / 3;
  let solid = rest;
  for (const error of ERRORS) {
    solid = slim(s, rest, error > ERRORS[0]! ? left : Math.min(WORN_BUDGET, left), error);
    if (solid.length / 3 <= left) break;
  }
  return [...solid, ...front];
}

/** `corners` with fewer triangles: down to `target` of them, as long as no surface moves further than `error`. */
function slim(s: Sculpt, corners: number[], target: number, error: number): number[] {
  if (corners.length / 3 <= 24) return corners;
  // Corners in one place and of one color are one point, so edges between colors stay where they are.
  const ids = new Map<string, number>();
  const first: number[] = [];
  const index = Uint32Array.from(corners, (i) => {
    const key = `${s.swatch[i]} ${[0, 1, 2].map((n) => Math.round(s.position[i * 3 + n]! * 20)).join()}`;
    if (!ids.has(key)) {
      ids.set(key, first.length);
      first.push(i);
    }
    return ids.get(key)!;
  });
  const position = Float32Array.from(first.flatMap((i) => [0, 1, 2].map((n) => s.position[i * 3 + n]! / 100)));
  const [fewer] = tool!.simplify(index, position, 3, Math.min(index.length, target * 3), error, ['ErrorAbsolute']);
  return Array.from(fewer, (v) => first[v]!);
}

/** Where light falls from in the bind pose. */
const SUN = new THREE.Vector3(0.25, 0.8, 0.55).normalize();
const SHADOW = new THREE.Color('#a79cd0');

export function wornMesh(s: Sculpt, bones: readonly string[], { parts }: CharacterData, used = 0): { mesh: THREE.SkinnedMesh; paint(character: CharacterData): void } {
  // Tusks stand beside a smaller mouth here.
  if (parts.race === 'race.orc') for (let i = 0; i < s.corners; i++) if (s.position[i * 3 + 1]! > 154 && s.position[i * 3 + 1]! < 167 && s.position[i * 3 + 2]! > 6) s.position[i * 3]! *= 0.62;
  const from = wornGeometry(s, bones);
  const corners = kept(s, parts.glasses === 'acc.glasses', MOST - used);
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'skinIndex', 'skinWeight']) {
    const a = from.getAttribute(name) as THREE.BufferAttribute;
    const array = new (a.array.constructor as new (n: number) => THREE.TypedArray)(corners.length * a.itemSize);
    corners.forEach((c, i) => {
      for (let k = 0; k < a.itemSize; k++) array[i * a.itemSize + k] = a.array[c * a.itemSize + k]!;
    });
    g.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  from.dispose();
  g.computeVertexNormals();
  const normal = g.getAttribute('normal');
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.userData.unlit = true;
  const mesh = new THREE.SkinnedMesh(g, material);
  material.addEventListener('dispose', () => g.dispose());
  let colored = '';
  return {
    mesh,
    paint: (character) => {
      const hexes = wornColors(s, character.tints);
      if (colored === (colored = hexes.join())) return;
      const colors = new Float32Array(corners.length * 3);
      const n = new THREE.Vector3();
      corners.forEach((c, i) => {
        const color = new THREE.Color(hexes[s.swatch[c]!]!);
        const sun = n.fromBufferAttribute(normal, i).dot(SUN);
        if (sun < 0.12) color.multiply(SHADOW);
        else if (sun > 0.86) color.lerp(new THREE.Color('#ffffff'), 0.16);
        color.toArray(colors, i * 3);
      });
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    },
  };
}
