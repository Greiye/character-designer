/**
 * Low-poly things to hold, sit on and ride, sized for the Humanoid. Held
 * props are modeled with the grip at the origin, pointing along +Z, +Y up
 * (see `grips.ts`); seats and mounts stand on the ground at the character's
 * feet, facing +Z.
 */
import * as THREE from 'three';
import type { BuildContext, PropDef, PropMotion } from '../../renderers/three/types';
import { SEAT } from './actions';
import { BOW, GRIPS, RIFLE, type Grip } from './grips';

type Vec = THREE.Vector3Tuple;
const STEEL = '#c3cad3';
const GUN = '#3a3f47';
const GUN_DARK = '#24272d';
const WOOD = '#8a5a34';
const LEATHER = '#5b3a24';
const GOLD = '#d3a13f';

const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0]) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...at);
  m.rotation.set(...turn);
  parent.add(m);
  return m;
};
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
/** A rod along +Z. */
const rod = (r: number, length: number, sides = 6, tip = r) => new THREE.CylinderGeometry(tip, r, length, sides).rotateX(Math.PI / 2);
/** A tapered limb between two points. */
const limb = (parent: THREE.Object3D, material: THREE.Material, a: Vec, b: Vec, ra: number, rb: number, sides = 6) => {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const m = add(parent, new THREE.CylinderGeometry(rb, ra, from.distanceTo(to), sides), material, from.clone().lerp(to, 0.5).toArray());
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
};
const flat = (ctx: BuildContext, color: string) => ctx.material(null, { color });

const held = (g: Grip, build: PropDef['build'], animate?: PropDef['animate']): PropDef => ({
  bone: g.bone,
  position: g.position,
  quaternion: g.quaternion.toArray() as [number, number, number, number],
  build,
  ...(animate ? { animate } : {}),
});

function pistol(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, box(0.03, 0.036, 0.2), flat(ctx, GUN), [0, 0.055, 0.055]);
  add(g, box(0.026, 0.02, 0.16), flat(ctx, GUN_DARK), [0, 0.03, 0.055]);
  add(g, box(0.028, 0.11, 0.045), flat(ctx, GUN_DARK), [0, -0.02, -0.012], [0.2, 0, 0]);
  add(g, box(0.008, 0.012, 0.01), flat(ctx, STEEL), [0, 0.079, 0.145]);
  return g;
}

function rifle(ctx: BuildContext) {
  const g = new THREE.Group();
  const [dark, body] = [flat(ctx, GUN_DARK), flat(ctx, GUN)];
  add(g, box(0.042, 0.075, 0.24), body, [0, 0.055, 0.06]);
  add(g, box(0.046, 0.055, 0.22), dark, [0, 0.05, 0.28]);
  add(g, rod(0.011, 0.2), body, [0, 0.055, 0.48]);
  add(g, rod(0.017, 0.05), dark, [0, 0.055, 0.59]);
  add(g, box(0.03, 0.1, 0.045), dark, [0, -0.025, -0.012], [0.25, 0, 0]);
  add(g, box(0.028, 0.14, 0.06), dark, [0, -0.045, 0.125], [-0.18, 0, 0]);
  add(g, box(0.034, 0.045, 0.14), dark, [0, 0.055, -0.12]);
  add(g, box(0.036, 0.11, 0.08), body, [0, 0.03, RIFLE.butt + 0.045]);
  add(g, rod(0.018, 0.12), dark, [0, 0.118, 0.07]);
  add(g, box(0.014, 0.03, 0.05), body, [0, 0.098, 0.07]);
  return g;
}

function sword(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.014, 0.15), flat(ctx, LEATHER), [0, 0, -0.01]);
  add(g, new THREE.OctahedronGeometry(0.024), flat(ctx, GOLD), [0, 0, -0.1]);
  add(g, box(0.03, 0.17, 0.026), flat(ctx, GOLD), [0, 0, 0.075]);
  const blade = add(g, rod(0.034, 0.62, 4, 0.026), flat(ctx, STEEL), [0, 0, 0.395]);
  blade.scale.x = 0.3;
  const tip = add(g, rod(0.026, 0.1, 4, 0.0005), flat(ctx, STEEL), [0, 0, 0.755]);
  tip.scale.x = 0.3;
  return g;
}

