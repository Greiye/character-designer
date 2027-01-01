/** The salvager backpack and the tool belt: bags with things that come off one by one. Meters. */
import * as THREE from 'three';
import type { PieceId } from '../../core/types';
import { springJoint } from '../../renderers/three/springs';
import type { HumanoidBone } from '../humanoid/rig';
import { Kit, assemble } from './solids';

const { PI } = Math;
type Wears = (piece: PieceId) => boolean;
const DARK = '#2e3032';
const STEEL = '#8b8a84';

/** Built on the spot between the shoulder blades it lies against: -z is away from the back. */
export function salvagerPack(kit: Kit, on: Wears): THREE.Object3D {
  const canvas = kit.paint('straps', { roughness: 0.95, tile: 'leather' });
  const light = kit.paint('straps', { shade: 0.82, roughness: 0.95, tile: 'leather' });
  const web = kit.paint('straps', { shade: 0.5, tile: 'belt' });
  const steel = kit.paint(STEEL, { roughness: 0.4, metalness: 0.7, tile: 'metal' });
  const dark = kit.paint(DARK, { roughness: 0.6, tile: 'metal' });
  const accent = kit.paint('accent', { roughness: 0.6 });
  const parts: THREE.Object3D[] = [
    kit.put(kit.slab(0.29, 0.36, 0.15, 0.045), canvas, [0, -0.02, -0.075]),
    kit.put(kit.slab(0.305, 0.085, 0.17, 0.035), light, [0, 0.145, -0.082], [-0.06, 0, 0]),
    // Front pocket with its flap, and a sewn-on patch.
    kit.put(kit.slab(0.21, 0.17, 0.05, 0.02), light, [0, -0.095, -0.165]),
    kit.put(kit.slab(0.22, 0.05, 0.058, 0.015), canvas, [0, -0.02, -0.168]),
    kit.put(kit.slab(0.075, 0.06, 0.008, 0.003), kit.paint('armor', { roughness: 0.95 }), [-0.045, -0.115, -0.192], [0, 0, 0.12]),
    ...[1, -1].flatMap((side) => [
      kit.put(kit.slab(0.024, 0.2, 0.012, 0.004), web, [side * 0.085, 0.045, -0.172]),
      kit.put(kit.slab(0.036, 0.028, 0.02, 0.005), steel, [side * 0.085, 0.07, -0.18]),
    ]),
  ];
  if (on('salvager.roll')) {
    const roll = assemble(
      kit.put(kit.drum(0.062, 0.37, 0.02), kit.paint('armor', { roughness: 1, tile: 'knit' })),
      // Rolled edge at both ends.
      ...(kit.fine ? [1, -1].map((side) => kit.put(kit.ring(0.032, 0.006), kit.paint('armor', { shade: 0.65, roughness: 1 }), [0, side * 0.185, 0], [PI / 2, 0, 0])) : []),
      ...[1, -1].map((side) => kit.put(kit.drum(0.066, 0.022, 0.003), web, [0, side * 0.1, 0])),
    );
    roll.rotation.z = PI / 2;
    roll.position.set(0, 0.242, -0.085);
    parts.push(roll);
  }
  if (on('salvager.radio')) {
    parts.push(
      kit.put(kit.slab(0.058, 0.15, 0.09, 0.012), dark, [0.172, 0.055, -0.08]),
      kit.put(kit.slab(0.012, 0.05, 0.06, 0.003), steel, [0.203, 0.085, -0.08]),
      kit.put(kit.drum(0.014, 0.016), accent, [0.205, 0.03, -0.062], [0, 0, PI / 2]),
      kit.put(kit.drum(0.014, 0.016), steel, [0.205, 0.03, -0.1], [0, 0, PI / 2]),
      // A whip antenna that leans back.
      kit.put(kit.drum(0.011, 0.04), dark, [0.172, 0.145, -0.1]),
      kit.put(kit.hose([[0.172, 0.15, -0.1], [0.176, 0.3, -0.11], [0.188, 0.44, -0.135]], 0.0042), dark),
      kit.put(kit.drum(0.009, 0.026), accent, [0.188, 0.445, -0.136]),
    );
  }
  if (on('salvager.canteen')) {
    const x = -0.178;
    const bottle = kit.put(kit.drum(0.066, 0.055, 0.02), kit.paint('armor', { shade: 0.9, roughness: 0.55, metalness: 0.3, tile: 'metal' }), [x, -0.06, -0.078], [0, 0, PI / 2]);
    parts.push(
      bottle,
      kit.put(kit.drum(0.018, 0.035), steel, [x, 0.02, -0.078]),
      kit.put(kit.slab(0.062, 0.022, 0.145, 0.005), web, [x, -0.06, -0.078]),
    );
  }
  if (on('salvager.canister')) {
    const tank = assemble(
      kit.put(kit.drum(0.052, 0.25, 0.022), kit.paint('accent', { roughness: 0.5, metalness: 0.2, tile: 'metal' })),
      kit.put(kit.drum(0.018, 0.04), steel, [0, 0.14, 0]),
      kit.put(kit.ring(0.02, 0.005), dark, [0, 0.162, 0], [PI / 2, 0, 0]),
      ...[1, -1].map((side) => kit.put(kit.drum(0.0555, 0.02, 0.002), web, [0, side * 0.07, 0])),
    );
    tank.rotation.z = PI / 2;
    tank.position.set(0.01, -0.252, -0.08);
    parts.push(tank);
  }
  if (on('salvager.charm')) {
    // A hex nut and a tag on a cord from the right buckle.
    const swing = springJoint(0.1, { stiffness: 3, drag: 0.08, gravity: 1, collide: false, maxAngle: 0.9 });
    swing.position.set(-0.125, 0.055, -0.19);
    swing.add(
      kit.put(new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 4), dark, [0, -0.025, 0]),
      kit.put(new THREE.TorusGeometry(0.016, 0.0075, kit.around(4, 6), 6), steel, [0, -0.066, 0]),
      kit.put(kit.slab(0.022, 0.042, 0.005, 0.002), accent, [0.003, -0.1, -0.002], [0, 0, 0.08]),
    );
    parts.push(swing);
  }
  return assemble(...parts);
}

