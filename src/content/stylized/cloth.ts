import * as THREE from 'three';
import { softLimit, type Grip } from '../../renderers/three/grab';

/**
 * Spring cloth for the stylized look.
 *
 * Every garment hangs on a coarse sheet of base vertices (3 to 4 cm apart).
 * Here that sheet is a net of point masses and springs: each point is pulled
 * back to where the skeleton puts it, softly where the garment is loose, and
 * keeps its distance to its neighbors. How far it moved goes back to the fine
 * mesh, which carries the baked folds. Points can't sink into the body and
 * can't leave it by more than their slack.
 */
export interface SheetPoint {
  /** How far the point may swing from its posed place, in metres. 0 pins it. */
  slack: number;
  /** How far it may move in, toward the body. */
  inward: number;
  /** 0 to 1: how freely fingers can pull it, less where armor lies on it (default 1). */
  give?: number;
}

export interface LegCapsule {
  from: string;
  to: string;
  r0: number;
  r1: number;
}

interface Pinched {
  /** The points under the fingers, with weights that add up to 1. */
  near: readonly (readonly [point: number, weight: number])[];
  /** Everything drawn along, with how much. */
  points: [point: number, share: number][];
  /** Furthest it can be pulled, in metres. */
  reach: number;
  /** Where the fingers are, in world space. */
  to: THREE.Vector3 | null;
  /** Where they took hold, and from there to the points, in world and frame space. */
  from: THREE.Vector3;
  bias: THREE.Vector3 | null;
}

const STEP = 1 / 60;
const MAX_LAG = 0.1;
const ITERATIONS = 4;
const GRAVITY = 9.8 * STEP * STEP;

export class ClothSheet {
  /** Movement of each base vertex in the bind pose, by base vertex id. */
  readonly delta: Float32Array;
  private readonly rest: Float32Array;
  private readonly restNormal: Float32Array;
  private readonly target: Float32Array;
  private readonly normal: Float32Array;
  /** Blended rotation per point, bind space to frame space. */
  private readonly turn: Float32Array;
  private readonly cur: Float32Array;
  private readonly prev: Float32Array;
  private readonly shown: Float32Array;
  private readonly edges: Uint16Array;
  private readonly length: Float32Array;
  private readonly room: Float32Array;
  /** Room beyond its slack that a pulled point has, in metres. Fades once let go. */
  private readonly extra: Float32Array;
  private readonly at: Map<number, number>;
  private pinch: Pinched | null = null;
  private readonly matrices: THREE.Matrix4[];
  private readonly capsules: { a: THREE.Vector3; b: THREE.Vector3; def: LegCapsule }[];
  /** Movement of the body under the sheet in the bind pose, by base vertex id. The sheet hangs on the moved body. */
  under: Float32Array | null = null;
  /** Scales every point's slack. */
  looseness = 1;
  /** Acceleration from wind in world space, in g. */
  readonly wind = new THREE.Vector3();
  private time = 0;
  private accumulator = 0;
  private fresh = true;