function axe(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.015, 0.75), flat(ctx, WOOD), [0, 0, 0.2]);
  add(g, box(0.035, 0.08, 0.09), flat(ctx, GUN), [0, 0, 0.52]);
  const edge = add(g, new THREE.CylinderGeometry(0.1, 0.055, 0.1, 4, 1).rotateY(Math.PI / 4), flat(ctx, STEEL), [0, 0.085, 0.52]);
  edge.scale.x = 0.2;
  return g;
}

function dagger(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.013, 0.11), flat(ctx, LEATHER), [0, 0, -0.005]);
  add(g, new THREE.OctahedronGeometry(0.018), flat(ctx, GOLD), [0, 0, -0.07]);
  add(g, box(0.022, 0.09, 0.02), flat(ctx, GOLD), [0, 0, 0.06]);
  const blade = add(g, rod(0.026, 0.24, 4, 0.002), flat(ctx, STEEL), [0, 0, 0.19]);
  blade.scale.x = 0.3;
  return g;
}

function staff(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.017, 1.5, 6, 0.021), flat(ctx, WOOD), [0, 0, 0.05]);
  add(g, rod(0.03, 0.05), flat(ctx, GOLD), [0, 0, 0.78]);
  for (const a of [0, 1, 2]) {
    const s = new THREE.Vector3(0, 0.055, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), (a * Math.PI * 2) / 3);
    limb(g, flat(ctx, GOLD), [0, 0, 0.79], [s.x, s.y, 0.86], 0.01, 0.009, 4);
    limb(g, flat(ctx, GOLD), [s.x, s.y, 0.86], [s.x * 0.5, s.y * 0.5, 0.94], 0.009, 0.003, 4);
  }
  add(g, new THREE.OctahedronGeometry(0.036).scale(1, 1, 1.4), ctx.material(null, { color: '#6fd3ff', unlit: true }), [0, 0, 0.87]);
  return g;
}

function shield(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.27, 0.03, 10, 0.25), flat(ctx, WOOD), [0, 0, 0.03]);
  add(g, new THREE.TorusGeometry(0.265, 0.018, 4, 10).rotateZ(Math.PI / 10), flat(ctx, STEEL), [0, 0, 0.03]);
  add(g, rod(0.075, 0.05, 8, 0.03), flat(ctx, STEEL), [0, 0, 0.065]);
  return g;
}

function torch(ctx: BuildContext) {
  const g = new THREE.Group();
  add(g, rod(0.016, 0.42, 6, 0.024), flat(ctx, WOOD), [0, 0, 0.1]);
  add(g, rod(0.034, 0.07), flat(ctx, GUN_DARK), [0, 0, 0.33]);
  add(g, new THREE.ConeGeometry(0.05, 0.17, 6).rotateX(Math.PI / 2), ctx.material(null, { color: '#ff9a2e', unlit: true }), [0, 0, 0.44]);
  add(g, new THREE.ConeGeometry(0.028, 0.1, 5).rotateX(Math.PI / 2), ctx.material(null, { color: '#ffe27a', unlit: true }), [0, 0, 0.43]);
  return g;
}

function lantern(ctx: BuildContext) {
  const g = new THREE.Group();
  const hanging = new THREE.Group();
  hanging.name = 'hanging';
  g.add(hanging);
  const metal = flat(ctx, GUN_DARK);
  add(hanging, new THREE.TorusGeometry(0.05, 0.006, 4, 10), metal, [0, -0.05, 0]);
  add(hanging, new THREE.ConeGeometry(0.07, 0.05, 6), metal, [0, -0.12, 0]);
  add(hanging, new THREE.CylinderGeometry(0.045, 0.045, 0.11, 6), ctx.material(null, { color: '#ffd873', unlit: true }), [0, -0.195, 0]);
  add(hanging, new THREE.CylinderGeometry(0.065, 0.065, 0.025, 6), metal, [0, -0.26, 0]);
  return g;
}

/** Hangs straight down whatever the hand does. */
function lanternMotion(object: THREE.Object3D, { bone }: PropMotion) {
  const upright = bone('hips')?.parent?.getWorldQuaternion(new THREE.Quaternion());
  if (upright) object.getObjectByName('hanging')!.quaternion.copy(object.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(upright));
}

const BOW_TIP: Vec = [0, 0.56, -BOW.brace];

