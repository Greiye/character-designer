import * as THREE from 'three';

/**
 * Soft bodies: weight that lags, swings and settles on a skinned character.
 *
 * Each one is a small closed cage of point masses, a dome standing on a base.
 * The base is pinned to a bone; the rest is pulled back to its place on that
 * bone, held together by springs, and keeps its volume, so squashing it one
 * way makes it bulge another. The render mesh never enters the simulation: it
 * reads the cage's movement, either per vertex (`bind` and `sample`) or as
 * one matrix for a bone (`affine`).
 *
 * Solved with XPBD in small substeps, so it looks the same at any frame rate.
 */
export interface SoftBodyDef {
  name: string;
  /** Bone the base is pinned to. */
  bone: string;
  /** Middle of the base in the bind pose, in metres. */
  center: THREE.Vector3Tuple;
  /** Reach from the center: sideways, up and down. */
  radii: THREE.Vector3Tuple;
  /** From the base to the top of the dome. */
  depth: number;
  /** Which way the dome points: +1 forward, -1 back. */
  facing: 1 | -1;
  /** Swings per second when let go. Higher is firmer. */
  frequency: number;
  /** 0 swings forever, 1 returns without overshooting. */
  damping: number;
  /** Furthest any point may move from its place, in metres. */
  limit: number;
}

const SIDES = 8;
/** Rings of the dome from the base up, as a share of its radii. The first is pinned. */
const RINGS = [1, 0.72, 0.4];
const PINNED = SIDES + 1;
const TOP = 1 + SIDES * RINGS.length;
const COUNT = TOP + 1;
const SUBSTEP = 1 / 480;
/** After a longer gap than this the body starts from rest. */
const MAX_GAP = 0.25;
/** A bone that jumps this far (metres) in one update was teleported. */
const TELEPORT = 0.6;
/** Pull of the springs along the cage's edges, as a frequency. */
const EDGE_RATE = 60;
const NEAREST = 6;

/** Point 0 is the middle of the base; then the rings; the last is the top. */
const ringPoint = (ring: number, side: number) => 1 + ring * SIDES + (side % SIDES);
const TRIANGLES: number[] = [];
for (let s = 0; s < SIDES; s++) {
  TRIANGLES.push(0, ringPoint(0, s + 1), ringPoint(0, s));
  for (let r = 1; r < RINGS.length; r++) {
    const [a, b, c, d] = [ringPoint(r - 1, s), ringPoint(r - 1, s + 1), ringPoint(r, s), ringPoint(r, s + 1)];
    TRIANGLES.push(a, b, c, b, d, c);
  }
  TRIANGLES.push(ringPoint(RINGS.length - 1, s), ringPoint(RINGS.length - 1, s + 1), TOP);
}
const EDGES: number[] = [];
{
  const seen = new Set<number>();
  for (let t = 0; t < TRIANGLES.length; t++) {
    const a = TRIANGLES[t]!;
    const b = TRIANGLES[t % 3 === 2 ? t - 2 : t + 1]!;
    const key = Math.min(a, b) * COUNT + Math.max(a, b);
    if (seen.has(key) || (a < PINNED && b < PINNED)) continue;
    seen.add(key);
    EDGES.push(a, b);
  }
}

/** Which cage points a vertex follows, and how much. */
export interface SoftBinding {
  points: number[];
  weights: number[];
}

export class SoftBody {
  /** 0 holds it still (armor), 1 as designed. */
  give = 1;
  /** Movement of each cage point in the bind pose, in metres. */
  readonly delta = new Float64Array(COUNT * 3);
  private readonly rest = new Float64Array(COUNT * 3);
  /** Shape to keep, as posed now. */
  private readonly edgeLength = new Float64Array(EDGES.length / 2);
  private posedVolume = 0;
  private readonly volume: number;
  private readonly cur = new Float64Array(COUNT * 3);
  private readonly velocity = new Float64Array(COUNT * 3);
  private readonly from = new Float64Array(COUNT * 3);
  private readonly to = new Float64Array(COUNT * 3);
  private readonly before = new Float64Array(COUNT * 3);
  private readonly gradient = new Float64Array(COUNT * 3);
  private readonly shown = new Float64Array(COUNT * 3);
  private readonly mean = new THREE.Vector3();
  /** Inverse spread of the moving points, for `affine`. */
  private readonly spread: THREE.Matrix3;
  private fresh = true;

