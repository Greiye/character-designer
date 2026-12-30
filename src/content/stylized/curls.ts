/** The afro of the stylized look: a cloud of small round curls over the close-cut hair. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BodyInfo } from './human';

const COUNT = 420;

/** In the head bone's space. Under a hat only the curls below its rim are left. */
export function curlCloud(info: BodyInfo, hat: boolean): THREE.Mesh {
  const [, headY, headZ] = info.joints.head!;
  const [, eyeY] = info.eye;
  const half = new THREE.Vector3((info.headMax[0] - info.headMin[0]) / 2, info.top - eyeY, (info.headMax[2] - info.headMin[2]) / 2);
  const center = new THREE.Vector3(0, eyeY + 0.045, (info.headMax[2] + info.headMin[2]) / 2 - 0.012);
  const radii = new THREE.Vector3(half.x + 0.05, 0.118, half.z + 0.04);
  const curls: THREE.BufferGeometry[] = [];
  const ball = new THREE.IcosahedronGeometry(1, 2);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < COUNT; i++) {
    // Evenly over an egg, in two depths with a little disorder.
    const y = 1 - (2 * (i + 0.5)) / COUNT;
    const turn = i * 2.39996;
    const flat = Math.sqrt(1 - y * y);
    const [a, b] = [Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, Math.abs(Math.sin(i * 78.233) * 12543.123) % 1];
    const depth = 0.9 + 0.12 * a;
    const at = new THREE.Vector3(Math.sin(turn) * flat, y, Math.cos(turn) * flat).multiply(radii).multiplyScalar(depth).add(center);
    // Clear of the face and the neck.
    if (at.y < eyeY - 0.05) continue;
    if (at.z > center.z + 0.028 && at.y < eyeY + 0.082 - Math.max(0, Math.abs(at.x) - 0.075) * 1.4) continue;
    if (hat && at.y > eyeY + 0.005) continue;
    const size = 0.0165 + 0.006 * b;
    const curl = ball.clone().applyMatrix4(matrix.makeScale(size, size, size).setPosition(at.x, at.y - headY, at.z - headZ));
    const tone = 0.62 + 0.38 * Math.max(0, (y + 1) / 2) - 0.16 * (1 - a);
    curl.setAttribute('color', new THREE.BufferAttribute(new Float32Array(curl.getAttribute('position').count * 3).fill(tone), 3));
    curls.push(curl);
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  Object.assign(material.userData, { tintChannel: 'hair', shade: 1 });
  const mesh = new THREE.Mesh(mergeGeometries(curls), material);
  for (const g of [ball, ...curls]) g.dispose();
  mesh.name = 'curls';
  mesh.userData.exportSlack = 3;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