  constructor(
    private readonly verts: Uint16Array,
    triangles: Uint16Array,
    private readonly points: SheetPoint[],
    private readonly skin: { index: ArrayLike<number>; weight: ArrayLike<number> },
    private readonly skeleton: THREE.Skeleton,
    count: number,
    legs: LegCapsule[] = [],
  ) {
    const n = verts.length;
    const make = (k = 3) => new Float32Array(n * k);
    this.delta = new Float32Array(count * 3);
    [this.rest, this.restNormal, this.target, this.normal, this.cur, this.prev, this.shown] = [make(), make(), make(), make(), make(), make(), make()];
    this.turn = make(9);
    this.extra = make(1);
    const at = (this.at = new Map(Array.from(verts, (v, i) => [v, i] as const)));
    const seen = new Set<number>();
    const edges: number[] = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const tri = [at.get(triangles[t]!), at.get(triangles[t + 1]!), at.get(triangles[t + 2]!)];
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        if (a === undefined || b === undefined) continue;
        const key = Math.min(a, b) * n + Math.max(a, b);
        if (seen.has(key) || (!points[a]!.slack && !points[b]!.slack)) continue;
        seen.add(key);
        edges.push(a, b);
      }
    }
    this.edges = new Uint16Array(edges);
    this.length = new Float32Array(edges.length / 2);
    this.matrices = skeleton.bones.map(() => new THREE.Matrix4());
    this.capsules = legs.map((def) => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), def }));
    this.room = make(Math.max(1, legs.length)).fill(Infinity);
  }

  /** New body shape: where the points rest in the bind pose. */
  setRest(positions: Float32Array, normals: Float32Array): void {
    for (let i = 0; i < this.verts.length; i++) {
      const v = this.verts[i]! * 3;
      for (let k = 0; k < 3; k++) {
        this.rest[i * 3 + k] = positions[v + k]!;
        this.restNormal[i * 3 + k] = normals[v + k]!;
      }
    }
    const r = this.rest;
    for (let e = 0; e < this.length.length; e++) {
      const a = this.edges[e * 2]! * 3;
      const b = this.edges[e * 2 + 1]! * 3;
      this.length[e] = Math.hypot(r[a]! - r[b]!, r[a + 1]! - r[b + 1]!, r[a + 2]! - r[b + 2]!);
    }
    this.fresh = true;
  }

  /** Drops all motion: the garment sits where the skeleton puts it. */
  reset(): void {
    this.fresh = true;
  }

  /**
   * A pinch of cloth around some base vertices (with weights). Nothing moves
   * until it is pulled. Null where the cloth is held down.
   */
  grab(spot: readonly (readonly [vertex: number, weight: number])[], from: THREE.Vector3): Grip | null {
    const near = spot.flatMap(([v, w]) => (this.at.has(v) && w > 0 ? [[this.at.get(v)!, w] as const] : []));
    const total = near.reduce((sum, [, w]) => sum + w, 0);
    if (!total) return null;
    const c = [0, 0, 0];
    let slack = 0;
    let give = 0;
    for (const [i, w] of near) {
      const k = w / total;
      for (let a = 0; a < 3; a++) c[a] = c[a]! + this.rest[i * 3 + a]! * k;
      slack += this.points[i]!.slack * this.looseness * k;
      give += (this.points[i]!.give ?? 1) * k;
    }
    if (give < 0.3) return null;
    const radius = 0.13 + 0.2 * slack;
    const points: Pinched['points'] = [];
    for (let i = 0; i < this.points.length; i++) {
      const d2 = ((this.rest[i * 3]! - c[0]!) ** 2 + (this.rest[i * 3 + 1]! - c[1]!) ** 2 + (this.rest[i * 3 + 2]! - c[2]!) ** 2) / radius ** 2;
      if (d2 < 1) points.push([i, (1 - d2) ** 2 * (this.points[i]!.give ?? 1)]);
    }
    const pinch: Pinched = { near: near.map(([i, w]) => [i, w / total] as const), points, reach: 0.12 + 0.6 * slack, from: from.clone(), to: null, bias: null };
    const release = () => {
      if (this.pinch === pinch) this.pinch = null;
    };
    let held = true;
    return {
      pull: (point) => {
        if (!held) return;
        this.pinch = pinch;
        (pinch.to ??= new THREE.Vector3()).copy(point);
      },
      release: () => {
        held = false;
        release();
      },
      step: () => held,
      end: () => {
        held = false;
        release();
      },
    };
  }

  /** Draws the pinched points toward the pointer. */
  private tug(scale: number, toFrame: THREE.Matrix4): void {
    if (!this.pinch?.to) return;
    const { near, points, reach, from, to } = this.pinch;
    const { cur, target } = this;
    const middle = (p: Float32Array) => near.reduce((v, [i, w]) => {
      for (let a = 0; a < 3; a++) v.setComponent(a, v.getComponent(a) + p[i * 3 + a]! * w);
      return v;
    }, new THREE.Vector3());
    this.pinch.bias ??= middle(cur).sub(from.clone().applyMatrix4(toFrame));
    const by = to.clone().applyMatrix4(toFrame).add(this.pinch.bias).sub(middle(target));
    softLimit(by, reach * scale);
    for (const [i, k] of points) {
      this.extra[i] = Math.max(this.extra[i]!, reach * k);
      for (let a = 0; a < 3; a++) {
        const j = i * 3 + a;
        cur[j] = cur[j]! + (target[j]! + by.getComponent(a) * k - cur[j]!) * 0.6 * k;
      }
    }
  }

  private slackOf(i: number): number {
    return this.points[i]!.slack * this.looseness + this.extra[i]!;
  }

  /** Posed place, normal and rotation of every point, in frame space. */
  private pose(toFrame: THREE.Matrix4): void {
    const { bones, boneInverses } = this.skeleton;
    for (let b = 0; b < bones.length; b++) this.matrices[b]!.multiplyMatrices(toFrame, bones[b]!.matrixWorld).multiply(boneInverses[b]!);
    const m = new Float64Array(12);
    for (let i = 0; i < this.verts.length; i++) {
      const v = this.verts[i]! * 4;
      m.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = this.skin.weight[v + k]! / 255;
        if (!w) continue;
        const e = this.matrices[this.skin.index[v + k]!]!.elements;
        for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r] = m[c * 3 + r]! + e[c * 4 + r]! * w;
      }
      const j = i * 3;
      let [x, y, z] = [this.rest[j]!, this.rest[j + 1]!, this.rest[j + 2]!];
      if (this.under) {
        const u = this.verts[i]! * 3;
        x += this.under[u]!;
        y += this.under[u + 1]!;
        z += this.under[u + 2]!;
      }
      const [nx, ny, nz] = [this.restNormal[j]!, this.restNormal[j + 1]!, this.restNormal[j + 2]!];
      let length = 0;
      for (let r = 0; r < 3; r++) {
        this.target[j + r] = m[r]! * x + m[3 + r]! * y + m[6 + r]! * z + m[9 + r]!;
        const q = m[r]! * nx + m[3 + r]! * ny + m[6 + r]! * nz;
        this.normal[j + r] = q;
        length += q * q;
      }
      length = Math.sqrt(length) || 1;
      for (let r = 0; r < 3; r++) this.normal[j + r] = this.normal[j + r]! / length;
      for (let c = 0; c < 9; c++) this.turn[i * 9 + c] = m[c]!;
    }
    for (const c of this.capsules) {
      const find = (name: string) => bones.find((b) => b.name === name)!;
      c.a.setFromMatrixPosition(find(c.def.from).matrixWorld).applyMatrix4(toFrame);
      c.b.setFromMatrixPosition(find(c.def.to).matrixWorld).applyMatrix4(toFrame);
    }
  }

  /**
   * Advances by `dt` seconds with inertia measured in `toFrame`'s space
   * (world to frame). Returns how far the shown shape changed, in metres.
   */
  update(dt: number, toFrame: THREE.Matrix4): number {
    this.pose(toFrame);
    const scale = Math.hypot(this.turn[0]!, this.turn[1]!, this.turn[2]!) || 1;
    if (this.fresh) {
      this.fresh = false;
      this.accumulator = 0;
      this.cur.set(this.target);
      this.prev.set(this.target);
      this.extra.fill(0);
      // A capsule never pushes a point that already rests that close to the leg.
      this.capsules.forEach((c, k) => {
        for (let i = 0; i < this.verts.length; i++) this.room[i * this.capsules.length + k] = Math.max(0, this.toCapsule(this.target, i, c).distance - 0.002 * scale);
      });
    } else {
      this.accumulator = Math.min(this.accumulator + dt, MAX_LAG);
      const down = new THREE.Vector3(0, -1, 0).transformDirection(toFrame);
      const gust = this.wind.length();
      const wind = this.wind.clone();
      if (gust) wind.transformDirection(toFrame).multiplyScalar(gust);
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.time += STEP;
        this.step(scale, down, wind, toFrame);
      }
    }
    return this.publish(scale);
  }

  private step(scale: number, down: THREE.Vector3, wind: THREE.Vector3, toFrame: THREE.Matrix4): void {
    const { cur, prev, target, points, turn } = this;
    for (let i = 0; i < points.length; i++) {
      this.extra[i] = this.extra[i]! < 1e-4 ? 0 : this.extra[i]! * 0.9;
      const slack = this.slackOf(i);
      const j = i * 3;
      if (!slack) {
        for (let k = 0; k < 3; k++) prev[j + k] = cur[j + k] = target[j + k]!;
        continue;
      }
      const loose = Math.min(1, (points[i]!.slack * this.looseness) / 0.12);
      const pull = 0.32 * (1 - loose) ** 2 + 0.014;
      const keep = 0.86 + 0.1 * loose;
      // Gusts travel over the cloth, so it ripples instead of leaning.
      const flutter = 0.75 + 0.6 * Math.sin(this.time * 7 + this.rest[j + 1]! * 11 + this.rest[j]! * 7);
      for (let k = 0; k < 3; k++) {
        const x = cur[j + k]!;
        // The rest shape already hangs, so only a change of "down" counts as gravity.
        const g = (down.getComponent(k) + turn[i * 9 + 3 + k]! / scale) * GRAVITY * scale * loose + wind.getComponent(k) * flutter * GRAVITY * scale * loose;
        const next = x + (x - prev[j + k]!) * keep + g;
        prev[j + k] = x;
        cur[j + k] = next + (target[j + k]! - next) * pull;
      }
    }
    for (let round = 0; round < ITERATIONS; round++) {
      this.tug(scale, toFrame);
      for (let e = 0; e < this.length.length; e++) {
        const ia = this.edges[e * 2]!;
        const ib = this.edges[e * 2 + 1]!;
        const wa = this.slackOf(ia) ? 1 : 0;
        const wb = this.slackOf(ib) ? 1 : 0;
        if (!wa && !wb) continue;
        const a = ia * 3;
        const b = ib * 3;
        const x = cur[a]! - cur[b]!, y = cur[a + 1]! - cur[b + 1]!, z = cur[a + 2]! - cur[b + 2]!;
        const l = Math.sqrt(x * x + y * y + z * z) || 1e-9;
        const want = this.length[e]! * scale;
        // Cloth resists stretching, but folds up easily.
        const s = (((l - want) / l) * (l > want ? 0.9 : 0.25)) / (wa + wb);
        cur[a] = cur[a]! - x * s * wa; cur[a + 1] = cur[a + 1]! - y * s * wa; cur[a + 2] = cur[a + 2]! - z * s * wa;
        cur[b] = cur[b]! + x * s * wb; cur[b + 1] = cur[b + 1]! + y * s * wb; cur[b + 2] = cur[b + 2]! + z * s * wb;
      }
      this.collide(scale);
    }
  }

  private collide(scale: number): void {
    const { cur, target, normal, points } = this;
    const legs = this.capsules.length;
    for (let i = 0; i < points.length; i++) {
      const { inward } = points[i]!;
      const slack = this.slackOf(i);
      if (!slack) continue;
      const j = i * 3;
      let x = cur[j]! - target[j]!, y = cur[j + 1]! - target[j + 1]!, z = cur[j + 2]! - target[j + 2]!;
      const depth = x * normal[j]! + y * normal[j + 1]! + z * normal[j + 2]! + inward * scale;
      if (depth < 0) {
        x -= normal[j]! * depth;
        y -= normal[j + 1]! * depth;
        z -= normal[j + 2]! * depth;
      }
      const far = Math.sqrt(x * x + y * y + z * z);
      const max = slack * scale;
      if (far > max) {
        x *= max / far;
        y *= max / far;
        z *= max / far;
      }
      cur[j] = target[j]! + x;
      cur[j + 1] = target[j + 1]! + y;
      cur[j + 2] = target[j + 2]! + z;
      for (let k = 0; k < legs; k++) {
        const hit = this.toCapsule(cur, i, this.capsules[k]!);
        const r = Math.min(hit.radius * scale, this.room[i * legs + k]!);
        if (hit.distance >= r || hit.distance < 1e-6) continue;
        const s = r / hit.distance;
        cur[j] = hit.x + (cur[j]! - hit.x) * s;
        cur[j + 1] = hit.y + (cur[j + 1]! - hit.y) * s;
        cur[j + 2] = hit.z + (cur[j + 2]! - hit.z) * s;
      }
    }
  }

  private readonly near = { x: 0, y: 0, z: 0, distance: 0, radius: 0 };
  private toCapsule(p: Float32Array, i: number, { a, b, def }: { a: THREE.Vector3; b: THREE.Vector3; def: LegCapsule }): ClothSheet['near'] {
    const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
    const n = this.near;
    n.x = a.x + dx * t;
    n.y = a.y + dy * t;
    n.z = a.z + dz * t;
    n.distance = Math.hypot(x - n.x, y - n.y, z - n.z);
    n.radius = def.r0 + (def.r1 - def.r0) * t;
    return n;
  }

  /** Turns the movement back into the bind pose, where the garment's own skinning will pose it again. */
  private publish(scale: number): number {
    let change = 0;
    const s2 = scale * scale;
    for (let i = 0; i < this.points.length; i++) {
      const j = i * 3;
      const x = this.cur[j]! - this.target[j]!, y = this.cur[j + 1]! - this.target[j + 1]!, z = this.cur[j + 2]! - this.target[j + 2]!;
      for (let c = 0; c < 3; c++) {
        const t = i * 9 + c * 3;
        const d = (this.turn[t]! * x + this.turn[t + 1]! * y + this.turn[t + 2]! * z) / s2;
        this.delta[this.verts[i]! * 3 + c] = d;
        change = Math.max(change, Math.abs(d - this.shown[j + c]!));
      }
    }
    return change;
  }

  /** Call when the delta has been drawn. */
  markShown(): void {
    for (let i = 0; i < this.verts.length; i++) for (let c = 0; c < 3; c++) this.shown[i * 3 + c] = this.delta[this.verts[i]! * 3 + c]!;
  }
}

/** Smooth vertex normals of an indexed mesh, quicker than three's generic version. */
export function fastNormals(position: Float32Array, index: ArrayLike<number>, out: Float32Array): void {
  out.fill(0);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3, b = index[t + 1]! * 3, c = index[t + 2]! * 3;
    const ux = position[b]! - position[a]!, uy = position[b + 1]! - position[a + 1]!, uz = position[b + 2]! - position[a + 2]!;
    const vx = position[c]! - position[a]!, vy = position[c + 1]! - position[a + 1]!, vz = position[c + 2]! - position[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    out[a] = out[a]! + x; out[a + 1] = out[a + 1]! + y; out[a + 2] = out[a + 2]! + z;
    out[b] = out[b]! + x; out[b + 1] = out[b + 1]! + y; out[b + 2] = out[b + 2]! + z;
    out[c] = out[c]! + x; out[c + 1] = out[c + 1]! + y; out[c + 2] = out[c + 2]! + z;
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.sqrt(out[i]! ** 2 + out[i + 1]! ** 2 + out[i + 2]! ** 2) || 1;
    out[i] = out[i]! / l; out[i + 1] = out[i + 1]! / l; out[i + 2] = out[i + 2]! / l;
  }
}
