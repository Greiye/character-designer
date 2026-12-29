/**
 * Builds the PSX look's meshes: textured, smooth-shaded lofts and strips with
 * bone weights. Points are centimeters in the bind pose, texture coordinates
 * are pixels of the piece's texture (y down, like the canvas it is painted on).
 */
import * as THREE from 'three';
import { springData, type SpringJointData, type SpringParams } from '../../renderers/three/springs';

export type Vec3 = [number, number, number];
export type Weights = readonly (readonly [bone: string, weight: number])[];

export interface Vertex {
  p: Vec3;
  /** Texture pixels. */
  t: [number, number];
  w: Weights;
}

export interface Joint {
  name: string;
  parent: string;
  at: Vec3;
  spring: SpringJointData;
}

const swapSide = (bone: string) => (bone.startsWith('left') ? `right${bone.slice(4)}` : bone.startsWith('right') ? `left${bone.slice(5)}` : bone);

export class PsxMesh {
  private readonly position: number[] = [];
  private readonly pixel: number[] = [];
  private readonly weights: Weights[] = [];
  private readonly index: number[] = [];
  private mirrored = false;

  /** `size` is the side of the square texture. */
  constructor(readonly size: number) {}

  get triangles(): number {
    return this.index.length / 3;
  }

  /**
   * Draws on the character's left (+x) and mirrored on the right. Both sides
   * share their pixels, unless `axis` gives a column of the texture to mirror
   * them around (the face, which has two different halves).
   */
  both(draw: (side: 1 | -1) => void, axis?: number): void {
    draw(1);
    const from = this.pixel.length;
    this.mirrored = true;
    draw(-1);
    this.mirrored = false;
    if (axis !== undefined) for (let i = from; i < this.pixel.length; i += 2) this.pixel[i] = 2 * axis - this.pixel[i]!;
  }

  private add({ p, t, w }: Vertex): number {
    const m = this.mirrored;
    this.position.push(m ? -p[0] : p[0], p[1], p[2]);
    this.pixel.push(...t);
    this.weights.push(m ? w.map(([bone, k]) => [swapSide(bone), k] as const) : w);
    return this.weights.length - 1;
  }

  private face(a: number, b: number, c: number): void {
    const at = (i: number) => new THREE.Vector3(...(this.position.slice(i * 3, i * 3 + 3) as Vec3));
    const [p, q, r] = [at(a), at(b), at(c)];
    if (q.sub(p).cross(r.sub(p)).lengthSq() < 1e-8) return; // a corner of a loft that ends in a point
    this.index.push(a, ...(this.mirrored ? [c, b] : [b, c]));
  }

  /** Skin through rows of vertices, all of the same length. Rows that go around repeat their first point at the end, with the texture's other edge. */
  loft(rows: Vertex[][]): void {
    const ids = rows.map((row) => row.map((v) => this.add(v)));
    for (let r = 1; r < ids.length; r++) {
      const [lo, hi] = [ids[r - 1]!, ids[r]!];
      for (let i = 1; i < lo.length; i++) {
        this.face(lo[i - 1]!, lo[i]!, hi[i]!);
        this.face(lo[i - 1]!, hi[i]!, hi[i - 1]!);
      }
    }
  }

  /** Closes the end of a loft. */
  cap(ring: Vertex[]): void {
    const ids = ring.map((v) => this.add(v));
    for (let i = 2; i < ids.length; i++) this.face(ids[0]!, ids[i - 1]!, ids[i]!);
  }

  geometry(bones: readonly string[]): THREE.BufferGeometry {
    const n = this.weights.length;
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    this.weights.forEach((list, i) => {
      const top = list.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = top.reduce((sum, [, w]) => sum + w, 0);
      top.forEach(([bone, w], k) => {
        const at = bones.indexOf(bone);
        if (at < 0) throw new Error(`No bone "${bone}"`);
        skinIndex[i * 4 + k] = at;
        skinWeight[i * 4 + k] = w / total;
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position.map((v) => v / 100), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.pixel.map((v, i) => (i % 2 ? 1 - v / this.size : v / this.size)), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    g.setIndex(this.index);
    g.computeVertexNormals();
    this.weld(g);
    return g;
  }

  /** Shades across texture seams: vertices in the same place get one normal, unless they face apart (both sides of a crease). */
  private weld(g: THREE.BufferGeometry): void {
    const normal = g.getAttribute('normal') as THREE.BufferAttribute;
    const places = new Map<string, number[]>();
    for (let i = 0; i < normal.count; i++) {
      const key = this.position.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 50)).join();
      places.set(key, [...(places.get(key) ?? []), i]);
    }
    const old = Array.from({ length: normal.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(normal, i));
    for (const here of places.values()) {
      for (const i of here) {
        const sum = new THREE.Vector3();
        for (const j of here) if (old[i]!.dot(old[j]!) > 0) sum.add(old[j]!);
        sum.normalize();
        normal.setXYZ(i, sum.x, sum.y, sum.z);
      }
    }
  }
}

/** A chain of spring bones through these points (centimeters); the last one is only a tail. Returns the bones' names. */
export function chain(joints: Joint[], name: string, parent: string, points: readonly Vec3[], spring: SpringParams): string[] {
  const names: string[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const at = points[i]!;
    const axis = new THREE.Vector3(...points[i + 1]!).sub(new THREE.Vector3(...at));
    const id = `${name}${i}`;
    joints.push({ name: id, parent: names[i - 1] ?? parent, at, spring: springData(axis.length() / 100, { ...spring, axis: axis.clone().normalize().toArray() }) });
    names.push(id);
  }
  return names;
}
