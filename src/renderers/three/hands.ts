import * as THREE from 'three';

type Vec = [number, number, number];

/**
 * Keeps both hands where a clip puts them when the body's shoulders are
 * wider or narrower, or its arms longer or shorter, than those of the body the clip was made on. Without it
 * the hands drift apart (or into each other) on a rifle or on reins.
 *
 * Runs after the mixer: `restore()` before `mixer.update`, `apply()` after.
 */
export class HandPlacement {
  private weight = 0;
  private readonly arms: { upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D; shoulder: THREE.Vector3; lengths: [number, number]; saved: THREE.Quaternion[] | null }[] = [];

  constructor(root: THREE.Object3D, shoulders: { left: Vec; right: Vec; arm?: [number, number] }) {
    for (const side of ['left', 'right'] as const) {
      const upper = root.getObjectByName(`${side}UpperArm`);
      const lower = root.getObjectByName(`${side}LowerArm`);
      const hand = root.getObjectByName(`${side}Hand`);
      if (!upper || !lower || !hand) continue;
      const shoulder = new THREE.Vector3(...shoulders[side]);
      const own: [number, number] = [lower.position.length(), hand.position.length()];
      const lengths = shoulders.arm ?? own;
      const off = shoulder.distanceTo(upper.position) + Math.abs(lengths[0] - own[0]) + Math.abs(lengths[1] - own[1]);
      if (off > 0.002) this.arms.push({ upper, lower, hand, shoulder, lengths, saved: null });
    }
  }

  /** Gives the bones back the rotations the mixer left (it only writes what changes). */
  restore(): void {
    for (const arm of this.arms) {
      if (!arm.saved) continue;
      [arm.upper, arm.lower, arm.hand].forEach((bone, i) => bone.quaternion.copy(arm.saved![i]!));
      arm.saved = null;
    }
  }

  apply(active: boolean, dt: number, fade = 0.15): void {
    this.weight = THREE.MathUtils.clamp(this.weight + ((active ? 1 : -1) * dt) / fade, 0, 1);
    if (!this.weight) return;
    for (const arm of this.arms) {
      const { upper, lower, hand } = arm;
      arm.saved = [upper, lower, hand].map((bone) => bone.quaternion.clone());
      // Everything in chest space, so it doesn't matter where the character stands.
      const lowerRotation = upper.quaternion.clone().multiply(lower.quaternion);
      const handRotation = lowerRotation.clone().multiply(hand.quaternion);
      const root = upper.position;
      const elbow = lower.position.clone().applyQuaternion(upper.quaternion).add(root);
      const wrist = hand.position.clone().applyQuaternion(lowerRotation).add(elbow);
      // Where the same rotations put the wrist of the body the clip was made on.
      const clipWrist = lower.position.clone().setLength(arm.lengths[0]).applyQuaternion(upper.quaternion).add(arm.shoulder);
      clipWrist.add(hand.position.clone().setLength(arm.lengths[1]).applyQuaternion(lowerRotation));
      const target = wrist.clone().lerp(clipWrist, this.weight);

      const a = lower.position.length();
      const b = hand.position.length();
      const line = target.clone().sub(root);
      const distance = THREE.MathUtils.clamp(line.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
      line.normalize();
      const out = elbow.clone().sub(root);
      out.addScaledVector(line, -out.dot(line));
      if (out.lengthSq() < 1e-8) out.set(0, -1, 0).addScaledVector(line, line.y);
      out.normalize();
      const along = (a * a - b * b + distance * distance) / (2 * distance);
      const newElbow = line.clone().multiplyScalar(along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
      const newWrist = line.clone().multiplyScalar(distance);

      const turn = new THREE.Quaternion().setFromUnitVectors(elbow.sub(root).normalize(), newElbow.clone().normalize());
      upper.quaternion.premultiply(turn);
      const forearm = hand.position.clone().applyQuaternion(upper.quaternion.clone().multiply(lower.quaternion)).normalize();
      const bend = new THREE.Quaternion().setFromUnitVectors(forearm, newWrist.sub(newElbow).normalize());
      const lowerWorld = bend.multiply(upper.quaternion.clone().multiply(lower.quaternion));
      lower.quaternion.copy(upper.quaternion).invert().multiply(lowerWorld);
      hand.quaternion.copy(lowerWorld).invert().multiply(handRotation);
    }
  }
}
