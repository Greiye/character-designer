/** Takes the character off the renderer: every surface as plain triangles in the bind pose, with the bones that carry them. */
import * as THREE from 'three';
import type { ExportRig } from './skeleton';

/** One surface with one material. Vertex data is in the file's space. */
export interface Piece {
  name: string;
  mesh: THREE.Mesh;
  material: THREE.Material;
  /** Which sides showed, before baking changes the material. */
  side: THREE.Side;
  /** What the material's shader reads; positions in it are the renderer's own. */
  geometry: THREE.BufferGeometry;
  position: Float32Array;
  normal: Float32Array;
  joints: Uint16Array;
  weights: Float32Array;
  index: Uint32Array;
  /** Texture coordinates in the file, once its texture is laid out. */
  uv: Float32Array | null;
  /** The mesh's own vertex behind each one, where they were split up. */
  source?: ArrayLike<number>;
  /** Where the vertices go per expression, for those that move any. */
  states: Map<string, Float32Array>;
}

export const materialsOf = (mesh: THREE.Mesh): THREE.Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);

const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));

/** Meshes that end up in the file: not the ink lines, and not what is held. */
export function meshesUnder(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (o !== root && o.name.startsWith('prop:')) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && shown(mesh) && o.userData.pick !== false && mesh.geometry.getAttribute('position')?.count) out.push(mesh);
    o.children.forEach(visit);
  };
  visit(root);
  return out;
}

/** Copies the geometry, so that later expressions don't change it. */
function copy(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, (a as THREE.BufferAttribute).clone());
  return g;
}

/** Where a mesh's vertices are now, with its expression and bones applied. */
export function placed(mesh: THREE.Mesh, toFile: THREE.Matrix4, withNormals: boolean): { position: Float32Array; normal: Float32Array | null } {
  const source = mesh.geometry;
  const from = source.getAttribute('position');
  const lit = withNormals ? source.getAttribute('normal') : undefined;
  const position = new Float32Array(from.count * 3);
  const normal = lit ? new Float32Array(from.count * 3) : null;
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  const matrices = skinned
    ? skinned.skeleton.bones.map((b, i) => toFile.clone().multiply(b.matrixWorld).multiply(skinned.skeleton.boneInverses[i]!).multiply(skinned.bindMatrix))
    : [toFile.clone().multiply(mesh.matrixWorld)];
  const turns = matrices.map((m) => new THREE.Matrix3().getNormalMatrix(m));
  const [index, weight] = [source.getAttribute('skinIndex'), source.getAttribute('skinWeight')];
  const morphs = (source.morphAttributes.position ?? []).map((a, i) => [a, mesh.morphTargetInfluences?.[i] ?? 0] as const).filter(([, k]) => k);
  const [p, n, at, sum] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < from.count; i++) {
    p.fromBufferAttribute(from, i);
    const rest = p.clone();
    for (const [a, k] of morphs) {
      if (!source.morphTargetsRelative) at.fromBufferAttribute(a, i).sub(rest);
      else at.fromBufferAttribute(a, i);
      p.addScaledVector(at, k);
    }
    if (lit) n.fromBufferAttribute(lit, i);
    if (!skinned) {
      p.applyMatrix4(matrices[0]!).toArray(position, i * 3);
      if (normal) n.applyMatrix3(turns[0]!).normalize().toArray(normal, i * 3);
      continue;
    }
    sum.set(0, 0, 0);
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      if (w) sum.addScaledVector(at.copy(p).applyMatrix4(matrices[index.getComponent(i, k)]!), w), (total += w);
    }
    sum.divideScalar(total || 1).toArray(position, i * 3);
    if (!normal) continue;
    sum.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      if (w) sum.addScaledVector(at.copy(n).applyMatrix3(turns[index.getComponent(i, k)]!), w);
    }
    sum.normalize().toArray(normal, i * 3);
  }
  return { position, normal };
}

