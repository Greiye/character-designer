/** The soldier's helmet for the realistic look: a smooth shell with rails, a mount, and a headset with a microphone. */
import * as THREE from 'three';
import type { BuildContext, ThreeBinding } from '../../renderers/three/types';
import { ANCHORS, HEAD_R, HEAD_SCALE, HEAD_Y, at, group, mesh, pair, procedural } from '../placeholder/three';

/** Size against the head, just over the flattened hair. */
const SIZE = HEAD_SCALE.clone().multiply(new THREE.Vector3(1.02, 1, 1.1)).multiplyScalar(HEAD_R * 1.32);
const CENTER = new THREE.Vector3(0, HEAD_Y + 0.045, -0.012);

const smooth = (x: number, from: number, to: number) => THREE.MathUtils.smoothstep(x, from, to);

/** How far down the edge is, as an angle from the top: over the brow in front, up around the ears, low on the neck. */
function edgeAt(turn: number): number {
  const a = Math.abs(turn); // 0 in front, PI at the back
  const front = 0.425 + 0.035 * smooth(a, 0.35, 0.95);
  const ear = 0.07 * smooth(a, 0.75, 1.15);
  const back = 0.105 * smooth(a, 1.75, 2.2);
  return Math.PI * (front + ear + back);
}

/** A point of the shell. `down` runs from 0 at the top to 1 at the edge, `lift` is a thickness outward. */
function shellPoint(down: number, turn: number, lift = 0): THREE.Vector3 {
  const phi = down * edgeAt(turn);
  const d = new THREE.Vector3(Math.sin(turn) * Math.sin(phi), Math.cos(phi), Math.cos(turn) * Math.sin(phi));
  // Fuller at the back and flatter on top than an egg.
  const p = d.clone().multiply(SIZE);
  p.y *= 1 - 0.05 * smooth(d.y, 0.55, 1);
  p.z -= 0.022 * smooth(-d.z, 0.1, 0.9);
  return p.addScaledVector(d, lift).add(CENTER);
}

/** Closed rings of points, joined into a surface. */
function loft(rings: THREE.Vector3[][], closed: boolean): THREE.BufferGeometry {
  const n = rings[0]!.length;
  const index: number[] = [];
  for (let r = 1; r < rings.length; r++) {
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [(r - 1) * n + i, (r - 1) * n + ((i + 1) % n)];
      index.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(rings.flat());
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function shell(): THREE.BufferGeometry {
  const turns = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2 - Math.PI);
  const ring = (down: number, lift: number) => turns.map((t) => shellPoint(down, t, lift));
  const dome = Array.from({ length: 22 }, (_, i) => ring(0.004 + (0.985 * i) / 21, 0));
  // A rolled edge, then a little of the inside.
  return loft([...dome, ring(0.99, 0.006), ring(1.005, 0.009), ring(1.02, 0.004), ring(1.02, -0.012), ring(0.99, -0.02), ring(0.9, -0.024)], true);
}

/** A plate lying on the shell, with beveled sides. Its corners are cut by `corner` (0 to 1). */
function shellPlate(turn: [number, number], down: [number, number], height: number, corner = 0.25, n = 14): THREE.BufferGeometry {
  const outline: [number, number][] = [];
  const c = corner;
  for (const [ax, ay, bx, by] of [
    [-1 + c, -1, 1 - c, -1], [1 - c, -1, 1, -1 + c], [1, -1 + c, 1, 1 - c], [1, 1 - c, 1 - c, 1],
    [1 - c, 1, -1 + c, 1], [-1 + c, 1, -1, 1 - c], [-1, 1 - c, -1, -1 + c], [-1, -1 + c, -1 + c, -1],
  ] as const) for (let i = 0; i < n; i++) outline.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
  const point = ([u, v]: [number, number], k: number, lift: number) =>
    shellPoint(down[0] + ((down[1] - down[0]) * (v * k + 1)) / 2, turn[0] + ((turn[1] - turn[0]) * (u * k + 1)) / 2, lift);
  const ring = (k: number, lift: number) => outline.map((p) => point(p, k, lift)).reverse();
  return loft([ring(1, -0.004), ring(1, height * 0.7), ring(0.985, height * 0.92), ring(0.95, height), ring(0.6, height), ring(0.3, height), ring(0.01, height)], true);
}

function headset(side: 1 | -1, cupMaterial: THREE.Material, dark: THREE.Material): THREE.Object3D {
  const profile = [[0, 0.052], [0.05, 0.052], [0.066, 0.046], [0.072, 0.034], [0.09, 0.026], [0.1, 0.01], [0.1, -0.02], [0.088, -0.032]] as const;
  const cup = mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)).reverse(), 40), cupMaterial);
  const cushion = mesh(new THREE.TorusGeometry(0.078, 0.026, 12, 40), dark);
  cushion.rotation.x = Math.PI / 2;
  cushion.position.y = -0.036;
  const ear = group(cup, cushion);
  ear.rotation.z = -side * (Math.PI / 2 - 0.06);
  ear.scale.set(1.18, 1, 1); // taller than wide
  ear.position.set(side * (HEAD_R * 1.12), HEAD_Y - 0.085, -0.02);
  // The arm it hangs on, from the rail.
  const from = shellPoint(0.8, side * 1.62, 0.02);
  const to = new THREE.Vector3(side * (HEAD_R * 1.12 + 0.05), HEAD_Y - 0.06, -0.02);
  const middle = from.clone().lerp(to, 0.5).add(new THREE.Vector3(side * 0.03, 0, 0));
  const arm = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, middle, to]), 16, 0.013, 10), dark);
  return group(ear, arm);
}

