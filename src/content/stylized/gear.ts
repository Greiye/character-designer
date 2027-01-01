/** The salvager backpack and the tool belt on the stylized bodies: solid objects placed on each body's own back, hips and thigh. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterData, PieceId } from '../../core';
import type { BuildContext, ThreeBinding } from '../../renderers/three/types';
import { bareThigh, beltTools, salvagerPack } from '../scavenger/pack';
import { Kit, assemble } from '../scavenger/solids';
import type { BodyInfo } from './human';

type Vec3 = [number, number, number];
/** A body at rest, meters. */
export interface Measured {
  info: BodyInfo;
  cage: Float32Array;
}

/** Room for clothes, from the skin: a jacket on the back, trousers under a belt, and loose on the thigh. The cage is wider than the thigh inside it. */
const ROOM = { back: 0.026, belt: 0.03, thigh: 0.02, cage: 0.87 };
/** Heights over the hip joint, and the share of the way from hip to knee. */
const BELT = 0.055;
const THIGH = 0.52;

/** The bag hangs from this point of the chest; its anchor follows that bone. */
export const packAnchor = (info: BodyInfo): Vec3 => info.joints.chest!;

const wearing = ({ piecesOff }: CharacterData) => (piece: PieceId): boolean => !piecesOff?.includes(piece);

function* near(cage: Float32Array, y: number, reach: number): Generator<Vec3> {
  for (let i = 0; i < cage.length; i += 3) if (Math.abs(cage[i + 1]! - y) < reach) yield [cage[i]!, cage[i + 1]!, cage[i + 2]!];
}

/** How far the body reaches from its middle toward `turn`, 0 in front and a quarter turn on the left. */
function reachAt(cage: Float32Array, y: number, turn: number): number {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  let far = 0;
  for (const [x, , z] of near(cage, y, 0.022)) if (x * s + z * c > 0.92 * Math.hypot(x, z)) far = Math.max(far, x * s + z * c);
  return far;
}

/** Turns objects that each follow one bone into meshes the renderer hangs on the skeleton, one per material. */
function onBones(pieces: readonly { bone: string; object: THREE.Object3D }[]): THREE.Group {
  const bones = [...new Set(pieces.map((p) => p.bone))];
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const { bone, object } of pieces) {
    object.updateMatrixWorld(true);
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.applyMatrix4(mesh.matrixWorld);
      const n = g.getAttribute('position').count;
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : bones.indexOf(bone))), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
      const material = mesh.material as THREE.Material;
      byMaterial.set(material, [...(byMaterial.get(material) ?? []), g]);
    });
  }
  return assemble(...[...byMaterial].map(([material, list]) => {
    const mesh = new THREE.SkinnedMesh(mergeGeometries(list), material);
    mesh.userData.wornBones = bones;
    mesh.frustumCulled = false;
    return mesh;
  }));
}

/** `measure` gives the body a character has, and `key` changes with it. */
export function scavengerGear(measure: (character: CharacterData) => Measured, key: (character: CharacterData) => string): Record<string, ThreeBinding> {
  const variantKey = (character: CharacterData) => [key(character), character.parts.chest, bareThigh(character.parts.bottom), ...(character.piecesOff ?? [])].join();
  const make = (build: (ctx: BuildContext, body: Measured) => THREE.Object3D, anchor?: string): ThreeBinding => ({
    kind: 'procedural', variantKey, ...(anchor ? { anchor } : {}), build: (ctx) => build(ctx, measure(ctx.character)),
  });
  return {
    'back.salvager': make((ctx, { info, cage }) => {
      const on = wearing(ctx.character);
      const [, ay, az] = packAnchor(info);
      const y = info.joints.neck![1] - 0.215;
      let back = 0;
      for (const [x, , z] of near(cage, y + 0.04, 0.1)) if (Math.abs(x) < 0.09) back = Math.min(back, z);
      const { chest } = ctx.character.parts;
      const plate = !chest || chest === 'chest.apron' ? 0 : on(chest === 'chest.plates' ? 'plates.back' : 'chest.back') ? 0.028 : 0.01;
      const pack = salvagerPack(new Kit(ctx, true), on);
      pack.position.set(0, y - ay, back - ROOM.back - plate - az);
      return assemble(pack);
    }, 'back'),
    'belt.tools': make((ctx, { info, cage }) => {
      const hip = info.joints.leftUpperLeg!;
      const knee = info.joints.leftLowerLeg!;
      const [beltY, thighY] = [info.joints.hips![1] + BELT, hip[1] + (knee[1] - hip[1]) * THIGH];
      let [x0, x1, z0, z1] = [Infinity, 0, Infinity, -Infinity];
      for (const [x, , z] of near(cage, thighY, 0.03)) if (x > 0) [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)];
      const thigh = { x: (x1 - x0) / 2 + ROOM.thigh, z: ((z1 - z0) / 2) * ROOM.cage };
      const turns = { flashlight: 0.72, rope: -Math.PI / 2 + 0.1 };
      return onBones(beltTools(new Kit(ctx, true), wearing(ctx.character), bareThigh(ctx.character.parts.bottom) ? thigh : null).map(({ bone, place, object }) => {
        if (place === 'thigh') object.position.set(x1 + ROOM.thigh, thighY, (z0 + z1) / 2);
        else {
          const turn = turns[place];
          const r = reachAt(cage, beltY, turn) + ROOM.belt;
          object.position.set(Math.sin(turn) * r, beltY, Math.cos(turn) * r);
          object.rotation.y = turn;
        }
        return { bone, object };
      }));
    }),
  };
}