  constructor(readonly def: SoftBodyDef) {
    const { center, radii, depth, facing } = def;
    const put = (i: number, r: number, angle: number) => {
      const y = Math.sin(angle) * r;
      this.rest[i * 3] = center[0] + Math.cos(angle) * r * radii[0];
      this.rest[i * 3 + 1] = center[1] + y * (y > 0 ? radii[1] : radii[2]);
      this.rest[i * 3 + 2] = center[2] + facing * depth * Math.sqrt(1 - r * r);
    };
    RINGS.forEach((r, ring) => {
      for (let s = 0; s < SIDES; s++) put(ringPoint(ring, s), r, (s / SIDES) * Math.PI * 2);
    });
    put(TOP, 0, 0);
    this.rest.set(center, 0);

    const { rest } = this;
    this.volume = volumeOf(rest);

    const free = COUNT - PINNED;
    for (let i = PINNED; i < COUNT; i++) this.mean.add(new THREE.Vector3().fromArray(rest, i * 3));
    this.mean.divideScalar(free);
    const s = new Array<number>(9).fill(0);
    for (let i = PINNED; i < COUNT; i++) {
      const d = new THREE.Vector3().fromArray(rest, i * 3).sub(this.mean).toArray();
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s[r * 3 + c]! += d[r]! * d[c]!;
    }
    this.spread = new THREE.Matrix3().fromArray(s).invert();
  }