function bow(ctx: BuildContext) {
  const g = new THREE.Group();
  const [wood, dark] = [flat(ctx, WOOD), flat(ctx, LEATHER)];
  add(g, new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), dark);
  for (const s of [1, -1]) {
    limb(g, wood, [0, s * 0.07, 0], [0, s * 0.33, 0.015], 0.017, 0.014);
    limb(g, wood, [0, s * 0.33, 0.015], [0, s * BOW_TIP[1], BOW_TIP[2]], 0.014, 0.008);
    const string = add(g, new THREE.CylinderGeometry(0.003, 0.003, 1, 4).translate(0, 0.5, 0), flat(ctx, '#efe9d8'), [0, s * BOW_TIP[1], BOW_TIP[2]]);
    string.name = 'string';
  }
  const arrow = new THREE.Group();
  arrow.name = 'arrow';
  add(arrow, rod(0.005, 0.72, 5), flat(ctx, '#d9b98a'), [0, 0, 0.36]);
  add(arrow, new THREE.ConeGeometry(0.013, 0.05, 4).rotateX(Math.PI / 2), flat(ctx, STEEL), [0, 0, 0.74]);
  add(arrow, box(0.002, 0.04, 0.09), flat(ctx, '#c9473d'), [0, 0, 0.06]);
  add(arrow, box(0.04, 0.002, 0.09), flat(ctx, '#c9473d'), [0, 0, 0.06]);
  g.add(arrow);
  drawBow(g, null);
  return g;
}

/** The string runs from both tips to `z` behind the grip; the arrow shows while it is held. */
function drawBow(object: THREE.Object3D, z: number | null) {
  const middle = new THREE.Vector3(0, 0, z ?? -BOW.brace);
  object.traverse((node) => {
    if (node.name === 'arrow') {
      node.visible = z !== null;
      node.position.copy(middle);
    } else if (node.name === 'string') {
      const line = middle.clone().sub(node.position);
      node.scale.set(1, line.length(), 1);
      node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize());
    }
  });
}

/** The string follows the right hand while a clip draws the bow. */
function bowMotion(object: THREE.Object3D, { clip, time, bone }: PropMotion) {
  const drawing = clip === 'bowAim' || (clip === 'bowDraw' && time > 0.4) || (clip === 'bowShoot' && time < 0.02);
  const wrist = drawing ? bone('rightHand') : undefined;
  if (!wrist) return drawBow(object, null);
  const palm = object.worldToLocal(wrist.localToWorld(new THREE.Vector3(...GRIPS.rifle.position).multiplyScalar(1.33)));
  drawBow(object, THREE.MathUtils.clamp(palm.z, -BOW.draw, -BOW.brace));
}

// ---------------------------------------------------------------- seats and mounts

function chair(ctx: BuildContext) {
  const g = new THREE.Group();
  const wood = flat(ctx, WOOD);
  add(g, box(0.46, 0.05, 0.44), wood, [0, 0.45, -0.42]);
  for (const x of [-0.2, 0.2]) {
    add(g, box(0.045, 0.45, 0.045), wood, [x, 0.225, -0.23]);
    add(g, box(0.045, 0.95, 0.045), wood, [x, 0.475, -0.62]);
  }
  add(g, box(0.4, 0.11, 0.03), wood, [0, 0.86, -0.62]);
  add(g, box(0.4, 0.08, 0.03), wood, [0, 0.68, -0.62]);
  return g;
}

function carSeat(ctx: BuildContext) {
  const g = new THREE.Group();
  const [seat, dark] = [flat(ctx, '#4a5568'), flat(ctx, GUN_DARK)];
  add(g, box(0.52, 0.16, 0.52), seat, [0, 0.4, -0.36]);
  add(g, box(0.5, 0.66, 0.14), seat, [0, 0.78, -0.66], [-0.14, 0, 0]);
  add(g, box(0.28, 0.17, 0.1), seat, [0, 1.2, -0.72], [-0.14, 0, 0]);
  add(g, box(0.4, 0.32, 0.4), dark, [0, 0.16, -0.36]);
  const wheel = new THREE.Group();
  wheel.name = 'steering';
  add(wheel, new THREE.TorusGeometry(0.16, 0.017, 5, 14), dark);
  add(wheel, rod(0.045, 0.03, 8), dark);
  for (const a of [0, 1, 2]) add(wheel, box(0.03, 0.16, 0.015).translate(0, 0.08, 0), dark, [0, 0, 0], [0, 0, Math.PI + (a * Math.PI * 2) / 3]);
  wheel.position.set(0, 0.89, 0.2);
  wheel.rotation.x = -0.4;
  g.add(wheel);
  limb(g, dark, [0, 0.87, 0.21], [0, 0.62, 0.62], 0.025, 0.03);
  return g;
}

