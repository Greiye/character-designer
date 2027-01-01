/**
 * Shapes for the scavenger gear. Every piece is modeled once, in code, and
 * built `fine` for the stylized and anime looks or coarse for the low-poly
 * ones, which bake it into their own mesh.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { TileName } from '../lowpoly/atlas';
import type { BuildContext } from '../../renderers/three/types';

export type Point = readonly [x: number, y: number, z: number];
export const at3 = (p: Point): THREE.Vector3 => new THREE.Vector3(...p);

interface Surface {
  shade?: number;
  roughness?: number;
  metalness?: number;
  /** Surface pattern in the low-poly look. */
  tile?: TileName;
}

/** Shapes and materials for one piece. */
export class Kit {
  constructor(
    private readonly ctx: BuildContext,
    readonly fine: boolean,
  ) {}

  /** A tint channel, or a fixed color that starts with `#`. */
  paint(color: string, { shade, roughness = 0.85, metalness = 0, tile }: Surface = {}): THREE.Material {
    const fixed = color.startsWith('#');
    const material = this.ctx.material(fixed ? null : color, { ...(fixed ? { color } : {}), ...(shade === undefined ? {} : { shade }) });
    if (material instanceof THREE.MeshStandardMaterial) Object.assign(material, { roughness, metalness });
    if (this.fine) material.side = THREE.DoubleSide;
    if (tile) material.userData.tile = tile;
    return material;
  }

  /** More pieces around when fine. */
  around(coarse: number, fine: number): number {
    return this.fine ? fine : coarse;
  }

  put(geometry: THREE.BufferGeometry, material: THREE.Material, p: Point = [0, 0, 0], turn: Point = [0, 0, 0]): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...p);
    mesh.rotation.set(...turn);
    return mesh;
  }

  slab(w: number, h: number, d: number, round: number): THREE.BufferGeometry {
    return this.fine ? new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
  }

  /** An upright cylinder with softened rims. */
  drum(r: number, h: number, soft = 0.15 * Math.min(r, h)): THREE.BufferGeometry {
    if (!this.fine) return new THREE.CylinderGeometry(r, r, h, 7);
    const y = h / 2;
    const profile = [[0.0001, -y], [r - soft, -y], [r - soft * 0.3, -y + soft * 0.3], [r, -y + soft], [r, y - soft], [r - soft * 0.3, y - soft * 0.3], [r - soft, y], [0.0001, y]];
    return new THREE.LatheGeometry(profile.map(([x, v]) => new THREE.Vector2(x, v)), 32);
  }

  ring(r: number, tube: number): THREE.BufferGeometry {
    return new THREE.TorusGeometry(r, tube, this.around(4, 10), this.around(8, 40));
  }

  hose(points: readonly Point[], r: number, closed = false): THREE.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3(points.map(at3), closed);
    return new THREE.TubeGeometry(curve, this.around(points.length, points.length * 8), r, this.around(4, 10), closed);
  }

  /** A surface through rows of points, each row running to the character's left as seen from outside, rows from top to bottom. */
  sheet(rows: readonly (readonly THREE.Vector3[])[], closed = false): THREE.BufferGeometry {
    const n = rows[0]!.length;
    const index: number[] = [];
    for (let r = 1; r < rows.length; r++) {
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b] = [(r - 1) * n + i, (r - 1) * n + ((i + 1) % n)];
        index.push(a, a + n, b, b, a + n, b + n);
      }
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(rows.flat());
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

export const assemble = (...children: (THREE.Object3D | false)[]): THREE.Group => {
  const group = new THREE.Group();
  group.add(...children.filter((c): c is THREE.Object3D => !!c));
  return group;
};
