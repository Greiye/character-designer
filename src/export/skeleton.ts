/** The bones a game gets: standing in the bind pose, none of them rotated or scaled, whatever the renderer's own tree looks like. */
import * as THREE from 'three';
import type { SpringJointData } from '../renderers/three/springs';

export interface RigBone {
  name: string;
  parent: number;
  /** Place in the bind pose, in meters. */
  at: THREE.Vector3;
  spring?: SpringJointData;
  /** The renderer's own node. */
  from: THREE.Object3D;
}

/** Characters three.js and other engines would strip or read as part of a path. */
const clean = (name: string) => name.replace(/[^\w-]+/g, '_');

const turnOf = (o: THREE.Object3D) => {
  const q = new THREE.Quaternion();
  for (let p: THREE.Object3D | null = o; p; p = p.parent) q.premultiply(p.quaternion);
  return q;
};

export class ExportRig {
  readonly bones: RigBone[] = [];
  private readonly index = new Map<THREE.Object3D, number>();
  private readonly rest: THREE.Quaternion[];
  /**
   * From the renderer's world to the file's. The size of a short or tall
   * character is in its bones; what is left is a stretch sideways (dwarves),
   * which goes on the root node, or arms would change length as they turn.
   */
  readonly stretch: THREE.Vector3;
  readonly toFile: THREE.Matrix4;

  constructor(readonly root: THREE.Object3D) {
    root.updateWorldMatrix(true, true);
    const { x, y, z } = root.scale;
    this.stretch = new THREE.Vector3(x / y, 1, z / y);
    this.toFile = new THREE.Matrix4().makeScale(y / x, 1, y / z);
    const names = new Set<string>();
    const visit = (o: THREE.Object3D, parent: number) => {
      if (o.name.startsWith('prop:')) return;
      let self = parent;
      const isBone = (o as THREE.Bone).isBone;
      // One that carries nothing only stands in for something the look moves itself.
      const spring = isBone || o.getObjectByProperty('isMesh', true) ? (o.userData.spring as SpringJointData | undefined) : undefined;
      if (isBone || spring) {
        const base = clean(o.name) || 'spring';
        let name = base;
        for (let n = 2; names.has(name); n++) name = `${base}_${n}`;
        names.add(name);
        self = this.bones.length;
        this.index.set(o, self);
        this.bones.push({ name, parent, at: this.place(o), from: o, ...(spring ? { spring: this.springOf(o, spring) } : {}) });
      }
      for (const child of o.children) visit(child, self);
    };
    visit(root, -1);
    if (!this.bones.length) throw new Error('This character has no skeleton to export');
    this.rest = this.bones.map((b) => turnOf(b.from));
  }

  place(o: THREE.Object3D): THREE.Vector3 {
    return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(this.toFile);
  }

  /** The bone something hangs on; the first one for what stands on its own. */
  indexOf(o: THREE.Object3D | null): number {
    for (let p = o; p; p = p.parent) if (this.index.has(p)) return this.index.get(p)!;
    return 0;
  }

  find(name: string): number {
    return this.bones.findIndex((b) => b.from.name === name);
  }

  /** The joint's numbers for a bone without rotation or scale. */
  private springOf(o: THREE.Object3D, spring: SpringJointData): SpringJointData {
    const axis = new THREE.Vector3(...(spring.axis ?? [0, -1, 0])).multiplyScalar(spring.length).applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.toFile.clone().multiply(o.matrixWorld)));
    const length = axis.length();
    return { ...spring, length, hitRadius: spring.length ? (spring.hitRadius * length) / spring.length : spring.hitRadius, axis: axis.normalize().toArray() };
  }

  /** How far each bone is turned from the bind pose right now, relative to its parent. */
  turns(): THREE.Quaternion[] {
    const world = this.bones.map((b, i) => turnOf(b.from).multiply(this.rest[i]!.clone().invert()));
    return this.bones.map((b, i) => (b.parent < 0 ? world[i]!.clone() : world[b.parent]!.clone().invert().multiply(world[i]!)));
  }

  /** New nodes for the file, and the skeleton its meshes share. */
  build(): { roots: THREE.Bone[]; skeleton: THREE.Skeleton } {
    const made = this.bones.map((b) => {
      const bone = new THREE.Bone();
      bone.name = b.name;
      bone.position.copy(b.at);
      if (b.parent >= 0) bone.position.sub(this.bones[b.parent]!.at);
      // The maker's own `SpringBones` reads this from the loaded file.
      if (b.spring) bone.userData.spring = b.spring;
      return bone;
    });
    this.bones.forEach((b, i) => b.parent >= 0 && made[b.parent]!.add(made[i]!));
    const inverses = this.bones.map((b) => new THREE.Matrix4().makeTranslation(b.at.clone().negate()));
    return { roots: made.filter((_, i) => this.bones[i]!.parent < 0), skeleton: new THREE.Skeleton(made, inverses) };
  }
}
