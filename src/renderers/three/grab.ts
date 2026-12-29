import * as THREE from 'three';
import type { SpringBones, SpringJointData } from './springs';

/** Something held by the pointer: a hair lock, a scarf, a pinch of cloth. */
export interface Grip {
  /** Moves the held spot toward this point, in world space. */
  pull(point: THREE.Vector3): void;
  /** Lets go: it swings back on its own. */
  release(): void;
  /** Advances by `dt` seconds. False once it is let go and at rest. */
  step(dt: number): boolean;
  /** Drops everything at once, e.g. because the mesh is about to change. */
  end(): void;
}

const SUBSTEP = 1 / 120;
/** How quickly a released pinch swings back (radians per second), and how fast that dies down (1: no swing at all). */
const SWING = 24;
const DAMPING = 0.35;

/** Shortens `v` smoothly, so it never gets longer than `reach`. */
export function softLimit(v: THREE.Vector3, reach: number): THREE.Vector3 {
  const length = v.length();
  return length > 1e-9 ? v.multiplyScalar((reach * Math.tanh(length / reach)) / length) : v;
}

export interface PinchSpot {
  /** Bone the spot rides on, and its inverse bind matrix. */
  bone: THREE.Object3D;
  inverse: THREE.Matrix4;
  /** The spot in the bind pose. */
  at: THREE.Vector3;
  /** Furthest it can be pulled, in bind-pose units. */
  reach: number;
}

/**
 * Pulls on a spot of a skinned surface that has no physics of its own. It
 * works out how far the spot is pulled, in the bind pose, and `apply` bends
 * the surface; let go, the spot swings back like a damped spring.
 */
export class Pinch implements Grip {
  private readonly target = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly toBind = new THREE.Matrix4();
  private pulled = false;
  private held = true;
  private done = false;

  constructor(
    private readonly spot: PinchSpot,
    private readonly apply: (offset: THREE.Vector3) => void,
  ) {}

  pull(point: THREE.Vector3): void {
    this.target.copy(point);
    this.pulled = true;
  }

  release(): void {
    this.held = false;
  }

  step(dt: number): boolean {
    if (this.done) return false;
    const { bone, inverse, at, reach } = this.spot;
    if (this.held) {
      if (this.pulled) {
        bone.updateWorldMatrix(true, false);
        this.toBind.multiplyMatrices(bone.matrixWorld, inverse).invert();
        softLimit(this.goal.copy(this.target).applyMatrix4(this.toBind).sub(at), reach);
        this.offset.lerp(this.goal, 1 - Math.exp(-dt * 40));
      }
    } else {
      for (let left = Math.min(dt, 0.1); left > 1e-6; left -= SUBSTEP) {
        const h = Math.min(left, SUBSTEP);
        this.velocity.addScaledVector(this.offset, -SWING * SWING * h).multiplyScalar(Math.exp(-2 * DAMPING * SWING * h));
        this.offset.addScaledVector(this.velocity, h);
      }
      if (this.offset.length() < 2e-4 && this.velocity.length() < 5e-3) {
        this.end();
        return false;
      }
    }
    this.apply(this.offset);
    return true;
  }

  end(): void {
    if (this.done) return;
    this.done = true;
    this.held = false;
    this.apply(this.offset.set(0, 0, 0));
  }
}

/** Holds a spring joint. The spring bones do the moving. */
export class JointGrip implements Grip {
  private held = true;

  constructor(private readonly springs: SpringBones) {}

  pull(point: THREE.Vector3): void {
    if (this.held) this.springs.pull(point);
  }

  release(): void {
    if (this.held) this.springs.release();
    this.held = false;
  }

  step(): boolean {
    return this.held;
  }

  end(): void {
    this.release();
  }
}

/** How much each bone moves a triangle of a skinned mesh, 0 to 1. */
export function faceBones(mesh: THREE.SkinnedMesh, face: THREE.Face): Map<THREE.Bone, number> {
  const { skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  const found = new Map<THREE.Bone, number>();
  let total = 0;
  for (const corner of [face.a, face.b, face.c]) {
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight!.getComponent(corner, k);
      const bone = mesh.skeleton.bones[skinIndex!.getComponent(corner, k)];
      if (!weight || !bone) continue;
      total += weight;
      found.set(bone, (found.get(bone) ?? 0) + weight);
    }
  }
  for (const [bone, weight] of found) found.set(bone, weight / total);
  return found;
}

/** The bone that moves a triangle most, with its inverse bind matrix. */
export function mainBone(mesh: THREE.SkinnedMesh, face: THREE.Face): { bone: THREE.Bone; inverse: THREE.Matrix4 } {
  const [bone] = [...faceBones(mesh, face)].sort((a, b) => b[1] - a[1])[0]!;
  return { bone, inverse: mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)]! };
}

/** The shares of a triangle's three corners at a hit, as posed now. */
export function cornerShares(mesh: THREE.Mesh, hit: THREE.Intersection): THREE.Vector3 {
  const { a, b, c } = hit.face!;
  const posed = [a, b, c].map((i) => mesh.localToWorld(mesh.getVertexPosition(i, new THREE.Vector3())));
  return THREE.Triangle.getBarycoord(hit.point, posed[0]!, posed[1]!, posed[2]!, new THREE.Vector3()) ?? new THREE.Vector3(1, 0, 0);
}