function microphone(dark: THREE.Material): THREE.Object3D {
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(HEAD_R * 1.17, HEAD_Y - 0.13, 0.03),
    new THREE.Vector3(HEAD_R * 1.13, HEAD_Y - 0.19, 0.14),
    new THREE.Vector3(HEAD_R * 0.86, HEAD_Y - 0.245, 0.3),
    new THREE.Vector3(HEAD_R * 0.45, HEAD_Y - 0.255, 0.4),
  ]);
  const boom = mesh(new THREE.TubeGeometry(path, 40, 0.008, 10), dark);
  const tip = mesh(new THREE.CapsuleGeometry(0.02, 0.03, 8, 20), dark);
  tip.position.copy(path.getPoint(1));
  tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.getTangent(1));
  return group(boom, tip);
}

function build(ctx: BuildContext): THREE.Object3D {
  const armor = (shade: number, roughness: number) => {
    const material = ctx.material('armor', { shade }) as THREE.MeshStandardMaterial;
    material.roughness = roughness;
    material.side = THREE.DoubleSide;
    return material;
  };
  const paint = armor(0.9, 0.62);
  const light = armor(1, 0.6);
  const dark = armor(0.24, 0.7);
  const felt = armor(0.6, 0.95);
  const g = group(
    mesh(shell(), paint),
    // Brow mount: a plate, a block and its slot.
    mesh(shellPlate([-0.2, 0.2], [0.6, 0.9], 0.014), dark),
    mesh(shellPlate([-0.11, 0.11], [0.66, 0.84], 0.034, 0.2), light),
    mesh(shellPlate([-0.05, 0.05], [0.7, 0.8], 0.038, 0.2), dark),
    // Patches of felt on top and at the back.
    mesh(shellPlate([-0.55, 0.55], [0.26, 0.5], 0.004, 0.2), felt),
    mesh(shellPlate([Math.PI - 0.42, Math.PI + 0.42], [0.42, 0.68], 0.004, 0.15), felt),
    pair((side) => {
      const span = (from: number, to: number): [number, number] => (side > 0 ? [from, to] : [-to, -from]);
      return group(
        mesh(shellPlate(span(1.12, 1.95), [0.77, 0.93], 0.017, 0.2, 24), dark),
        mesh(shellPlate(span(1.17, 1.9), [0.815, 0.885], 0.025, 0.1, 24), light),
        mesh(shellPlate(span(0.75, 1.35), [0.36, 0.62], 0.004, 0.2), felt),
        headset(side, light, dark),
      );
    }),
    microphone(dark),
  );
  for (const child of g.children) at(ANCHORS.crown, child);
  return g;
}

export const HELMETS: Record<string, ThreeBinding> = { 'hat.helmet': procedural(build, undefined, 'crown') };