/** Bones and their shares, up to four per vertex. Without a rig (a prop) there are none. */
function carriers(mesh: THREE.Mesh, count: number, rig: ExportRig | null): Pick<Piece, 'joints' | 'weights'> {
  const joints = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
  if (!rig || !skinned) {
    const on = rig?.indexOf(mesh) ?? 0;
    for (let i = 0; i < count; i++) (joints[i * 4] = on), (weights[i * 4] = 1);
    return { joints, weights };
  }
  const to = skinned.skeleton.bones.map((b) => rig.indexOf(b));
  const [index, weight] = [mesh.geometry.getAttribute('skinIndex'), mesh.geometry.getAttribute('skinWeight')];
  for (let i = 0; i < count; i++) {
    let total = 0;
    for (let k = 0; k < 4; k++) total += weight.getComponent(i, k);
    for (let k = 0; k < 4; k++) {
      const w = total ? weight.getComponent(i, k) / total : k ? 0 : 1;
      if (!w) continue;
      // Bones that became one in the file share a place.
      const bone = to[index.getComponent(i, k)]!;
      let at = 0;
      while (weights[i * 4 + at] && joints[i * 4 + at] !== bone) at++;
      joints[i * 4 + at] = bone;
      weights[i * 4 + at]! += w;
    }
  }
  return { joints, weights };
}

/** The surfaces of a mesh, one per material. */
export function piecesOf(mesh: THREE.Mesh, rig: ExportRig | null, toFile: THREE.Matrix4): Piece[] {
  const { geometry } = mesh;
  const count = geometry.getAttribute('position').count;
  const { position, normal } = placed(mesh, toFile, true);
  const all = geometry.index ? geometry.index.array : Uint32Array.from({ length: count }, (_, i) => i);
  const { start, count: length } = geometry.drawRange;
  const materials = materialsOf(mesh);
  const ranges = Array.isArray(mesh.material) && geometry.groups.length ? geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
  const mirrored = !(mesh as THREE.SkinnedMesh).isSkinnedMesh && mesh.matrixWorld.determinant() < 0;
  return ranges.flatMap((range) => {
    const material = materials[range.materialIndex ?? 0];
    if (!material || !material.visible) return [];
    const inside = material.side === THREE.BackSide;
    const index: number[] = [];
    const end = Math.min(all.length, start + length, range.start + range.count);
    for (let i = Math.max(start, range.start); i + 2 < end; i += 3) {
      const [a, b, c] = [all[i]!, all[i + 1]!, all[i + 2]!];
      if (mirrored !== inside) index.push(a, c, b);
      else index.push(a, b, c);
    }
    if (!index.length) return [];
    let piece: Piece = {
      name: mesh.name || mesh.parent?.name || 'part', mesh, material, side: material.side, geometry: copy(geometry), position,
      normal: normal ? normal.slice() : new Float32Array(position.length), ...carriers(mesh, count, rig),
      index: Uint32Array.from(index), uv: null, states: new Map(),
    };
    if (inside) piece.normal.forEach((v, i) => (piece.normal[i] = -v));
    if (!normal || (material as THREE.MeshLambertMaterial).flatShading) piece = faceted(piece);
    return [piece];
  });
}

const picked = <T extends Float32Array | Uint16Array>(a: T, from: ArrayLike<number>, size: number): T => {
  const out = new (a.constructor as new (n: number) => T)(from.length * size);
  for (let i = 0; i < from.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = a[from[i]! * size + k]!;
  return out;
};

/** The same surface made of other vertices: `from` says which old one each new one copies. */
export function remade(piece: Piece, from: ArrayLike<number>, index: ArrayLike<number>): Piece {
  const geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(piece.geometry.attributes) as [string, THREE.BufferAttribute][]) {
    const array = new (a.array.constructor as Float32ArrayConstructor)(from.length * a.itemSize);
    for (let i = 0; i < from.length; i++) for (let k = 0; k < a.itemSize; k++) array[i * a.itemSize + k] = a.array[from[i]! * a.itemSize + k]!;
    geometry.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  return {
    ...piece, geometry,
    position: picked(piece.position, from, 3), normal: picked(piece.normal, from, 3), joints: picked(piece.joints, from, 4), weights: picked(piece.weights, from, 4),
    index: Uint32Array.from(index), uv: piece.uv && picked(piece.uv, from, 2),
    states: new Map([...piece.states].map(([name, p]) => [name, picked(p, from, 3)])),
  };
}

/** Three vertices of its own for every triangle. */
export const exploded = (piece: Piece): Piece => remade(piece, piece.index, piece.index.map((_, i) => i));

/** Exploded, with every triangle's own direction: how faceted looks are lit. */
export function faceted(piece: Piece): Piece {
  const out: Piece = { ...exploded(piece), source: piece.index };
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < out.position.length; i += 9) {
    a.fromArray(out.position, i);
    b.fromArray(out.position, i + 3).sub(a);
    c.fromArray(out.position, i + 6).sub(a);
    b.cross(c).normalize();
    for (let k = 0; k < 3; k++) b.toArray(out.normal, i + k * 3);
  }
  return out;
}