/** Where a hit is in the bind pose, from its place on the triangle. */
export function bindPoint(mesh: THREE.Mesh, hit: THREE.Intersection): THREE.Vector3 {
  const { a, b, c } = hit.face!;
  const bary = cornerShares(mesh, hit);
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const out = new THREE.Vector3();
  const corner = new THREE.Vector3();
  [a, b, c].forEach((i, k) => out.addScaledVector(corner.fromBufferAttribute(position, i), bary.getComponent(k)));
  return out;
}

/**
 * First hit on a skinned mesh as posed now, or null. Poses every vertex once,
 * straight into the ray's own space, which is many times quicker than
 * three.js's raycast (it poses three vertices per triangle).
 */
export function castSkinned(mesh: THREE.SkinnedMesh, ray: THREE.Ray): THREE.Intersection | null {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
  if (!position || !skinIndex || !skinWeight) return null;
  // Ray space: the ray runs along +z from the origin.
  const side = new THREE.Vector3(Math.abs(ray.direction.x) < 0.9 ? 1 : 0, Math.abs(ray.direction.x) < 0.9 ? 0 : 1, 0).cross(ray.direction).normalize();
  const up = new THREE.Vector3().crossVectors(ray.direction, side);
  const toRay = new THREE.Matrix4().makeBasis(side, up, ray.direction).setPosition(ray.origin).invert();
  toRay.multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
  const { bones, boneInverses } = mesh.skeleton;
  const m = new Float64Array(bones.length * 12);
  const all = new THREE.Matrix4();
  bones.forEach((bone, b) => {
    const e = all.multiplyMatrices(toRay, bone.matrixWorld).multiply(boneInverses[b]!).multiply(mesh.bindMatrix).elements;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[b * 12 + c * 3 + r] = e[c * 4 + r]!;
  });
  const n = position.count;
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    let px = 0, py = 0, pz = 0, total = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (!w) continue;
      const b = skinIndex.getComponent(i, k) * 12;
      px += w * (m[b]! * x + m[b + 3]! * y + m[b + 6]! * z + m[b + 9]!);
      py += w * (m[b + 1]! * x + m[b + 4]! * y + m[b + 7]! * z + m[b + 10]!);
      pz += w * (m[b + 2]! * x + m[b + 5]! * y + m[b + 8]! * z + m[b + 11]!);
      total += w;
    }
    p[i * 3] = px / (total || 1);
    p[i * 3 + 1] = py / (total || 1);
    p[i * 3 + 2] = pz / (total || 1);
  }
  const index = mesh.geometry.index?.array;
  const { start, count } = mesh.geometry.drawRange;
  const end = Math.min(index ? index.length : n, start + count);
  let best = Infinity;
  let face: THREE.Face | null = null;
  for (let t = start; t + 2 < end; t += 3) {
    const ia = index ? index[t]! : t, ib = index ? index[t + 1]! : t + 1, ic = index ? index[t + 2]! : t + 2;
    const ax = p[ia * 3]!, ay = p[ia * 3 + 1]!, bx = p[ib * 3]!, by = p[ib * 3 + 1]!, cx = p[ic * 3]!, cy = p[ic * 3 + 1]!;
    // The ray is the origin of this plane: inside when it is on the same side of every edge.
    const u = bx * cy - by * cx, v = cx * ay - cy * ax, w = ax * by - ay * bx;
    if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
    const area = u + v + w;
    if (!area) continue;
    const depth = (u * p[ia * 3 + 2]! + v * p[ib * 3 + 2]! + w * p[ic * 3 + 2]!) / area;
    if (depth <= 0 || depth >= best) continue;
    best = depth;
    face = { a: ia, b: ib, c: ic, normal: new THREE.Vector3(), materialIndex: 0 };
  }
  return face && { distance: best, point: ray.at(best, new THREE.Vector3()), object: mesh, face };
}

/** The spring joint that carries what was hit; `blocked` when it is a part with `userData.grab = false`, to be left alone. */
export function jointAt(hit: THREE.Intersection): { joint: THREE.Object3D | null; blocked: boolean } {
  const spring = (o: THREE.Object3D) => o.userData.spring as SpringJointData | undefined;
  const mesh = hit.object as THREE.SkinnedMesh;
  if (mesh.isSkinnedMesh && hit.face) {
    let joint: THREE.Object3D | null = null;
    let most = 0.3;
    let fixed = 0;
    for (const [bone, weight] of faceBones(mesh, hit.face)) {
      if (bone.userData.grab === false) fixed += weight;
      else if (spring(bone) && weight > most) [joint, most] = [bone, weight];
    }
    if (fixed > 0.1) return { joint: null, blocked: true };
    if (joint) return { joint, blocked: false };
  }
  for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
    if (o.userData.grab === false) return { joint: null, blocked: true };
    if (spring(o)) return { joint: o, blocked: false };
  }
  return { joint: null, blocked: false };
}
