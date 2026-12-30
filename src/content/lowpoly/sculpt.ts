/**
 * Collects a character's triangles into one skinned mesh. Parts add shapes
 * (lofts, ribbons, lumps, or whole three.js objects); each corner knows its
 * bones, its swatch and its trim tile, so everything shares one material and
 * one draw call. Points are centimeters in the bind pose.
 */
import * as THREE from 'three';
import { springData, type SpringJointData, type SpringParams } from '../../renderers/three/springs';
import { ColorAtlas, FULL_TONE, tileIndex, tileSize, type TileName } from './atlas';

export type Vec3 = [number, number, number];
export type Weights = readonly (readonly [bone: string, weight: number])[];

export interface Paint {
  /** Tint channel, or a fixed color. */
  tint?: string;
  color?: string;
  /** Multiplier on the color, 0..1. */
  shade?: number;
  tile?: TileName;
}

export interface Corner {
  p: Vec3;
  w: Weights;
  /** Centimeters around and along the piece, for the trim tile. Without it the tile is projected from the side the triangle faces. */
  uv?: [number, number];
}

/** A spring bone added for hair or something that dangles. */
export interface Joint {
  name: string;
  parent: string;
  at: Vec3;
  spring: SpringJointData;
}

/** How much a piece's top is lighter than its bottom in the gradient style. */
const GRADIENT = 0.34;

