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
  /** Pull back toward the rest pose, per second (default 12). Higher is stiffer and quicker. */
  stiffness?: number;
  /** Fraction of velocity lost per 1/60 s step (default 0.25). Lower bounces more. */
  drag?: number;
  /** Gravity pull in g (9.8 m/s²) (default 0.4). A lock sags a little below its modeled pose under it. */
  gravity?: number;
  /** Collision radius of the tail, in the joint's local units (default 0). */
  hitRadius?: number;
  /** Whether the tail is kept out of the pack's colliders (default true). */
  collide?: boolean;
  /** Most the joint may turn away from its rest pose, in radians (default: no limit). */
  maxAngle?: number;
}

export interface SpringJointData extends Required<Omit<SpringParams, 'maxAngle'>>, Pick<SpringParams, 'maxAngle'> {
  /** Bone length along `axis`, in the joint's local units. */
  length: number;
  /** Bone direction in the joint's local space (default -Y: hanging). */
  axis?: THREE.Vector3Tuple;
  /** Only colliders of these groups stop it (default: all). */
  groups?: string[];
}

/** Fills in the defaults: what a joint keeps in `userData.spring`. */
export function springData(length: number, params: SpringParams & { axis?: THREE.Vector3Tuple } = {}): SpringJointData {
  return {
    length,
    stiffness: params.stiffness ?? 12,
    drag: params.drag ?? 0.25,
    gravity: params.gravity ?? 0.4,
    hitRadius: params.hitRadius ?? 0,
    collide: params.collide ?? true,
    ...(params.maxAngle !== undefined ? { maxAngle: params.maxAngle } : {}),
    ...(params.axis ? { axis: params.axis } : {}),
  };
}

/** A spring joint: hang the lock segment (and the next joint) under it. */
export function springJoint(length: number, params: SpringParams = {}): THREE.Group {
  const joint = new THREE.Group();
  joint.userData.spring = springData(length, params);
  return joint;
}

export interface SpringCollider {
  /** Center in the simulated root's local space (in the bind pose, if it follows a bone). */
  position: THREE.Vector3Tuple;
  radius: number;
  /** Bone (by name, under the root) the collider moves with, e.g. `head`. */
  bone?: string;
  /** For joints that name the `groups` they collide with. */
  group?: string;
}

interface ColliderState {
  def: SpringCollider;
  /** Its node and the center in that node's space. */
  node: THREE.Object3D;
  local: THREE.Vector3;
  /** Center and radius in frame space, refreshed each step. */
  center: THREE.Vector3;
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
  /** Where a held chain wants this tail, in frame space. */
  goal: THREE.Vector3 | null;
}

const AXIS = new THREE.Vector3(0, -1, 0);
const STEP = 1 / 60;
/** Most time simulated per update: slow frames (phones) still run at full speed up to ~10 fps. */
const MAX_LAG = 0.1;

export class SpringBones {
  colliders: SpringCollider[] = [];
  /** Overall springiness: 0 stiff, 1 as designed, 2 loose. */
  bounce = 1;
  /** Acceleration from wind in world space, in g. */
  readonly wind = new THREE.Vector3();
  private joints: JointState[] = [];
  private colliderStates: ColliderState[] = [];
  private needsReset = true;
  private accumulator = 0;
  /** The chain being dragged, tip first. Points are in world space, `offset` (held spot to tail) in frame space. */
  private held: { chain: JointState[]; from: THREE.Vector3; to: THREE.Vector3; offset: THREE.Vector3 | null } | null = null;
  private readonly tmp = {
    head: new THREE.Vector3(),
    restTail: new THREE.Vector3(),
    next: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    gravity: new THREE.Vector3(),
    wind: new THREE.Vector3(),
    c: new THREE.Vector3(),
    d: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    restDir: new THREE.Vector3(),
    inv: new THREE.Matrix4(),
    fromFrame: new THREE.Matrix4(),
    m3: new THREE.Matrix3(),
  };

  constructor(readonly root: THREE.Object3D) {}