  private measure(p: Float64Array): void {
    for (let e = 0; e < this.edgeLength.length; e++) {
      const [a, b] = [EDGES[e * 2]! * 3, EDGES[e * 2 + 1]! * 3];
      this.edgeLength[e] = Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!);
    }
    this.posedVolume = volumeOf(p);
  }

  /** Starts from rest at the next update. */
  reset(): void {
    this.fresh = true;
  }

  /**
   * Advances by `dt` seconds. `pose` takes the bind pose to the space inertia
   * is measured in, `down` is gravity's direction there. `softness` is 1 as
   * designed. Returns true while there is movement to see.
   */
  update(dt: number, pose: THREE.Matrix4, down: THREE.Vector3, softness = 1): boolean {
    const m = pose.elements;
    const { rest, cur, from, to, velocity } = this;
    from.set(to);
    for (let i = 0; i < COUNT * 3; i += 3) {
      for (let k = 0; k < 3; k++) to[i + k] = m[k]! * rest[i]! + m[4 + k]! * rest[i + 1]! + m[8 + k]! * rest[i + 2]! + m[12 + k]!;
    }
    const scale = Math.hypot(m[0]!, m[1]!, m[2]!) || 1;
    const loose = softness * this.give;
    const jump = Math.hypot(to[0]! - from[0]!, to[1]! - from[1]!, to[2]! - from[2]!);
    if (this.fresh || loose <= 0 || dt > MAX_GAP || jump > TELEPORT * scale) {
      this.fresh = false;
      cur.set(to);
      from.set(to);
      velocity.fill(0);
    } else if (dt > 0) {
      const steps = Math.ceil(dt / SUBSTEP);
      const h = dt / steps;
      // The rest shape already hangs, so only a change of "down" counts as gravity.
      const tall = Math.hypot(m[4]!, m[5]!, m[6]!) || 1;
      const g = [0, 1, 2].map((k) => (down.getComponent(k) + m[4 + k]! / tall) * 9.8 * scale);
      // Width and height can be scaled apart, so the shape to keep is the posed one.
      this.measure(to);
      for (let s = 1; s <= steps; s++) this.step(h, dt, s / steps, g, scale, loose);
    }
    return this.publish(pose);
  }

  private step(h: number, dt: number, at: number, g: number[], scale: number, loose: number): void {
    const { cur, velocity, from, to, before, gradient, def } = this;
    before.set(cur);
    const rate = (2 * Math.PI * def.frequency) ** 2 / loose;
    const keep = Math.exp(-2 * def.damping * Math.sqrt(rate) * h);
    const limit = def.limit * loose * scale;
    for (let i = 0; i < COUNT * 3; i++) {
      const place = from[i]! + (to[i]! - from[i]!) * at;
      if (i < PINNED * 3) {
        cur[i] = place;
        continue;
      }
      // Drag works against the body it hangs on, not against the world: running straight on leaves no lag.
      const carried = (to[i]! - from[i]!) / dt;
      cur[i] = cur[i]! + (carried + (velocity[i]! - carried) * keep + g[i % 3]! * h) * h;
    }

    // Springs between neighbors.
    const give = 1 / (EDGE_RATE * EDGE_RATE * h * h);
    for (let e = 0; e < this.edgeLength.length; e++) {
      const [ia, ib] = [EDGES[e * 2]!, EDGES[e * 2 + 1]!];
      const [wa, wb] = [ia < PINNED ? 0 : 1, ib < PINNED ? 0 : 1];
      const [a, b] = [ia * 3, ib * 3];
      const x = cur[a]! - cur[b]!, y = cur[a + 1]! - cur[b + 1]!, z = cur[a + 2]! - cur[b + 2]!;
      const l = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const s = (l - this.edgeLength[e]!) / l / (wa + wb + give);
      cur[a]! -= x * s * wa; cur[a + 1]! -= y * s * wa; cur[a + 2]! -= z * s * wa;
      cur[b]! += x * s * wb; cur[b + 1]! += y * s * wb; cur[b + 2]! += z * s * wb;
    }

    // Volume: every point moves along the surface around it.
    gradient.fill(0);
    for (let t = 0; t < TRIANGLES.length; t += 3) {
      const [a, b, c] = [TRIANGLES[t]! * 3, TRIANGLES[t + 1]! * 3, TRIANGLES[t + 2]! * 3];
      addCross(gradient, a, cur, b, c);
      addCross(gradient, b, cur, c, a);
      addCross(gradient, c, cur, a, b);
    }
    let total = 0;
    for (let i = PINNED * 3; i < COUNT * 3; i++) total += gradient[i]! * gradient[i]!;
    const push = (volumeOf(cur) - this.posedVolume) / (total || 1);
    for (let i = PINNED * 3; i < COUNT * 3; i++) cur[i]! -= gradient[i]! * push;

    // Back to its place, harder the further out, and never past the limit.
    for (let i = PINNED * 3; i < COUNT * 3; i += 3) {
      const u = [0, 0, 0];
      for (let k = 0; k < 3; k++) u[k] = cur[i + k]! - (from[i + k]! + (to[i + k]! - from[i + k]!) * at);
      const far = Math.hypot(u[0]!, u[1]!, u[2]!);
      const firm = rate * (1 + 3 * Math.min(1, far / limit) ** 2) * h * h;
      const left = Math.min(1 / (1 + firm), limit / (far || 1e-9));
      for (let k = 0; k < 3; k++) {
        cur[i + k]! -= u[k]! * (1 - left);
        velocity[i + k] = (cur[i + k]! - before[i + k]!) / h;
      }
    }
  }

  /** Turns the movement back into the bind pose, where skinning will pose it again. */
  private publish(pose: THREE.Matrix4): boolean {
    const back = new THREE.Matrix3().setFromMatrix4(pose).invert();
    const u = new THREE.Vector3();
    let change = 0;
    for (let i = PINNED * 3; i < COUNT * 3; i += 3) {
      u.set(this.cur[i]! - this.to[i]!, this.cur[i + 1]! - this.to[i + 1]!, this.cur[i + 2]! - this.to[i + 2]!).applyMatrix3(back);
      u.toArray(this.delta, i);
      for (let k = 0; k < 3; k++) change = Math.max(change, Math.abs(this.delta[i + k]! - this.shown[i + k]!));
    }
    if (change < 1e-4) return false; // too little to see
    this.shown.set(this.delta);
    return true;
  }

  /** The cage points around a place in the bind pose. */
  bind(x: number, y: number, z: number): SoftBinding {
    const { rest, def } = this;
    const near = Array.from({ length: COUNT }, (_, i) => {
      const dx = (x - rest[i * 3]!) / def.radii[0];
      const dy = (y - rest[i * 3 + 1]!) / ((def.radii[1] + def.radii[2]) / 2);
      const dz = (z - rest[i * 3 + 2]!) / def.depth / 2;
      return { i, w: Math.exp(-(dx * dx + dy * dy + dz * dz) / (2 * 0.3 * 0.3)) };
    }).sort((a, b) => b.w - a.w).slice(0, NEAREST);
    const total = near.reduce((sum, n) => sum + n.w, 0) || 1;
    return { points: near.map((n) => n.i), weights: near.map((n) => n.w / total) };
  }

  /** Adds how far a bound place moved, times `k`, to `out` at `o`. */
  sample({ points, weights }: SoftBinding, k: number, out: Float32Array, o: number): void {
    for (let n = 0; n < points.length; n++) {
      const p = points[n]! * 3;
      const w = weights[n]! * k;
      out[o] = out[o]! + this.delta[p]! * w;
      out[o + 1] = out[o + 1]! + this.delta[p + 1]! * w;
      out[o + 2] = out[o + 2]! + this.delta[p + 2]! * w;
    }
  }

  /** The movement as one matrix in the bind pose: shift, tilt, stretch and squash. */
  affine(out: THREE.Matrix4): THREE.Matrix4 {
    const { delta, rest, mean } = this;
    const shift = [0, 0, 0];
    const s = new Array<number>(9).fill(0);
    const free = COUNT - PINNED;
    for (let i = PINNED * 3; i < COUNT * 3; i += 3) {
      for (let r = 0; r < 3; r++) {
        shift[r]! += delta[i + r]! / free;
        for (let c = 0; c < 3; c++) s[r * 3 + c]! += delta[i + r]! * (rest[i + c]! - mean.getComponent(c));
      }
    }
    const a = new THREE.Matrix3().set(s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, s[6]!, s[7]!, s[8]!).multiply(this.spread).elements;
    const o = out.identity().elements;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r]! += a[c * 3 + r]!;
    for (let r = 0; r < 3; r++) o[12 + r] = shift[r]! - (a[r]! * mean.x + a[3 + r]! * mean.y + a[6 + r]! * mean.z);
    return out;
  }

  /** Volume now, over its volume at rest. */
  get fullness(): number {
    const now = this.rest.map((v, i) => v + this.delta[i]!);
    return volumeOf(now) / this.volume;
  }
}

