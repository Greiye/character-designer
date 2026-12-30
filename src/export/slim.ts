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

/** How much a difference in direction, baked shade, color or distance to a seam weighs against one in place. */
const WEIGHTS: Record<string, number> = { normal: 0.25, shade: 0.3, stitch: 0.3, color: 0.3, uv: 0.1 };
/** Surfaces with fewer triangles stay as they are. */
const ENOUGH = 300;

export type Slim = (piece: Piece, error: number) => Piece;

/** Null in browsers without WebAssembly: everything keeps its triangles then. */
export async function slimmer(): Promise<Slim | null> {
  // @ts-expect-error no types for it
  const { MeshoptSimplifier: tool } = (await import('three/examples/jsm/libs/meshopt_simplifier.module.js')) as { MeshoptSimplifier: Simplifier };
  if (!tool.supported) return null;
  await tool.ready;
  return (piece, error) => {
    const { index, position } = piece;
    if (index.length / 3 < ENOUGH) return piece;
    const count = position.length / 3;
    const sources = Object.entries(WEIGHTS).flatMap(([name, weight]) => {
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

/** Makes corners in the same place with the same data one vertex, so that a surface holds together. */
export function welded(piece: Piece): Piece {
  const names = Object.keys(piece.geometry.attributes).filter((n) => n !== 'position' && n !== 'normal');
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