function horse(ctx: BuildContext) {
  const g = new THREE.Group();
  const [coat, dark, leather] = [flat(ctx, '#8b5e3c'), flat(ctx, '#33241c'), flat(ctx, LEATHER)];
  const body = new THREE.Group();
  body.name = 'body';
  g.add(body);
  const back = SEAT.horse - 0.1;
  const barrel = add(body, new THREE.SphereGeometry(0.27, 8, 6), coat, [0, back - 0.27, -0.12]);
  barrel.scale.set(0.82, 1, 2.35);
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, back - 0.16, 0.42);
  body.add(neck);
  limb(neck, coat, [0, -0.05, -0.02], [0, 0.42, 0.34], 0.17, 0.095, 7);
  limb(neck, coat, [0, 0.44, 0.3], [0, 0.24, 0.66], 0.095, 0.055, 6);
  for (const s of [1, -1]) {
    limb(neck, coat, [s * 0.045, 0.5, 0.3], [s * 0.055, 0.61, 0.29], 0.025, 0.003, 4);
    add(neck, new THREE.OctahedronGeometry(0.014), dark, [s * 0.074, 0.42, 0.41]);
    limb(neck, leather, [s * 0.06, 0.3, 0.55], [s * 0.055, 0.44, -0.14], 0.006, 0.006, 4);
  }
  const mane = limb(neck, dark, [0, 0.12, -0.06], [0, 0.53, 0.24], 0.05, 0.035, 4);
  mane.scale.x = 0.4;
  // Saddle and stirrups.
  const saddle = add(body, new THREE.SphereGeometry(0.2, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), leather, [0, back - 0.09, -0.04]);
  saddle.scale.set(1.12, 0.62, 1.25);
  for (const s of [1, -1]) {
    limb(body, leather, [s * 0.24, back - 0.12, 0.02], [s * 0.34, SEAT.horse - 0.69, 0.13], 0.012, 0.012, 4);
    add(body, box(0.11, 0.018, 0.09), dark, [s * 0.34, SEAT.horse - 0.735, 0.17]);
  }
  const tail = limb(body, dark, [0, back - 0.14, -0.72], [0, back - 0.68, -0.88], 0.06, 0.02, 5);
  tail.name = 'tail';
  for (const [name, x, z] of [['legFL', 0.13, 0.32], ['legFR', -0.13, 0.32], ['legBL', 0.13, -0.58], ['legBR', -0.13, -0.58]] as const) {
    const upper = new THREE.Group();
    upper.name = name;
    const hip = back - 0.36;
    const knee = 0.36;
    upper.position.set(x, hip, z);
    limb(upper, coat, [0, 0.08, 0], [0, knee - hip, 0], 0.1, 0.05);
    const lower = new THREE.Group();
    lower.name = `${name}:lower`;
    lower.position.y = knee - hip;
    limb(lower, coat, [0, 0.02, 0], [0, -knee + 0.07, 0], 0.048, 0.034);
    limb(lower, dark, [0, -knee + 0.08, 0], [0, -knee, 0.012], 0.04, 0.056);
    upper.add(lower);
    g.add(upper);
  }
  return g;
}

/** Leg swing per gait, with each leg's place in the stride. */
const GAITS: Record<string, { swing: number; bob: number; legs: Record<string, number> }> = {
  rideTrot: { swing: 0.42, bob: 0.02, legs: { legFL: 0, legBR: 0, legFR: 0.5, legBL: 0.5 } },
  rideGallop: { swing: 0.8, bob: 0.05, legs: { legFL: 0.1, legFR: 0, legBL: 0.6, legBR: 0.5 } },
};

