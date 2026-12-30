/** Stands a character the way VRM wants it: arms straight out, legs straight down, soles on the floor, nothing turned or stretched. */
import * as THREE from 'three';
import type { SpringCollider } from '../renderers/three/springs';
import type { Piece } from './pieces';
import type { ExportRig } from './skeleton';

/** Limbs by the bone at their other end. Hands have none and are measured. */
const LIMBS: Record<string, { to?: string; way: THREE.Vector3Tuple }> = Object.fromEntries(
  ([['left', 1], ['right', -1]] as const).flatMap(([side, x]) => [
    [`${side}UpperArm`, { to: `${side}LowerArm`, way: [x, 0, 0] }],
    [`${side}LowerArm`, { to: `${side}Hand`, way: [x, 0, 0] }],
    [`${side}Hand`, { way: [x, 0, 0] }],
    [`${side}UpperLeg`, { to: `${side}LowerLeg`, way: [0, -1, 0] }],
    [`${side}LowerLeg`, { to: `${side}Foot`, way: [0, -1, 0] }],
    [`${side}Foot`, { way: [0, 0, 0] }],
  ]),
);

/** The middle of what hangs on a bone alone. */
function middleOf(bone: number, pieces: readonly Piece[]): THREE.Vector3 | null {
  const sum = new THREE.Vector3();
  let count = 0;
  for (const { position, joints, weights } of pieces) {
    for (let i = 0; i < position.length / 3; i++) {
      if (joints[i * 4] !== bone || weights[i * 4]! < 0.9) continue;
      sum.x += position[i * 3]!;
      sum.y += position[i * 3 + 1]!;
      sum.z += position[i * 3 + 2]!;
      count++;
    }
  }
  return count ? sum.divideScalar(count) : null;
}

/**
 * Moves the bones of `rig` and bakes the pieces along, stretch included.
 * `turned` makes the character face -z, as VRM 0.x has it.
 */
export function standInT(rig: ExportRig, pieces: readonly Piece[], turned = false): { pieces: Piece[]; colliders(list: readonly SpringCollider[]): { bone: number; group: string; offset: THREE.Vector3; radius: number }[] } {
  const stretch = new THREE.Matrix4().makeScale(rig.stretch.x, rig.stretch.y, rig.stretch.z);
  const bones = rig.bones;
  const before = bones.map((b) => b.at.clone().applyMatrix4(stretch));
  const around = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turned ? Math.PI : 0);
  const turns: THREE.Quaternion[] = [];
  const matrices: THREE.Matrix4[] = [];
  bones.forEach((b, i) => {
    const limb = LIMBS[b.name];
    const turn = b.parent >= 0 ? turns[b.parent]!.clone() : new THREE.Quaternion();
    if (limb) {
      const way = new THREE.Vector3(...limb.way);
      const end = limb.to ? before[bones.findIndex((o) => o.name === limb.to)] : middleOf(i, pieces)?.applyMatrix4(stretch);
      const from = way.lengthSq() && end ? end.clone().sub(before[i]!) : null;
      // Palms keep facing down: hands only turn in the plane of the arms.
      if (from && !limb.to) from.z = 0;
      turn.identity();
      if (from && from.lengthSq() > 1e-8) turn.setFromUnitVectors(from.normalize(), way);
    }
    turns.push(turn);
    const at = b.parent >= 0 ? before[i]!.clone().applyMatrix4(matrices[b.parent]!) : before[i]!.clone();
    matrices.push(new THREE.Matrix4().makeRotationFromQuaternion(turn).setPosition(at.clone().sub(before[i]!.clone().applyQuaternion(turn))));
  });

  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const sum = new THREE.Vector3();
  const full = matrices.map((m) => m.clone().multiply(stretch));
  const straight = matrices.map((m) => new THREE.Matrix3().setFromMatrix4(m).multiply(new THREE.Matrix3().getNormalMatrix(stretch)));
  const moved = (from: Float32Array, piece: Piece, normals: boolean): Float32Array => {
    const out = new Float32Array(from.length);
    for (let i = 0; i < from.length / 3; i++) {
      p.fromArray(from, i * 3);
      sum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = piece.weights[i * 4 + k]!;
        if (!w) continue;
        const bone = piece.joints[i * 4 + k]!;
        sum.addScaledVector(normals ? q.copy(p).applyMatrix3(straight[bone]!) : q.copy(p).applyMatrix4(full[bone]!), w);
      }
      if (normals) sum.normalize();
      sum.toArray(out, i * 3);
    }
    return out;
  };
  const made = pieces.map((piece) => ({ ...piece, position: moved(piece.position, piece, false), normal: moved(piece.normal, piece, true), states: new Map([...piece.states].map(([name, to]) => [name, moved(to, piece, false)])) }));

  // Straight legs are longer: back onto the floor. Then turn around.
  let floor = Infinity;
  for (const { position } of made) for (let i = 1; i < position.length; i += 3) floor = Math.min(floor, position[i]!);
  const place = new THREE.Matrix4().makeRotationFromQuaternion(around).multiply(new THREE.Matrix4().makeTranslation(0, Number.isFinite(floor) ? -floor : 0, 0));
  for (const piece of made) {
    for (const points of [piece.position, ...piece.states.values()]) for (let i = 0; i < points.length; i += 3) p.fromArray(points, i).applyMatrix4(place).toArray(points, i);
    if (turned) for (let i = 0; i < piece.normal.length; i += 3) p.fromArray(piece.normal, i).applyQuaternion(around).toArray(piece.normal, i);
  }
  bones.forEach((b, i) => {
    b.at = before[i]!.clone().applyMatrix4(matrices[i]!).applyMatrix4(place);
    if (!b.spring) return;
    const axis = new THREE.Vector3(...(b.spring.axis ?? [0, -1, 0])).multiplyScalar(b.spring.length).applyMatrix4(stretch).applyQuaternion(turns[i]!).applyQuaternion(around);
    b.spring = { ...b.spring, length: axis.length(), axis: axis.normalize().toArray() };
  });
  rig.stretch.set(1, 1, 1);
  return {
    pieces: made,
    colliders: (list) => list.flatMap(({ position, radius, bone, group }) => {
      const index = bones.findIndex((b) => b.name === bone);
      if (index < 0) return [];
      return [{ bone: index, group: group ?? '', radius, offset: new THREE.Vector3(...position).applyMatrix4(full[index]!).applyMatrix4(place).sub(bones[index]!.at) }];
    }),
  };
}
