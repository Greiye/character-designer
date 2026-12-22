import * as THREE from 'three';

/**
 * Spring bones: secondary motion for hair locks and dangling accessories.
 *
 * A pack marks joints with `springJoint()`. A joint is an Object3D whose
 * children hang from it along its local -Y axis; nest joints to make a chain
 * (one chain per hair lock). Each joint's tail is simulated as a point mass
 * pulled back toward its rest pose, dragged, pulled down by gravity, kept at
 * the bone's length and pushed out of sphere colliders (head, shoulders);
 * the joint then rotates to point at it. Same idea as VRM spring bones.
 */
export interface SpringParams {
  /** Pull back toward the rest pose, per second (default 6). Higher is stiffer. */
  stiffness?: number;
  /** Fraction of velocity lost per step (default 0.35). */
  drag?: number;
  /** Gravity pull in g (9.8 m/s²) (default 0.4). A lock sags a little below its modeled pose under it. */
  gravity?: number;
  /** Collision radius of the tail, in the joint's local units (default 0). */
  hitRadius?: number;
}

export interface SpringJointData extends Required<SpringParams> {
  /** Bone length along `axis`, in the joint's local units. */
  length: number;
  /** Bone direction in the joint's local space (default -Y: hanging). */
  axis?: THREE.Vector3Tuple;
}

/** A spring joint: hang the lock segment (and the next joint) under it. */
export function springJoint(length: number, params: SpringParams = {}): THREE.Group {
  const joint = new THREE.Group();
  joint.userData.spring = {
    length,
    stiffness: params.stiffness ?? 6,
    drag: params.drag ?? 0.35,
    gravity: params.gravity ?? 0.4,
    hitRadius: params.hitRadius ?? 0,
  } satisfies SpringJointData;
  return joint;
}

export interface SpringCollider {
  /** Center in the simulated root's local space. */
  position: THREE.Vector3Tuple;
  radius: number;
}

interface JointState {
  joint: THREE.Object3D;
  data: SpringJointData;
  axis: THREE.Vector3;
  rest: THREE.Quaternion;
  /** Tail, in frame space. */
  cur: THREE.Vector3;
  prev: THREE.Vector3;
}

const AXIS = new THREE.Vector3(0, -1, 0);
const STEP = 1 / 60;

export class SpringBones {
  colliders: SpringCollider[] = [];
  private joints: JointState[] = [];
  private needsReset = true;
  private accumulator = 0;
  private readonly tmp = {
    head: new THREE.Vector3(),
    restTail: new THREE.Vector3(),
    next: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    gravity: new THREE.Vector3(),
    c: new THREE.Vector3(),
    d: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    restDir: new THREE.Vector3(),
    inv: new THREE.Matrix4(),
  };

  constructor(readonly root: THREE.Object3D) {}

  /** Collects the joints under `root` again (after parts change). New joints start at rest. */
  rebuild(): void {
    const old = new Map(this.joints.map((s) => [s.joint, s]));
    this.joints = [];
    this.root.traverse((object) => {
      const data = object.userData.spring as SpringJointData | undefined;
      if (!data) return;
      this.joints.push(
        old.get(object) ?? {
          joint: object,
          data,
          axis: data.axis ? new THREE.Vector3(...data.axis).normalize() : AXIS.clone(),
          rest: object.quaternion.clone(),
          cur: new THREE.Vector3(),
          prev: new THREE.Vector3(),
        },
      );
    });
    this.needsReset = true;
  }

  get count(): number {
    return this.joints.length;
  }