/** Only the triangles that pass, with only the vertices they use. */
export function part(piece: Piece, keep: (triangle: number) => boolean): Piece | null {
  const slot = new Map<number, number>();
  const index: number[] = [];
  for (let t = 0; t < piece.index.length / 3; t++) {
    if (!keep(t)) continue;
    for (let k = 0; k < 3; k++) {
      const v = piece.index[t * 3 + k]!;
      let n = slot.get(v);
      if (n === undefined) slot.set(v, (n = slot.size));
      index.push(n);
    }
  }
  return index.length ? remade(piece, [...slot.keys()], index) : null;
}

/** Two sets of vertices with the same material as one surface. */
export function joined(a: Piece, b: Piece): Piece {
  const both = <T extends Float32Array | Uint16Array | Uint32Array>(x: T, y: T): T => {
    const out = new (x.constructor as new (n: number) => T)(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  const n = a.position.length / 3;
  const geometry = new THREE.BufferGeometry();
  for (const [name, x] of Object.entries(a.geometry.attributes) as [string, THREE.BufferAttribute][]) {
    const y = b.geometry.getAttribute(name) as THREE.BufferAttribute;
    geometry.setAttribute(name, new THREE.BufferAttribute(both(x.array as Float32Array, y.array as Float32Array), x.itemSize, x.normalized));
  }
  const names = new Set([...a.states.keys(), ...b.states.keys()]);
  return {
    ...a, geometry,
    position: both(a.position, b.position), normal: both(a.normal, b.normal), joints: both(a.joints, b.joints), weights: both(a.weights, b.weights),
    index: both(a.index, b.index.map((v) => v + n)), uv: a.uv && b.uv && both(a.uv, b.uv),
    states: new Map([...names].map((name) => [name, both(a.states.get(name) ?? a.position, b.states.get(name) ?? b.position)])),
  };
}

/**
 * Faces that are redrawn per expression, not bent: a set of triangles for
 * each, all in the mesh, with the ones that don't show kept inside the head.
 * Turning an expression on swaps its set with the resting one.
 *
 * `base` is the resting face; `gone` says per expression which of its
 * triangles go, `extras` what comes instead, and in which expressions.
 */
export function swapped(base: Piece, gone: ReadonlyMap<string, ReadonlySet<number>>, extras: readonly { piece: Piece; names: readonly string[] }[], middle: THREE.Vector3): Piece {
  /** Not all the way, so that two expressions at once still hide the resting face. */
  const inside = (p: Float32Array) => p.map((v, i) => v + (middle.getComponent(i % 3) - v) * 0.4);
  let out = exploded(base);
  const rest = out.position;
  const hidden = inside(rest);
  for (const [name, triangles] of gone) {
    const to = rest.slice();
    for (const t of triangles) to.set(hidden.subarray(t * 9, t * 9 + 9), t * 9);
    out.states.set(name, to);
  }
  for (const { piece, names } of extras) {
    const own = exploded(piece);
    out = joined(out, { ...own, position: inside(own.position), states: new Map(names.map((name) => [name, own.position])) });
  }
  return out;
}