/** One thing on the belt: the bone that carries it, and which place on the body it hangs from. */
export interface Tool {
  bone: HumanoidBone;
  place: 'flashlight' | 'rope' | 'thigh';
  /** Built with +z away from the body. */
  object: THREE.Object3D;
}

/** Half the width and depth of the thigh where the pouch is strapped on. */
export interface Thigh {
  x: number;
  z: number;
}

export function beltTools(kit: Kit, on: Wears, thigh: Thigh | null): Tool[] {
  const canvas = kit.paint('straps', { roughness: 0.95, tile: 'leather' });
  const light = kit.paint('straps', { shade: 0.82, roughness: 0.95, tile: 'leather' });
  const web = kit.paint('straps', { shade: 0.55, tile: 'belt' });
  const steel = kit.paint(STEEL, { roughness: 0.4, metalness: 0.7, tile: 'metal' });
  const dark = kit.paint(DARK, { roughness: 0.5, metalness: 0.3, tile: 'metal' });
  const tools: Tool[] = [];
  if (on('tools.flashlight')) tools.push({ bone: 'hips', place: 'flashlight', object: assemble(
    kit.put(kit.slab(0.04, 0.07, 0.014, 0.004), web, [0, 0, 0.008]),
    kit.put(kit.drum(0.0165, 0.13, 0.004), dark, [0, -0.045, 0.03]),
    kit.put(kit.drum(0.025, 0.04, 0.005), dark, [0, 0.032, 0.03]),
    kit.put(kit.drum(0.0265, 0.01, 0.002), kit.paint('accent', { roughness: 0.5 }), [0, 0.022, 0.03]),
    kit.put(kit.drum(0.021, 0.006, 0.002), kit.paint('#f3ecd0', { roughness: 0.15 }), [0, 0.053, 0.03]),
    kit.put(kit.ring(0.021, 0.005), web, [0, -0.02, 0.03], [PI / 2, 0, 0]),
  ) });
  if (on('tools.rope')) {
    const rope = [kit.paint('#b59a6a', { roughness: 1, tile: 'knit' }), kit.paint('#a0855a', { roughness: 1, tile: 'knit' })];
    const coils = kit.fine ? [[0.074, 0.016, 0], [0.066, 0.027, 1], [0.078, 0.037, 1], [0.07, 0.047, 0]] : [[0.072, 0.02, 0], [0.072, 0.042, 1]];
    tools.push({ bone: 'hips', place: 'rope', object: assemble(
      ...coils.map(([r, z, c], i) => kit.put(kit.ring(r!, kit.fine ? 0.0095 : 0.014), rope[c!]!, [(i % 2) * 0.004, -0.075, z!], [0.05 * (i - 1), 0.04 * (i % 2), i])),
      kit.put(kit.slab(0.032, 0.075, 0.066, 0.008), web, [0, -0.008, 0.031]),
      kit.put(kit.slab(0.02, 0.02, 0.01, 0.003), steel, [0, 0.005, 0.066]),
    ) });
  }
  if (thigh && on('tools.thigh')) {
    const strap = (y: number) => {
      const band = kit.put(kit.fine ? new THREE.CylinderGeometry(1, 1, 0.026, 48, 1, true) : new THREE.CylinderGeometry(1, 1, 0.028, 10, 1, true), web, [-thigh.x - 0.002, y, 0]);
      band.scale.set(thigh.x + 0.006, 1, thigh.z + 0.006);
      return band;
    };
    // Its x runs along the outside of the leg once it is turned to face out.
    const bag = assemble(
      kit.put(kit.slab(0.12, 0.15, 0.048, 0.016), canvas, [0, 0, 0.026]),
      kit.put(kit.slab(0.13, 0.062, 0.058, 0.014), light, [0, 0.055, 0.028]),
      kit.put(kit.slab(0.026, 0.06, 0.01, 0.003), web, [0, 0.022, 0.058]),
      kit.put(kit.slab(0.034, 0.02, 0.014, 0.004), steel, [0, 0.008, 0.062]),
      kit.put(kit.slab(0.03, 0.15, 0.008, 0.003), web, [0, 0.14, 0.008]),
    );
    bag.rotation.y = PI / 2;
    tools.push({ bone: 'leftUpperLeg', place: 'thigh', object: assemble(bag, strap(0.035), strap(-0.05)) });
  }
  return tools;
}

/** Skirts leave no room for a strap around the thigh. */
export const bareThigh = (bottom: string | null | undefined): boolean => !/^bottom\.(robe|skirt|sarong|fullSkirt|midi|pencil|gown)$/.test(bottom ?? '');