function horseMotion(object: THREE.Object3D, { clip, phase }: PropMotion) {
  const gait = GAITS[clip];
  const part = (name: string) => object.getObjectByName(name);
  const wave = (offset: number) => Math.sin((phase + offset) * Math.PI * 2);
  for (const leg of ['legFL', 'legFR', 'legBL', 'legBR']) {
    const upper = part(leg);
    const lower = part(`${leg}:lower`);
    if (!upper || !lower) continue;
    const at = gait?.legs[leg] ?? 0;
    upper.rotation.x = gait ? -wave(at) * gait.swing : 0;
    // The knee folds while the leg comes forward.
    lower.rotation.x = gait ? Math.max(0, wave(at + 0.25)) * gait.swing * 1.7 : 0;
  }
  part('body')!.position.y = gait ? wave(clip === 'rideTrot' ? phase - 0.25 : 0) * gait.bob : 0;
  part('neck')!.rotation.x = gait ? 0.12 + wave(0.3) * gait.bob * 1.6 : wave(0) * 0.03;
}

function motorbike(ctx: BuildContext) {
  const g = new THREE.Group();
  const [paint, metal, dark] = [flat(ctx, '#c0392b'), flat(ctx, STEEL), flat(ctx, GUN_DARK)];
  for (const [z, name] of [[0.72, 'wheel'], [-0.68, 'wheel']] as const) {
    const wheel = new THREE.Group();
    wheel.name = name;
    wheel.position.set(0, 0.31, z);
    add(wheel, new THREE.TorusGeometry(0.25, 0.06, 6, 14).rotateY(Math.PI / 2), dark);
    for (let a = 0; a < 3; a++) add(wheel, box(0.02, 0.46, 0.035), metal, [0, 0, 0], [(a * Math.PI) / 3, 0, 0]);
    g.add(wheel);
  }
  add(g, box(0.2, 0.3, 0.42), metal, [0, 0.42, 0.02]);
  const tank = add(g, new THREE.SphereGeometry(0.2, 7, 5), paint, [0, 0.78, 0.18]);
  tank.scale.set(0.72, 0.68, 1.35);
  add(g, box(0.23, 0.08, 0.56), dark, [0, SEAT.motorbike - 0.15, -0.32], [0.08, 0, 0]);
  add(g, box(0.15, 0.09, 0.3), paint, [0, SEAT.motorbike - 0.12, -0.66], [0.25, 0, 0]);
  for (const s of [1, -1]) {
    limb(g, metal, [s * 0.085, 0.31, 0.72], [s * 0.085, 0.98, 0.48], 0.022, 0.024);
    limb(g, dark, [s * 0.07, 0.31, -0.68], [s * 0.07, 0.42, -0.1], 0.025, 0.03);
    limb(g, metal, [0, 0.98, 0.48], [s * 0.24, 1.05, 0.43], 0.015, 0.015);
    limb(g, dark, [s * 0.24, 1.05, 0.43], [s * 0.4, 1.06, 0.41], 0.022, 0.022);
    add(g, box(0.14, 0.025, 0.06), dark, [s * 0.2, 0.35, -0.06]);
  }
  limb(g, metal, [-0.13, 0.32, 0.12], [-0.15, 0.36, -0.85], 0.035, 0.05);
  add(g, rod(0.085, 0.1, 8, 0.1), metal, [0, 0.88, 0.6]);
  add(g, rod(0.085, 0.01, 8), ctx.material(null, { color: '#fff3c4', unlit: true }), [0, 0.88, 0.655]);
  return g;
}

function wheelMotion(object: THREE.Object3D, { phase }: PropMotion) {
  object.traverse((node) => {
    if (node.name === 'wheel') node.rotation.x = phase * Math.PI * 2 * 4;
  });
}

const standing = (build: PropDef['build'], animate?: PropDef['animate']): PropDef => ({ build, ...(animate ? { animate } : {}) });

export const HUMANOID_PROPS: Record<string, PropDef> = {
  pistol: held(GRIPS.pistol, pistol),
  rifle: held(GRIPS.rifle, rifle),
  bow: held(GRIPS.bow, bow, bowMotion),
  sword: held(GRIPS.blade, sword),
  dagger: held(GRIPS.blade, dagger),
  staff: held(GRIPS.blade, staff),
  axe: held(GRIPS.blade, axe),
  torch: held(GRIPS.bladeLeft, torch),
  lantern: held(GRIPS.blade, lantern, lanternMotion),
  shield: held(GRIPS.shield, shield),
  chair: standing(chair),
  carSeat: standing(carSeat),
  horse: standing(horse, horseMotion),
  motorbike: standing(motorbike, wheelMotion),
};
