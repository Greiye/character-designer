/** The low-poly soldier's helmet: a ten-sided shell with rails, a mount and a headset. Design space. */
import * as THREE from 'three';
import type { ThreeBinding } from '../../renderers/three/types';
import { ANCHORS, HEAD_R, HEAD_SCALE, HEAD_Y, at, group, mesh, pair, procedural } from './design';

type Row = THREE.Vector3[];

/** Flat strips as one geometry. Each strip is rows of points (all rows equally long); u runs along a row, v from the first row to the last. */
function strips(list: { rows: Row[]; v0?: number; v1?: number }[]): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const { rows, v0 = 0, v1 = 1 } of list) {
    const first = position.length / 3;
    const n = rows[0]!.length;
    rows.forEach((row, i) => {
      row.forEach((p, k) => {
        position.push(p.x, p.y, p.z);
        uv.push(k / (n - 1), v0 + ((v1 - v0) * i) / (rows.length - 1));
      });
      if (!i) return;
      for (let k = 0; k < n - 1; k++) {
        const a = first + (i - 1) * n + k;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const HELMET_SIDES = 10;
/** Size against the head, just over the tucked-in hair. */
const HELMET_R = HEAD_R * 1.36;

/** Rings from the top of the helmet to its edge, which is high over the brow and low over the ears and neck. */
function helmetShell(): { shell: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const point = (k: number, i: number, r: number) => {
    const a = (i / HELMET_SIDES) * Math.PI * 2;
    const front = (1 + Math.cos(a)) / 2;
    const phi = k * Math.PI * (0.63 - 0.22 * front * front);
    return new THREE.Vector3(Math.sin(a) * Math.sin(phi), Math.cos(phi), Math.cos(a) * Math.sin(phi)).multiplyScalar(HELMET_R * r);
  };
  const ring = (k: number, r = 1): Row => Array.from({ length: HELMET_SIDES + 1 }, (_, i) => point(k, i, r));
  return {
    shell: strips([{ rows: [ring(0.02), ring(0.4), ring(0.75), ring(1)] }]),
    edge: strips([{ rows: [ring(1), ring(1.04, 0.9)] }]),
  };
}

export const HELMETS: Record<string, ThreeBinding> = {
  'hat.helmet': procedural((ctx) => {
    const plate = ctx.material('armor', { shade: 0.82 });
    const light = ctx.material('armor');
    const dark = ctx.material('armor', { shade: 0.35 });
    const { shell, edge } = helmetShell();
    const dome = group(mesh(shell, plate), mesh(edge, dark));
    dome.position.set(0, HEAD_Y + 0.03, 0.01);
    dome.scale.copy(HEAD_SCALE).multiply(new THREE.Vector3(1.03, 1, 1.06));
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, tilt = 0) => {
      const b = mesh(new THREE.BoxGeometry(w, h, d), material);
      b.position.set(x, HEAD_Y + y, z);
      b.rotation.x = tilt;
      return b;
    };
    // Mount over the brow, rails along the sides, headset on both ears and a microphone on one.
    const g = group(
      dome,
      box(0.17, 0.13, 0.05, dark, 0, 0.3, HELMET_R * 0.87, -0.5),
      box(0.09, 0.09, 0.05, light, 0, 0.3, HELMET_R * 0.93, -0.5),
      pair((side) => {
        const rail = box(0.04, 0.06, 0.26, dark, side * HELMET_R * 0.97, 0.09, 0, 0.12);
        const cup = mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.1, 6), light);
        cup.rotation.z = -side * (Math.PI / 2);
        cup.position.set(side * (HELMET_R + 0.01), HEAD_Y - 0.1, 0);
        return group(rail, cup);
      }),
    );
    const from = new THREE.Vector3(HELMET_R, HEAD_Y - 0.16, 0.06);
    const to = new THREE.Vector3(0.17, HEAD_Y - 0.26, HEAD_R * 1.12);
    const boom = mesh(new THREE.BoxGeometry(0.022, 0.022, from.distanceTo(to)), dark);
    boom.position.copy(from).add(to).multiplyScalar(0.5);
    boom.lookAt(to);
    g.add(boom, box(0.07, 0.05, 0.05, dark, 0.15, -0.26, HEAD_R * 1.12));
    for (const child of g.children) at(ANCHORS.crown, child);
    return g;
  }, undefined, 'crown'),
};
