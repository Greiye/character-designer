/** What races add in the stylized look: pointed ears on the cage, and horns, tusks, cat ears and tails on the bones. */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import { springJoint } from '../../renderers/three/springs';
import { racePieces, type RacePiece } from '../placeholder/races';
import type { BodyInfo } from './human';

const smooth = (v: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Pulls the ears of the cage to a point, `tip` centimeters out, up and back; `null` lays them flat under the fur. */
export function shapeEars(p: Float32Array, rest: Float32Array, info: BodyInfo, tip: readonly [number, number, number] | null): void {
  const [ex, ey, ez] = info.lobe;
  for (let i = 0; i < rest.length; i += 3) {
    const x = Math.abs(rest[i]!);
    const [y, z] = [rest[i + 1]!, rest[i + 2]!];
    if (x < ex - 0.004 || y < ey - 0.02 || y > ey + 0.08 || z < ez - 0.04 || z > ez + 0.02) continue;
    const side = Math.sign(rest[i]!);
    const free = smooth(x, ex - 0.002, ex + 0.007); // 0 where the ear meets the head
    if (!tip) {
      p[i] = side * Math.min(Math.abs(p[i]!), ex - 0.004);
      continue;
    }
    const up = Math.min(1, Math.max(0, (y - ey) / 0.064));
    const k = free * up ** 1.7;
    p[i] = p[i]! + side * tip[0] * 0.01 * k;
    p[i + 1] = p[i + 1]! + tip[1] * 0.01 * k;
    p[i + 2] = p[i + 2]! + tip[2] * 0.01 * k - (z - ez + 0.008) * 0.75 * free * up ** 3; // narrow at the tip
  }
}

/** The pack is less chunky than the low-poly one the sizes are written for. */
const THICK = 0.0074;
const SIDES = 16;

function material(piece: RacePiece): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: piece.color ?? '#ffffff', roughness: piece.tint ? 0.75 : 0.45, metalness: 0 });
  if (piece.tint) Object.assign(m.userData, { tintChannel: piece.tint, shade: piece.shade ?? 1 });
  return m;
}

interface Stop {
  at: THREE.Vector3;
  size: [number, number];
}

/** A smooth tapered tube through the stops from `from` to `to`, relative to `origin`. */
function horn(stops: readonly Stop[], out: THREE.Vector3, origin: THREE.Vector3, from = 0, to = stops.length - 1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(stops.map((s) => s.at));
  const sizes = new THREE.CatmullRomCurve3(stops.map((s) => new THREE.Vector3(s.size[0], s.size[1], 0)));
  const last = stops.length - 1;
  const rows = (to - from) * 6;
  const position: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = (from + ((to - from) * r) / rows) / last;
    const [c, d, s] = [curve.getPoint(t), curve.getTangent(t), sizes.getPoint(t)];
    const side = d.clone().cross(out).normalize();
    const up = side.clone().cross(d).normalize();
    for (let k = 0; k <= SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      const p = c.clone().addScaledVector(side, Math.cos(a) * Math.max(0, s.x)).addScaledVector(up, Math.sin(a) * Math.max(0, s.y)).sub(origin);
      position.push(p.x, p.y, p.z);
      if (r < rows && k < SIDES) {
        const i = r * (SIDES + 1) + k;
        index.push(i, i + 1, i + SIDES + 1, i + 1, i + SIDES + 2, i + SIDES + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const mesh = (geometry: THREE.BufferGeometry, m: THREE.Material) => {
  const o = new THREE.Mesh(geometry, m);
  o.castShadow = o.receiveShadow = true;
  return o;
};

/** The race's pieces for one bone, in that bone's space. `below` scales heights under the eyes, for a head with a higher mouth. */
export function raceMeshes(character: CharacterData, info: BodyInfo, on: RacePiece['on'], below = 1, jaw = 1): THREE.Group {
  const group = new THREE.Group();
  group.name = 'race';
  const joint = new THREE.Vector3(...info.joints[on]!);
  const half = [(info.headMax[0] - info.headMin[0]) / 2, info.top - info.eye[1], (info.headMax[2] - info.headMin[2]) / 2] as const;
  const middle = new THREE.Vector3(0, info.eye[1], (info.headMax[2] + info.headMin[2]) / 2);
  for (const piece of racePieces(character)) {
    if (piece.on !== on) continue;
    for (const side of piece.both ? [1, -1] : [1]) {
      const out = new THREE.Vector3(...piece.out);
      const stops = piece.path.map(([x, y, z, w, t]): Stop => {
        const at = on === 'head' ? new THREE.Vector3(x * half[0] * side * (y < 0 ? jaw : 1), y * half[1] * (y < 0 ? below : 1), z * half[2]).add(middle) : new THREE.Vector3(x, y, z).multiplyScalar(0.01).add(joint);
        return { at: at.sub(joint), size: [w * THICK, t * THICK] };
      });
      const m = material(piece);
      m.side = THREE.DoubleSide;
      if (!piece.sway) {
        group.add(mesh(horn(stops, out, new THREE.Vector3()), m));
        continue;
      }
      // One link per stop; a ball at each joint hides the seam when it bends.
      let parent: THREE.Object3D = group;
      let origin = new THREE.Vector3();
      for (let i = 0; i < stops.length - 1; i++) {
        const { at, size } = stops[i]!;
        const link = i ? springJoint(1, { stiffness: 13, drag: 0.22, gravity: 0.1, collide: false, maxAngle: 0.5 }) : new THREE.Group();
        if (i) {
          const axis = stops[i + 1]!.at.clone().sub(at);
          Object.assign(link.userData.spring, { length: axis.length(), axis: axis.normalize().toArray() });
        }
        link.position.copy(at).sub(origin);
        link.add(mesh(horn(stops, out, at, i, i + 1), m));
        if (size[0] === size[1]) link.add(mesh(new THREE.SphereGeometry(size[0] * 0.99, 16, 12), m));
        parent.add(link);
        parent = link;
        origin = at;
      }
    }
  }
  return group;
}