  /**
   * Advances the simulation by `dt` seconds. `frame` is the space inertia is
   * measured in: omit it for world space (a character moving in a game), or
   * pass the camera so orbiting around a still character swings its hair as
   * if it turned. Returns true while anything is still moving.
   */
  update(dt: number, frame?: THREE.Object3D): boolean {
    if (!this.joints.length) return false;
    this.root.updateWorldMatrix(true, true);
    const toFrame = this.tmp.inv;
    if (frame) {
      frame.updateWorldMatrix(true, false);
      toFrame.copy(frame.matrixWorld).invert();
    } else toFrame.identity();
    if (this.needsReset) {
      this.reset(toFrame);
      return false;
    }
    this.accumulator = Math.min(this.accumulator + dt, STEP * 4);
    let moving = false;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      moving = this.step(toFrame) || moving;
    }
    return moving;
  }

  /** Snaps every joint to its rest pose. */
  reset(toFrame?: THREE.Matrix4): void {
    this.needsReset = false;
    const m = toFrame ?? new THREE.Matrix4();
    for (const s of this.joints) {
      s.joint.quaternion.copy(s.rest);
      s.joint.updateWorldMatrix(false, false);
      s.joint.localToWorld(s.cur.copy(s.axis).multiplyScalar(s.data.length)).applyMatrix4(m);
      s.prev.copy(s.cur);
    }
  }

  private step(toFrame: THREE.Matrix4): boolean {
    const { head, restTail, next, vel, gravity, c, d, q, restDir } = this.tmp;
    const fromFrame = new THREE.Matrix4().copy(toFrame).invert();
    // World down, in frame space.
    gravity.set(0, -1, 0).transformDirection(toFrame);
    let moving = false;
    for (const s of this.joints) {
      const { joint, data } = s;
      joint.quaternion.copy(s.rest);
      joint.updateWorldMatrix(false, false);
      head.setFromMatrixPosition(joint.matrixWorld);
      joint.localToWorld(restTail.copy(s.axis).multiplyScalar(data.length));
      const length = head.distanceTo(restTail);
      const scale = length / data.length;
      head.applyMatrix4(toFrame);
      restTail.applyMatrix4(toFrame);

      vel.subVectors(s.cur, s.prev).multiplyScalar(1 - data.drag);
      next.copy(s.cur).add(vel);
      next.addScaledVector(c.subVectors(restTail, s.cur), Math.min(1, data.stiffness * STEP));
      next.addScaledVector(gravity, data.gravity * 9.8 * STEP * STEP);
      // Keep the bone length, then push out of colliders.
      next.sub(head).setLength(length).add(head);
      const hit = data.hitRadius * scale;
      for (const collider of this.colliders) {
        c.set(...collider.position);
        this.root.localToWorld(c).applyMatrix4(toFrame);
        const r = collider.radius * this.rootScale() + hit;
        d.subVectors(next, c);
        if (d.lengthSq() < r * r) {
          next.copy(c).addScaledVector(d.normalize(), r);
          next.sub(head).setLength(length).add(head);
        }
      }
      if (next.distanceToSquared(s.cur) > 1e-10) moving = true;
      s.prev.copy(s.cur);
      s.cur.copy(next);

      // Rotate the joint so its tail points at the simulated position.
      const parent = joint.parent;
      if (!parent) continue;
      d.copy(next).applyMatrix4(fromFrame);
      parent.worldToLocal(d).sub(joint.position);
      restDir.copy(s.axis).applyQuaternion(s.rest);
      if (d.lengthSq() < 1e-12) continue;
      q.setFromUnitVectors(restDir.normalize(), d.normalize());
      joint.quaternion.copy(q).multiply(s.rest);
      joint.updateWorldMatrix(false, false);
    }
    return moving;
  }

  private rootScale(): number {
    const e = this.root.matrixWorld.elements;
    return Math.cbrt(Math.abs(new THREE.Matrix3().setFromMatrix4(this.root.matrixWorld).determinant())) || Math.hypot(e[0]!, e[1]!, e[2]!);
  }
}

/**
 * Marks bones (or any nodes) of a loaded model as spring joints, e.g. a
 * Blender hair armature: every node whose name matches `match` gets a
 * joint pointing at its first child (leaf bones reuse their parent's
 * direction and length).
 */
export function markSpringBones(root: THREE.Object3D, match: RegExp, params: SpringParams = {}): number {
  let count = 0;
  root.traverse((node) => {
    if (!match.test(node.name)) return;
    const child = node.children.find((c) => (c as THREE.Bone).isBone || match.test(c.name));
    let dir: THREE.Vector3 | null = child ? child.position.clone() : null;
    if (!dir || dir.lengthSq() < 1e-12) {
      // A leaf: continue the parent bone's direction (in the parent's frame), rotated into this node's frame.
      const parentData = node.parent?.userData.spring as SpringJointData | undefined;
      dir = node.position.clone();
      if (parentData?.axis) dir = new THREE.Vector3(...parentData.axis).multiplyScalar(parentData.length);
      dir.applyQuaternion(node.quaternion.clone().invert());
    }
    if (dir.lengthSq() < 1e-12) return;
    node.userData.spring = {
      length: dir.length(),
      axis: dir.normalize().toArray(),
      stiffness: params.stiffness ?? 6,
      drag: params.drag ?? 0.35,
      gravity: params.gravity ?? 0.4,
      hitRadius: params.hitRadius ?? 0,
    } satisfies SpringJointData;
    count++;
  });
  return count;
}
