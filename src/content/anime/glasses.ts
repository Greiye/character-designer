/** Glasses for the anime head: wide enough for its eyes, with arms that reach its ears. */
import * as THREE from 'three';
import type { BuildContext, ThreeBinding } from '../../renderers/three/types';
import { EYE_X, EYE_Y } from './head';

/** `eyes` is where the attach point sits, in centimeters on the head. */
export function animeGlasses(eyes: readonly [number, number, number], size: number): Record<string, ThreeBinding> {
  const make = (shades: boolean) => (ctx: BuildContext): THREE.Object3D => {
    const frame = ctx.material(null, { color: shades ? '#15151c' : '#2a2a2a' });
    const group = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: THREE.Vector3Tuple, turn = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...at);
      mesh.rotation.y = turn;
      group.add(mesh);
      return mesh;
    };
    const wire = (...points: THREE.Vector3Tuple[]) =>
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 16, 0.13, 8), frame, [0, 0, 0]);
    const [x, y, z, r] = [EYE_X + 0.05, EYE_Y - 0.35, 9.5, 2.6];
    for (const side of [1, -1]) {
      add(new THREE.TorusGeometry(r, 0.15, 10, 48), frame, [side * x, y, z], side * 0.22);
      if (shades) add(new THREE.CircleGeometry(r, 40), ctx.material(null, { color: '#15151c', unlit: true, opacity: 0.92 }), [side * x, y, z], side * 0.22);
      wire([side * (x + r * 0.97), y + 0.4, z - 0.65], [side * 7.3, y + 0.5, 6], [side * 8.1, y + 0.3, 1], [side * 7.9, y - 0.6, -2.4]);
    }
    wire([-x + r * 0.95, y + 0.7, z + 0.62], [0, y + 1.1, z + 0.95], [x - r * 0.95, y + 0.7, z + 0.62]);
    for (const child of group.children) child.position.sub(new THREE.Vector3(...eyes));
    group.scale.setScalar(size / 100);
    return new THREE.Group().add(group);
  };
  return {
    'acc.glasses': { kind: 'procedural', anchor: 'eyes', build: make(false) },
    'glasses.shades': { kind: 'procedural', anchor: 'eyes', build: make(true) },
  };
}
