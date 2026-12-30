/** Fewer triangles where nobody will miss them. Clothes come with tens of thousands so that they can swing; a game's skeleton needs far fewer. */
import * as THREE from 'three';
import { part, remade, type Piece } from './pieces';

/** As far as it is used here: three.js ships it without types. */
interface Simplifier {
  ready: Promise<void>;
  supported: boolean;
  simplifyWithAttributes(
    index: Uint32Array, position: Float32Array, positionStride: number, attributes: Float32Array, attributeStride: number, weights: number[],
    lock: Uint8Array | null, targetCount: number, error: number, flags: string[],
  ): [Uint32Array, number];
}

/** How much a difference in direction, baked shade, color or distance to a seam weighs against one in place, in meters. */
const WEIGHTS: Record<string, number> = { normal: 0.06, shade: 0.05, stitch: 0.05, color: 0.05, uv: 0.05 };
/** Surfaces with fewer triangles stay as they are. */
const ENOUGH = 300;

/** Only then does it matter where in a picture a vertex is. */
const pictured = (piece: Piece) => Object.values(piece.material).some((v) => v instanceof THREE.Texture);

export type Slim = (piece: Piece, error: number) => Piece;

/** Null in browsers without WebAssembly and with old versions of three.js: everything keeps its triangles then. */
export async function slimmer(): Promise<Slim | null> {
  // @ts-expect-error no types for it
  const found = (await import('three/examples/jsm/libs/meshopt_simplifier.module.js').catch(() => null)) as { MeshoptSimplifier: Simplifier } | null;
  const tool = found?.MeshoptSimplifier;
  if (!tool?.supported || !tool.simplifyWithAttributes) return null;
  await tool.ready;
  return (piece, error) => {
    const { index, position } = piece;
    if (index.length / 3 < ENOUGH) return piece;
    const count = position.length / 3;
    const sources = Object.entries(WEIGHTS).flatMap(([name, weight]) => {
      if (name === 'uv' && !pictured(piece)) return [];
      const a = name === 'normal' ? new THREE.BufferAttribute(piece.normal, 3) : (piece.geometry.getAttribute(name) as THREE.BufferAttribute | undefined);
      return a ? [{ a, weight }] : [];
    });
    const stride = sources.reduce((sum, { a }) => sum + a.itemSize, 0);
    const attributes = new Float32Array(count * stride);
    let at = 0;
    for (const { a } of sources) {
      for (let v = 0; v < count; v++) for (let k = 0; k < a.itemSize; k++) attributes[v * stride + at + k] = a.getComponent(v, k);
      at += a.itemSize;
    }
    // What expressions move keeps its shape.
    const lock = new Uint8Array(count);
    for (const to of piece.states.values()) for (let i = 0; i < to.length; i++) if (Math.abs(to[i]! - position[i]!) > 1e-5) lock[Math.floor(i / 3)] = 1;
    const [fewer] = tool.simplifyWithAttributes(index, position, 3, attributes, stride, sources.flatMap(({ a, weight }) => new Array<number>(a.itemSize).fill(weight)), lock, 0, error, ['ErrorAbsolute']);
    if (!fewer.length) return piece;
    // Only the vertices that are left.
    return part({ ...piece, index: fewer }, () => true)!;
  };
}

/** Meters: a layer this close under another one would show through when both lose triangles. */
const THIN = 0.004;
/** How far around a vertex the other layer's vertices are looked for. */
const AROUND = 0.015;

/** Moves what lies right under another surface, like a tucked-in shirt, `depth` meters further in. */
export function tucked(pieces: readonly Piece[], depth: number): Piece[] {
  const cell = (v: number) => Math.floor(v / AROUND);
  const cells = new Map<string, [piece: number, vertex: number][]>();
  pieces.forEach(({ position }, i) => {
    for (let v = 0; v < position.length / 3; v++) {
      const key = [0, 1, 2].map((k) => cell(position[v * 3 + k]!)).join();
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push([i, v]);
    }
  });
  const covered = (i: number, v: number): boolean => {
    const { position, normal } = pieces[i]!;
    const [x, y, z] = [position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!];
    let near = Infinity;
    let above = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const [other, w] of cells.get(`${cell(x) + a},${cell(y) + b},${cell(z) + c}`) ?? []) {
        if (other === i) continue;
        const { position: p, normal: n } = pieces[other]!;
        const [dx, dy, dz] = [p[w * 3]! - x, p[w * 3 + 1]! - y, p[w * 3 + 2]! - z];
        const far = dx * dx + dy * dy + dz * dz;
        // The nearest point of a surface that faces the same way, not the lining of a sleeve.
        if (far >= near || far > AROUND * AROUND || n[w * 3]! * normal[v * 3]! + n[w * 3 + 1]! * normal[v * 3 + 1]! + n[w * 3 + 2]! * normal[v * 3 + 2]! < 0.5) continue;
        near = far;
        above = dx * normal[v * 3]! + dy * normal[v * 3 + 1]! + dz * normal[v * 3 + 2]!;
      }
    }
    return above > 0 && above < THIN;
  };
  return pieces.map((piece, i) => {
    const { position, normal, states } = piece;
    const inward = new Float32Array(position.length);
    for (let v = 0; v < position.length / 3; v++) if (covered(i, v)) for (let k = 0; k < 3; k++) inward[v * 3 + k] = -depth * normal[v * 3 + k]!;
    const moved = (p: Float32Array) => p.map((value, k) => value + inward[k]!);
    return { ...piece, position: moved(position), states: new Map([...states].map(([name, p]) => [name, moved(p)])) };
  });
}

/** Makes corners in the same place with the same data one vertex, so that a surface holds together. */
export function welded(piece: Piece): Piece {
  const names = Object.keys(piece.geometry.attributes).filter((n) => n !== 'position' && n !== 'normal' && (n !== 'uv' || pictured(piece)));
  const seen = new Map<string, number>();
  const from: number[] = [];
  const count = piece.position.length / 3;
  const slot = new Uint32Array(count);
  for (let v = 0; v < count; v++) {
    const values = [piece.position[v * 3]!, piece.position[v * 3 + 1]!, piece.position[v * 3 + 2]!, piece.normal[v * 3]!, piece.normal[v * 3 + 1]!, piece.normal[v * 3 + 2]!];
    for (const n of names) {
      const a = piece.geometry.getAttribute(n);
      for (let k = 0; k < a.itemSize; k++) values.push(a.getComponent(v, k));
    }
    const key = values.map((x) => Math.round(x * 1e5)).join();
    let i = seen.get(key);
    if (i === undefined) {
      seen.set(key, (i = from.length));
      from.push(v);
    }
    slot[v] = i;
  }
  return from.length === count ? piece : remade(piece, from, piece.index.map((v) => slot[v]!));
}
