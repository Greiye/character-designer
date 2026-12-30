/** Bones for what the maker moves without any: long hair, which sways in a shader there, and eyeballs. */
import * as THREE from 'three';
import { springData } from '../renderers/three/springs';
import type { Piece } from './pieces';
import type { ExportRig } from './skeleton';

/** Chains around the head. */
const AROUND = 8;
/** Meters of loose hair per bone, and how little needs none. */
const LINK = 0.09;
const SHORT = 0.06;
const SPRING = { stiffness: 9, drag: 0.2, gravity: 0.06, hitRadius: 0.012 };

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Hair that hangs free gets chains of spring bones, each for the locks on its side of the head. Changes the pieces' bones in place. */
export function hangHair(rig: ExportRig, pieces: readonly Piece[]): number {
  const head = rig.find('head');
  const loose = pieces.filter((p) => p.geometry.getAttribute('flex') && !/beard|brow/.test(p.name));
  if (head < 0 || !loose.length) return 0;
  const { x: cx, z: cz } = rig.bones[head]!.at;
  const free: { piece: Piece; v: number; x: number; y: number; z: number; turn: number }[] = [];
  for (const piece of loose) {
    const flex = piece.geometry.getAttribute('flex');
    for (let v = 0; v < flex.count; v++) {
      if (flex.getX(v) <= 0) continue;
      const [x, y, z] = [piece.position[v * 3]!, piece.position[v * 3 + 1]!, piece.position[v * 3 + 2]!];
      free.push({ piece, v, x, y, z, turn: ((Math.atan2(x - cx, z - cz) / (2 * Math.PI)) * AROUND + AROUND) % AROUND });
    }
  }
  const top = free.reduce((m, f) => Math.max(m, f.y), -Infinity);
  const chains = Array.from({ length: AROUND }, (_, side): { first: number; count: number; link: number } | null => {
    const own = free.filter((f) => Math.round(f.turn) % AROUND === side);
    const low = own.reduce((m, f) => Math.min(m, f.y), Infinity);
    const long = top - low;
    if (own.length < 3 || long < SHORT) return null;
    const count = Math.min(5, Math.max(1, Math.round(long / LINK)));
    const link = long / count;
    let last: THREE.Vector3 | null = null;
    const points = Array.from({ length: count + 1 }, (_, k) => {
      const y = top - k * link;
      const near = own.filter((f) => Math.abs(f.y - y) < link / 2);
      const at: THREE.Vector3 = near.length
        ? near.reduce((s, f) => s.add(new THREE.Vector3(f.x, 0, f.z)), new THREE.Vector3()).divideScalar(near.length)
        : (last?.clone() ?? new THREE.Vector3(cx, 0, cz));
      return (last = at.setY(y));
    });
    const first = rig.bones.length;
    for (let k = 0; k < count; k++) {
      const way = points[k + 1]!.clone().sub(points[k]!);
      const length = way.length();
      rig.bones.push({
        name: `hair_${side + 1}_${k + 1}`, parent: k ? first + k - 1 : head, at: points[k]!, from: new THREE.Object3D(),
        spring: springData(length, { ...SPRING, axis: way.normalize().toArray() }),
      });
    }
    return { first, count, link };
  });
  for (const { piece, v, y, turn } of free) {
    const shares = new Map<number, number>();
    const add = (bone: number, w: number) => w > 1e-4 && shares.set(bone, (shares.get(bone) ?? 0) + w);
    const own = (w: number) => {
      for (let k = 0; k < 4; k++) add(piece.joints[v * 4 + k]!, piece.weights[v * 4 + k]! * w);
    };
    const [side, t] = [Math.floor(turn), smooth(turn % 1)];
    for (const [s, share] of [[side % AROUND, 1 - t], [(side + 1) % AROUND, t]] as const) {
      const chain = chains[s];
      if (!chain) {
        own(share);
        continue;
      }
      const down = (top - y) / chain.link;
      /** How far past joint `k` it is, blended around the joint. */
      const past = (k: number) => (k >= chain.count ? 0 : k ? smooth((down - k + 0.3) / 0.6) : smooth(down / 0.5));
      own(share * (1 - past(0)));
      for (let k = 0; k < chain.count; k++) add(chain.first + k, share * (past(k) - past(k + 1)));
    }
    const most = [...shares].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = most.reduce((s, [, w]) => s + w, 0);
    for (let k = 0; k < 4; k++) {
      piece.joints[v * 4 + k] = most[k]?.[0] ?? 0;
      piece.weights[v * 4 + k] = (most[k]?.[1] ?? 0) / total;
    }
  }
  return chains.filter(Boolean).length;
}

/** Eyeballs get the bones that apps turn to look around. */
export function eyeBones(rig: ExportRig, pieces: readonly Piece[]): void {
  const head = rig.find('head');
  if (head < 0) return;
  for (const mesh of new Set(pieces.filter((p) => /^eye\.[lr]$/.test(p.mesh.name)).map((p) => p.mesh))) {
    const at = rig.place(mesh);
    const bone = rig.bones.length;
    rig.bones.push({ name: at.x > 0 ? 'leftEye' : 'rightEye', parent: head, at, from: new THREE.Object3D() });
    for (const { joints, weights } of pieces.filter((p) => p.mesh === mesh)) for (let i = 0; i < joints.length; i++) (joints[i] = i % 4 ? 0 : bone), (weights[i] = i % 4 ? 0 : 1);
  }
}

/** Blinking with one eye, from blinking with both. The character's left is +x. */
export function winks(piece: Piece): Piece {
  const both = piece.states.get('blink');
  if (!both) return piece;
  const { position, index } = piece;
  const states = new Map(piece.states);
  // Where every triangle has corners of its own it stays whole.
  const whole = index.length === position.length / 3 && index.every((v, i) => v === i);
  for (const [name, x] of [['blinkLeft', 1], ['blinkRight', -1]] as const) {
    states.set(name, both.map((to, i) => {
      const v = Math.floor(i / 3);
      const t = v - (v % 3);
      const side = whole ? both[t * 3]! + both[t * 3 + 3]! + both[t * 3 + 6]! : position[v * 3]!;
      return side * x > 0 ? to : position[i]!;
    }));
  }
  return { ...piece, states };
}