  /** Collects the joints under `root` again (after parts change). New joints start at rest. */
  rebuild(): void {
    this.release();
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
          goal: null,
        },
      );
    });
    this.root.updateWorldMatrix(true, true);
    const known = this.colliderStates;
    this.colliderStates = this.colliders.map((def) => {
      const bone = def.bone ? this.root.getObjectByName(def.bone) : undefined;
      const node = bone ?? this.root;
      // Its place on the bone is measured in the bind pose; later the body may be posed.
      const same = known.find((c) => c.def === def && c.node === node);
      if (same) return same;
      const local = new THREE.Vector3(...def.position);
      if (bone) node.worldToLocal(this.root.localToWorld(local));
      return { def, node, local, center: new THREE.Vector3(), radius: def.radius };
    });
    this.needsReset = true;
  }

  /** Takes hold of a joint at a point on it, in world space. The joints above it in its chain give way. `userData.grab = false` keeps a joint out of reach. */
  grab(joint: THREE.Object3D, at: THREE.Vector3): boolean {
    this.release();
    const chain: JointState[] = [];
    for (let o: THREE.Object3D | null = joint; o; o = o.parent) {
      const state = this.joints.find((s) => s.joint === o);
      if (!state || o.userData.grab === false) break;
      chain.push(state);
    }
    if (!chain.length) return false;
    this.held = { chain, from: at.clone(), to: at.clone(), offset: null };
    return true;
  }

  /** Moves the held spot toward a point in world space. */
  pull(to: THREE.Vector3): void {
    this.held?.to.copy(to);
  }

  /** Lets go. The chain keeps its speed and swings back. */
  release(): void {
    for (const s of this.held?.chain ?? []) s.goal = null;
    this.held = null;
  }

  /** Works out, from the tip up, where each held tail should be. */
  private aim(toFrame: THREE.Matrix4): void {
    if (!this.held) return;
    const { chain, from, to } = this.held;
    this.held.offset ??= from.clone().applyMatrix4(toFrame).sub(chain[0]!.cur).negate();
    const goal = to.clone().applyMatrix4(toFrame).add(this.held.offset);
    chain.forEach((s, i) => {
      (s.goal ??= new THREE.Vector3()).copy(goal);
      const above = chain[i + 1];
      if (!above) return;
      const length = s.cur.distanceTo(above.cur);
      goal.add(this.tmp.d.subVectors(above.cur, goal).setLength(length));
    });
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
    this.accumulator = Math.min(this.accumulator + dt, MAX_LAG);
    let moving = false;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      moving = this.step(toFrame) || moving;
    }
    return moving;
  }

  /** Snaps every joint to its rest pose. Without `toFrame`, the next update starts from there too. */
  reset(toFrame?: THREE.Matrix4): void {
    this.needsReset = !toFrame;
    const m = toFrame ?? new THREE.Matrix4();
    for (const s of this.joints) {
      s.joint.quaternion.copy(s.rest);
      s.joint.updateWorldMatrix(false, false);
      s.joint.localToWorld(s.cur.copy(s.axis).multiplyScalar(s.data.length)).applyMatrix4(m);
      s.prev.copy(s.cur);
    }
  }

  private step(toFrame: THREE.Matrix4): boolean {
    const { head, restTail, next, vel, gravity, wind, c, d, q, restDir } = this.tmp;
    const fromFrame = this.tmp.fromFrame.copy(toFrame).invert();
    // World down, in frame space.
    gravity.set(0, -1, 0).transformDirection(toFrame);
    const gust = this.wind.length();
    wind.copy(this.wind);
    if (gust) wind.transformDirection(toFrame).multiplyScalar(gust * 9.8 * STEP * STEP);
    const firm = 4 ** (1 - this.bounce);
    const rootScale = this.rootScale();
    for (const col of this.colliderStates) {
      col.node.updateWorldMatrix(true, false);
      col.center.copy(col.local).applyMatrix4(col.node.matrixWorld).applyMatrix4(toFrame);
      col.radius = col.def.radius * rootScale;
    }
    this.aim(toFrame);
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

      vel.subVectors(s.cur, s.prev).multiplyScalar(1 - Math.min(0.9, data.drag * Math.sqrt(firm)));
      next.copy(s.cur).add(vel);
      next.addScaledVector(c.subVectors(restTail, s.cur), Math.min(1, data.stiffness * firm * STEP));
      next.addScaledVector(gravity, data.gravity * Math.min(1, firm) * 9.8 * STEP * STEP); // looser locks don't hang lower
      next.add(wind);
      if (s.goal) next.lerp(s.goal, 0.5);
      // Keep the bone length, then push out of colliders.
      next.sub(head).setLength(length).add(head);
      const hit = data.hitRadius * scale;
      for (const col of data.collide ? this.colliderStates : []) {
        if (data.groups && !data.groups.includes(col.def.group ?? '')) continue;
        const r = col.radius + hit;
        d.subVectors(next, col.center);
        if (d.lengthSq() < r * r) {
          next.copy(col.center).addScaledVector(d.normalize(), r);
          next.sub(head).setLength(length).add(head);
        }
      }
      if (data.maxAngle !== undefined) {
        // Past the limit, slide back along the arc toward the rest direction.
        restDir.subVectors(restTail, head).normalize();
        d.subVectors(next, head).normalize();
        if (restDir.angleTo(d) > data.maxAngle) {
          d.addScaledVector(restDir, -d.dot(restDir)).normalize();
          next.copy(head).addScaledVector(restDir, Math.cos(data.maxAngle) * length).addScaledVector(d, Math.sin(data.maxAngle) * length);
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
    return Math.cbrt(Math.abs(this.tmp.m3.setFromMatrix4(this.root.matrixWorld).determinant())) || 1;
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
    node.userData.spring = springData(dir.length(), { ...params, axis: dir.normalize().toArray() });
    count++;
  });
  return count;
}