const swap = (bone: string) => (bone.startsWith('left') ? `right${bone.slice(4)}` : bone.startsWith('right') ? `left${bone.slice(5)}` : bone);
export const sub = (a: ArrayLike<number>, b: ArrayLike<number>): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const along = (a: ArrayLike<number>, d: Vec3, k: number): Vec3 => [a[0]! + d[0] * k, a[1]! + d[1] * k, a[2]! + d[2] * k];
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class Sculpt {
  readonly position: number[] = [];
  readonly weights: Weights[] = [];
  readonly joints: Joint[] = [];
  /** Colors in use, and which one each corner has. */
  readonly swatches: { tint?: string; color?: string }[] = [];
  readonly swatch: number[] = [];
  private readonly trim: number[] = [];
  private readonly tile: number[] = [];
  /** Tone in the flat and the gradient style. */
  private readonly tone: number[] = [];
  private readonly soft: number[] = [];
  private mirrored = false;
  private depth = 0;

  get corners(): number {
    return this.weights.length;
  }

  /** Shapes drawn inside get one gradient, dark at the bottom and light at the top. */
  piece(draw: () => void): this {
    const from = this.corners;
    this.depth++;
    draw();
    this.depth--;
    if (this.depth) return this;
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = from; i < this.corners; i++) {
      lo = Math.min(lo, this.position[i * 3 + 1]!);
      hi = Math.max(hi, this.position[i * 3 + 1]!);
    }
    for (let i = from; i < this.corners; i++) {
      const k = hi - lo < 0.5 ? 0.5 : (this.position[i * 3 + 1]! - lo) / (hi - lo);
      this.soft[i] = this.tone[i]! + GRADIENT * (k - 0.62) * Math.min(1, (hi - lo) / 12);
    }
    return this;
  }

  /** Draws on the character's left (+x) and again mirrored on the right. */
  both(draw: () => void): this {
    this.piece(draw);
    this.mirrored = !this.mirrored;
    this.piece(draw);
    this.mirrored = !this.mirrored;
    return this;
  }

  /** Name of a bone or joint on the side being drawn. */
  joint(name: string, parent: string, at: Vec3, tail: Vec3, params: SpringParams): string {
    const m = this.mirrored;
    const flip = (v: Vec3): Vec3 => (m ? [-v[0], v[1], v[2]] : v);
    const axis = sub(flip(tail), flip(at));
    const side = m ? `${name}R` : name;
    // Joints hang from bones by side; a chain's own joints already carry theirs.
    const above = m && this.joints.some((j) => j.name === `${parent}R`) ? `${parent}R` : m ? swap(parent) : parent;
    this.joints.push({ name: side, parent: above, at: flip(at), spring: springData(Math.hypot(...axis) / 100, { ...params, axis: unit(axis) }) });
    return name;
  }

  tri(paint: Paint, a: Corner, b: Corner, c: Corner): void {
    const key = this.swatches.findIndex((s) => s.tint === paint.tint && s.color === paint.color);
    const swatch = key < 0 ? this.swatches.push({ tint: paint.tint, color: paint.color }) - 1 : key;
    const tile = paint.tile ?? (paint.tint === 'skin' ? 'skin' : 'plain');
    const [number, size] = [tileIndex(tile), tileSize(tile)];
    const n = cross(sub(b.p, a.p), sub(c.p, a.p)).map(Math.abs) as Vec3;
    const flat = (p: Vec3): [number, number] => (n[1] > n[0] && n[1] > n[2] ? [p[0], p[2]] : n[0] > n[2] ? [p[2], p[1]] : [p[0], p[1]]);
    const m = this.mirrored;
    for (const { p, w, uv } of m ? [a, c, b] : [a, b, c]) {
      this.position.push(m ? -p[0] : p[0], p[1], p[2]);
      this.weights.push(m ? w.map(([bone, k]) => [this.joints.some((j) => j.name === `${bone}R`) ? `${bone}R` : swap(bone), k] as const) : w);
      this.swatch.push(swatch);
      const at = uv ?? flat(p);
      this.trim.push(at[0] / size, at[1] / size);
      this.tile.push(number);
      const tone = FULL_TONE * (paint.shade ?? 1);
      this.tone.push(tone);
      this.soft.push(tone);
    }
  }

  quad(paint: Paint, a: Corner, b: Corner, c: Corner, d: Corner): void {
    this.tri(paint, a, b, c);
    this.tri(paint, a, c, d);
  }

  /** Skin through rows of corners. `paint` may differ per row (the strip from row i to i + 1). */
  loft(rows: Corner[][], paint: Paint | ((row: number) => Paint), options: { closed?: boolean; start?: boolean; end?: boolean } = {}): this {
    const closed = options.closed ?? true;
    const at = typeof paint === 'function' ? paint : () => paint;
    this.piece(() => {
      for (let r = 1; r < rows.length; r++) {
        const [lo, hi] = [rows[r - 1]!, rows[r]!];
        const n = lo.length;
        for (let i = 0; i < (closed ? n : n - 1); i++) {
          const j = (i + 1) % n;
          const [a, b, c, d] = [lo[i]!, lo[j]!, hi[j]!, hi[i]!];
          if (pointed(hi)) this.tri(at(r - 1), a, b, d);
          else if (pointed(lo)) this.tri(at(r - 1), a, c, d);
          else this.quad(at(r - 1), a, b, c, d);
        }
      }
      if (options.start) this.fan(rows[0]!, at(0));
      if (options.end) this.fan(rows[rows.length - 1]!, at(rows.length - 2));
    });
    return this;
  }

  fan(ring: Corner[], paint: Paint): void {
    for (let i = 1; i < ring.length - 1; i++) this.tri(paint, bare(ring[0]!), bare(ring[i]!), bare(ring[i + 1]!));
  }

  /**
   * A solid that follows a path: hair locks, tails, fingers. `section` is its
   * outline (sideways, outward) at size 1; the last point may have size 0.
   */
  tube(path: { p: Vec3; w: Weights; size: [number, number] }[], out: Vec3, section: readonly (readonly [number, number])[], paint: Paint, caps = true): this {
    let run = 0;
    const rows = path.map(({ p, w, size }, i) => {
      const d = unit(sub(path[Math.min(path.length - 1, i + 1)]!.p, path[Math.max(0, i - 1)]!.p));
      const side = unit(cross(d, out));
      const up = cross(side, d);
      if (i) run += Math.hypot(...sub(p, path[i - 1]!.p));
      return section.map(([u, v], k): Corner => ({ p: along(along(p, side, u * size[0]), up, v * size[1]), w, uv: [(k / section.length) * 9, run] }));
    });
    return this.loft(rows, paint, { start: caps, end: caps && Math.max(...path[path.length - 1]!.size) > 0 });
  }

  /**
   * Bakes a three.js object in. Its spring joints become bones; its materials
   * are read as paints (`userData.tintChannel`, `shade`, else their color).
   * `place` takes it to the bind pose, in meters.
   */
  bake(object: THREE.Object3D, bone: string, place: THREE.Matrix4, name: string, tile?: TileName): this {
    object.updateMatrixWorld(true);
    let count = 0;
    const visit = (node: THREE.Object3D, parent: string) => {
      const world = place.clone().multiply(node.matrixWorld);
      const at = (v: THREE.Vector3) => v.applyMatrix4(world).multiplyScalar(100).toArray() as Vec3;
      const spring = node.userData.spring as SpringJointData | undefined;
      let holder = parent;
      if (spring) {
        holder = `${name}${count++}`;
        const axis = new THREE.Vector3(...(spring.axis ?? [0, -1, 0])).multiplyScalar(spring.length);
        const [head, tail] = [at(new THREE.Vector3()), at(axis)];
        const scale = Math.hypot(...sub(tail, head)) / 100 / spring.length;
        this.joints.push({ name: holder, parent, at: head, spring: { ...spring, length: spring.length * scale, hitRadius: spring.hitRadius * scale, axis: unit(sub(tail, head)) } });
      }
      const { geometry, material } = node as THREE.Mesh;
      if ((node as THREE.Mesh).isMesh) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        const p = g.getAttribute('position');
        const { tintChannel, shade } = (material as THREE.Material).userData as { tintChannel?: string; shade?: number };
        const paint: Paint = { ...(tintChannel ? { tint: tintChannel, shade } : { color: `#${(material as THREE.MeshBasicMaterial).color.getHexString()}` }), tile };
        this.piece(() => {
          for (let i = 0; i < p.count; i += 3) {
            const [a, b, c] = [0, 1, 2].map((k): Corner => ({ p: at(new THREE.Vector3().fromBufferAttribute(p, i + k)), w: [[holder, 1]] }));
            this.tri(paint, a!, b!, c!);
          }
        });
      }
      for (const child of node.children) visit(child, holder);
    };
    visit(object, bone);
    return this;
  }

  /** The mesh data, for a skeleton with these bones. Colors come with `paintSwatches`. */
  geometry(bones: readonly string[]): THREE.BufferGeometry {
    const n = this.corners;
    const index = new Uint16Array(n * 4);
    const weight = new Float32Array(n * 4);
    const slot = new Map(bones.map((b, i) => [b, i]));
    this.weights.forEach((list, i) => {
      const top = list.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = top.reduce((sum, [, w]) => sum + w, 0) || 1;
      top.forEach(([bone, w], k) => {
        const at = slot.get(bone);
        if (at === undefined) throw new Error(`No bone "${bone}"`);
        index[i * 4 + k] = at;
        weight[i * 4 + k] = w / total;
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(this.position, (v) => v / 100), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('uv1', new THREE.BufferAttribute(Float32Array.from(this.trim), 2));
    g.setAttribute('look', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? this.tile[i >> 1]! : 0)), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    g.computeVertexNormals();
    return g;
  }

  /** Writes every corner's color into a `color` attribute, for materials without the atlas. `hexes` has one per entry of `swatches`. */
  colorCorners(geometry: THREE.BufferGeometry, hexes: readonly string[]): void {
    const colors = hexes.map((hex) => new THREE.Color(hex).convertLinearToSRGB());
    const c = new THREE.Color();
    const array = new Float32Array(this.corners * 3);
    for (let i = 0; i < this.corners; i++) {
      const tone = this.soft[i]! / FULL_TONE;
      c.copy(colors[this.swatch[i]!]!).multiplyScalar(tone).convertSRGBToLinear().toArray(array, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(array, 3));
  }

  /** Points every corner at its swatch. `cells` has one per entry of `swatches`; `first` is where these corners start in the mesh. */
  paintSwatches(geometry: THREE.BufferGeometry, cells: readonly number[], first = 0): void {
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    const look = geometry.getAttribute('look') as THREE.BufferAttribute;
    for (let i = 0; i < this.corners; i++) {
      const cell = cells[this.swatch[i]!]!;
      uv.setXY(first + i, ...ColorAtlas.uv(cell, this.soft[i]!));
      look.setX(first + i, ColorAtlas.uv(cell, this.tone[i]!)[1]);
    }
    uv.needsUpdate = look.needsUpdate = true;
  }
}

const bare = ({ p, w }: Corner): Corner => ({ p, w });
const pointed = (ring: Corner[]) => ring.every(({ p }) => Math.hypot(...sub(p, ring[0]!.p)) < 1e-6);
