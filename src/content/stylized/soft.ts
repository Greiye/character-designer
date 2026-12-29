/**
 * Soft weight of the stylized female body: which soft bodies it has, and which
 * vertices of the cage follow them. Skin and clothes ride on the cage, so they
 * move together and nothing pokes through.
 */
import * as THREE from 'three';
import { SoftBodies, type SoftBinding, type SoftBody, type SoftBodyDef } from '../../renderers/three/softbody';
import { FEMALE_SOFTNESS } from '../humanoid/female';
import { ramp } from './wear';

const both = (def: Omit<SoftBodyDef, 'name'>, name: string): SoftBodyDef[] => [1, -1].map((side) => ({
  ...def,
  name: `${side > 0 ? 'left' : 'right'}${name}`,
  center: [side * def.center[0], def.center[1], def.center[2]],
}));

/** Measured on `body.female`, in metres. */
export const SOFT_BODIES: Record<string, SoftBodyDef[]> = {
  'body.female': [
    ...both({ bone: 'chest', center: [0.078, 1.325, 0.06], radii: [0.085, 0.095, 0.085], depth: 0.086, facing: 1, ...FEMALE_SOFTNESS.chest }, 'Bust'),
    ...both({ bone: 'hips', center: [0.085, 0.94, -0.06], radii: [0.105, 0.11, 0.12], depth: 0.108, facing: -1, ...FEMALE_SOFTNESS.hips }, 'Glute'),
  ],
};

interface Follower {
  vertex: number;
  body: SoftBody;
  binding: SoftBinding;
  weight: number;
}

export class SoftCage {
  /** Movement of each cage vertex in the bind pose, by vertex id. */
  readonly delta: Float32Array;
  readonly bodies: SoftBodies;
  private readonly followers: Follower[] = [];
  private readonly touched: Uint8Array;

  /** `armShare`: how much of a vertex belongs to the arms, which hang next to the chest but don't follow it. */
  constructor(defs: SoftBodyDef[], skeleton: THREE.Skeleton, cage: Float32Array, armShare: (vertex: number) => number) {
    this.bodies = new SoftBodies(defs, skeleton);
    this.delta = new Float32Array(cage.length);
    this.touched = new Uint8Array(cage.length / 3);
    for (let v = 0; v < cage.length / 3; v++) {
      const [x, y, z] = [cage[v * 3]!, cage[v * 3 + 1]!, cage[v * 3 + 2]!];
      const near = this.bodies.bodies.map((body) => ({ body, weight: share(body.def, x, y, z) })).filter((n) => n.weight > 0.004);
      if (!near.length) continue;
      const arm = armShare(v);
      // Between two sides, both pull, but together no more than the stronger one would.
      const total = near.reduce((sum, n) => sum + n.weight, 0);
      const most = Math.max(...near.map((n) => n.weight));
      for (const { body, weight } of near) {
        const k = (weight / total) * most * (1 - arm);
        if (k < 0.004) continue;
        this.followers.push({ vertex: v, body, binding: body.bind(x, y, z), weight: k });
        this.touched[v] = 1;
      }
    }
  }

  /** Whether a cage vertex can move. */
  moves(vertex: number): boolean {
    return this.touched[vertex] === 1;
  }

  setGive(give: { chest: number; hips: number }): void {
    for (const body of this.bodies.bodies) body.give = body.def.bone === 'chest' ? give.chest : give.hips;
  }

  update(dt: number, frame?: THREE.Object3D): boolean {
    if (!this.bodies.update(dt, frame)) return false;
    for (const { vertex } of this.followers) this.delta.fill(0, vertex * 3, vertex * 3 + 3);
    for (const { vertex, body, binding, weight } of this.followers) body.sample(binding, weight, this.delta, vertex * 3);
    return true;
  }
}

/** 1 over the middle of a soft body, 0 at its edge and on the far side of the torso. */
function share({ center, radii, depth, facing }: SoftBodyDef, x: number, y: number, z: number): number {
  const dx = (x - center[0]) / (radii[0] * 1.15);
  const dy = (y - center[1]) / ((y > center[1] ? radii[1] : radii[2]) * 1.15);
  const k = Math.max(0, 1 - dx * dx - dy * dy);
  return k * k * (3 - 2 * k) * ramp((z - center[2]) * facing, -0.15 * depth, 0.6 * depth);
}