/** Signed volume of the closed cage. */
function volumeOf(p: Float64Array): number {
  let v = 0;
  for (let t = 0; t < TRIANGLES.length; t += 3) {
    const [a, b, c] = [TRIANGLES[t]! * 3, TRIANGLES[t + 1]! * 3, TRIANGLES[t + 2]! * 3];
    v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v / 6;
}

function addCross(out: Float64Array, o: number, p: Float64Array, b: number, c: number): void {
  out[o]! += (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) / 6;
  out[o + 1]! += (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) / 6;
  out[o + 2]! += (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!) / 6;
}

/** The soft bodies of one character. */
export class SoftBodies {
  readonly bodies: SoftBody[];
  /** 1 as designed, 0 off. */
  softness = 1;
  private readonly pins: { bone: THREE.Bone; inverse: THREE.Matrix4 }[];
  private frame: THREE.Object3D | undefined;
  private readonly toFrame = new THREE.Matrix4();
  private readonly pose = new THREE.Matrix4();
  private readonly down = new THREE.Vector3();

  constructor(defs: readonly SoftBodyDef[], skeleton: THREE.Skeleton) {
    this.bodies = defs.map((def) => new SoftBody(def));
    this.pins = defs.map((def) => {
      const i = skeleton.bones.findIndex((b) => b.name === def.bone);
      if (i < 0) throw new Error(`Soft body "${def.name}" needs a bone "${def.bone}"`);
      return { bone: skeleton.bones[i]!, inverse: skeleton.boneInverses[i]!.clone() };
    });
  }

  /** Bones must have fresh world matrices. Inertia is measured in `frame`'s space, or in the world. Returns true while something moves. */
  update(dt: number, frame?: THREE.Object3D): boolean {
    this.toFrame.identity();
    if (frame) {
      frame.updateWorldMatrix(true, false);
      this.toFrame.copy(frame.matrixWorld).invert();
    }
    if (frame !== this.frame) for (const b of this.bodies) b.reset();
    this.frame = frame;
    this.down.set(0, -1, 0).transformDirection(this.toFrame);
    let moving = false;
    this.bodies.forEach((body, i) => {
      const { bone, inverse } = this.pins[i]!;
      this.pose.multiplyMatrices(this.toFrame, bone.matrixWorld).multiply(inverse);
      moving = body.update(dt, this.pose, this.down, this.softness) || moving;
    });
    return moving;
  }
}
