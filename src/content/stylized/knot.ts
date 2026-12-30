/** The knot of half-up hair in the stylized look: strands wound into a bun behind the crown, with the ends sticking out. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BodyInfo } from './human';

/** A strand along `points`, `r` thick at its widest, dark in the grooves between the hairs. */
function strand(points: THREE.Vector3[], r: number, taper: (t: number) => number, seed: number): THREE.BufferGeometry {
  const [along, around] = [points.length * 6, 14];
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, along, 1, around, false);
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  const color = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const [row, col] = [Math.floor(i / (around + 1)), (i % (around + 1)) % around];
    const groove = 0.5 + 0.5 * Math.sin(col * 2.4 + seed + 0.12 * row);
    n.fromBufferAttribute(normal, i);
    p.fromBufferAttribute(position, i).addScaledVector(n, -1 + r * taper(row / along) * (0.88 + 0.12 * groove));
    position.setXYZ(i, p.x, p.y, p.z);
    color.fill(0.62 + 0.42 * groove, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

/** In the head bone's space. */
export function hairKnot(info: BodyInfo): THREE.Mesh {
  const [, headY, headZ] = info.joints.head!;
  const center = new THREE.Vector3(0, info.eye[1] + 0.062 - headY, info.headMin[2] - 0.022 - headZ);
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).add(center);
  const parts: THREE.BufferGeometry[] = [];
  // Two turns, one inside the other.
  for (const [radius, r, z, turn] of [[0.024, 0.0175, 0.008, 0], [0.012, 0.0165, -0.008, 2]] as const) {
    const loop = Array.from({ length: 11 }, (_, i) => {
      const a = turn + (i / 9) * Math.PI * 2;
      return at(Math.cos(a) * radius, Math.sin(a) * radius * 0.92, z - 0.0012 * i);
    });
    parts.push(strand(loop, r, (t) => Math.min(1, 0.35 + 5 * t, 0.35 + 5 * (1 - t)), turn));
  }
  // The ends.
  const ends = [[[0.008, 0.018, 0.004], [0.022, 0.05, -0.004], [0.046, 0.066, -0.016]], [[-0.006, 0.018, 0.004], [-0.018, 0.046, -0.008], [-0.044, 0.056, -0.026]], [[0, 0.016, -0.006], [0.004, 0.044, -0.02], [-0.004, 0.056, -0.044]]] as const;
  ends.forEach((path, i) => parts.push(strand(path.map(([x, y, z]) => at(x, y, z)), 0.0095, (t) => Math.max(0.03, 1 - t ** 1.6), i)));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  Object.assign(material.userData, { tintChannel: 'hair', shade: 1 });
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  for (const g of parts) g.dispose();
  mesh.name = 'knot';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
