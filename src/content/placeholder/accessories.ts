/**
 * Hats, glasses and earrings as solid, lit shapes in the design-head space.
 * Both 3D looks fit them onto their own heads.
 */
import * as THREE from 'three';
import { springJoint } from '../../renderers/three/springs';
import type { BuildContext, ThreeBinding } from '../../renderers/three/types';
import { ANCHORS, EAR_X, EAR_Y, HEAD_R, HEAD_SCALE, HEAD_Y, at, decal, group, mesh, pair, procedural } from './design';

const HEAD_SEGMENTS = 10;
const TUBE_SEGMENTS = 4;

/** Dome over the top of the head, in crown-anchor space. */
function dome(ctx: BuildContext, grow: number, coverage: number, shade?: number): THREE.Mesh {
  const d = mesh(
    new THREE.SphereGeometry(HEAD_R * (1.1 + grow), HEAD_SEGMENTS, 4, 0, Math.PI * 2, 0, Math.PI * coverage),
    ctx.material('accent', { shade }),
  );
  d.position.y = HEAD_Y + 0.02;
  d.scale.copy(HEAD_SCALE);
  d.rotation.x = -0.2;
  return at(ANCHORS.crown, d) as THREE.Mesh;
}

/** A baseball cap, or the same one turned around. */
function cap(ctx: BuildContext, back = false): THREE.Group {
  const turn = back ? -1 : 1;
  const brim = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 8, 1, false, back ? Math.PI / 2 : -Math.PI / 2, Math.PI), ctx.material('accent', { shade: 0.8 }));
  brim.position.set(0, HEAD_Y + (back ? 0.05 : 0.22), HEAD_R * 0.62 * turn - (back ? 0.04 : 0));
  brim.scale.z = 1.25;
  brim.rotation.x = 0.38 * turn;
  const button = mesh(new THREE.SphereGeometry(0.03, 4, 3), ctx.material('accent', { shade: 0.7 }));
  button.position.set(0, HEAD_Y + HEAD_R * 1.13, -0.02);
  return group(dome(ctx, 0, 0.42), at(ANCHORS.crown, brim), at(ANCHORS.crown, button));
}

export const HATS: Record<string, ThreeBinding> = {
  'acc.headband': procedural((ctx) => {
    const ring = mesh(new THREE.TorusGeometry(HEAD_R * 1.08, 0.03, TUBE_SEGMENTS, 14), ctx.material('accent'));
    ring.position.y = HEAD_Y + 0.12;
    ring.scale.set(1, 0.95, 1);
    ring.rotation.x = Math.PI / 2 - 0.35;
    return at(ANCHORS.crown, ring);
  }, undefined, 'crown'),
  'hat.cap': procedural((ctx) => cap(ctx), undefined, 'crown'),
  'hat.capBack': procedural((ctx) => cap(ctx, true), undefined, 'crown'),
  'hat.sun': procedural((ctx) => {
    // Woven straw: a wide brim that dips in front and behind, a low crown and a dark ribbon.
    const brim = mesh(new THREE.CylinderGeometry(HEAD_R * 0.98, HEAD_R * 2.15, 0.13, 14, 1, true), ctx.material('accent', { shade: 0.92 }));
    brim.position.set(0, HEAD_Y + 0.12, -0.01);
    brim.rotation.x = -0.12;
    const crown = mesh(new THREE.CylinderGeometry(HEAD_R * 0.84, HEAD_R * 1.08, 0.24, 12), ctx.material('accent'));
    crown.position.set(0, HEAD_Y + 0.29, -0.035);
    crown.rotation.x = -0.12;
    const ribbon = mesh(new THREE.CylinderGeometry(HEAD_R * 1.05, HEAD_R * 1.11, 0.07, 12, 1, true), ctx.material(null, { color: '#4a2f2a' }));
    ribbon.position.set(0, HEAD_Y + 0.215, -0.022);
    ribbon.rotation.x = -0.12;
    return group(at(ANCHORS.crown, brim), at(ANCHORS.crown, crown), at(ANCHORS.crown, ribbon));
  }, undefined, 'crown'),
  'hat.beanie': procedural((ctx) => {
    const cuff = mesh(new THREE.CylinderGeometry(HEAD_R * 1.14, HEAD_R * 1.16, 0.1, HEAD_SEGMENTS, 1, true), ctx.material('accent', { shade: 0.8 }));
    cuff.position.y = HEAD_Y + 0.13;
    cuff.rotation.x = -0.2;
    cuff.scale.z = HEAD_SCALE.z;
    const pom = mesh(new THREE.IcosahedronGeometry(0.07, 0), ctx.material('accent', { shade: 0.9 }));
    pom.position.set(0, HEAD_Y + HEAD_R * 1.2, -0.05);
    return group(dome(ctx, 0.02, 0.45), at(ANCHORS.crown, cuff), at(ANCHORS.crown, pom));
  }, undefined, 'crown'),
  'hat.wizard': procedural((ctx) => {
    const brim = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.02, 9), ctx.material('accent', { shade: 0.75 }));
    brim.position.y = HEAD_Y + 0.2;
    brim.rotation.x = -0.15;
    const cone = mesh(new THREE.ConeGeometry(HEAD_R * 1.02, 0.8, 7), ctx.material('accent'));
    cone.position.set(0, HEAD_Y + 0.58, -0.06);
    cone.rotation.x = -0.25;
    const bandRing = mesh(new THREE.CylinderGeometry(HEAD_R * 0.97, HEAD_R * 1.02, 0.07, 7, 1, true), ctx.material(null, { color: '#2a2024' }));
    bandRing.position.set(0, HEAD_Y + 0.24, -0.01);
    bandRing.rotation.x = -0.2;
    return group(at(ANCHORS.crown, brim), at(ANCHORS.crown, cone), at(ANCHORS.crown, bandRing));
  }, undefined, 'crown'),
};

function eyeFrame(ctx: BuildContext, lens: THREE.Material | null, frameColor: string): THREE.Group {
  const frame = ctx.material(null, { color: frameColor });
  const sides = pair((side) => {
    const ring = mesh(new THREE.TorusGeometry(0.07, 0.008, TUBE_SEGMENTS, 10), frame);
    const g = group(ring);
    if (lens) {
      const glass = mesh(new THREE.CircleGeometry(0.066, 10), lens);
      g.add(glass);
    }
    return decal(g, side * 0.117, 0.017, 0.03);
  });
  const bridge = mesh(new THREE.BoxGeometry(0.08, 0.008, 0.008), frame);
  const arms = pair((side) => {
    const arm = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.3), frame);
    arm.position.set(side * HEAD_R * 0.98, HEAD_Y + 0.0, 0.08);
    return arm;
  });
  const g = group(sides, decal(bridge, 0, 0.03, 0.035), arms);
  for (const child of g.children) at(ANCHORS.eyes, child);
  return g;
}

export const GLASSES: Record<string, ThreeBinding> = {
  'acc.glasses': procedural((ctx) => eyeFrame(ctx, null, '#2a2a2a'), undefined, 'eyes'),
  'glasses.shades': procedural(
    (ctx) => eyeFrame(ctx, ctx.material(null, { color: '#15151c', unlit: true, opacity: 0.92 }), '#15151c'),
    undefined,
    'eyes',
  ),
};

/** Earrings hang off the `head` anchor so one part covers both ears. */
function earPair(make: () => THREE.Object3D): THREE.Group {
  return pair((side) => {
    const piece = make();
    piece.position.add(new THREE.Vector3(side * EAR_X, EAR_Y - 0.065 - HEAD_Y, 0.01));
    return piece;
  });
}

export const EARRINGS: Record<string, ThreeBinding> = {
  'earrings.studs': procedural((ctx) => earPair(() => mesh(new THREE.IcosahedronGeometry(0.022, 0), ctx.material('accent'))), undefined, 'head'),
  'earrings.hoops': procedural(
    (ctx) =>
      earPair(() => {
        const hoop = mesh(new THREE.TorusGeometry(0.035, 0.008, TUBE_SEGMENTS, 10), ctx.material('accent'));
        hoop.rotation.y = Math.PI / 2;
        hoop.position.y = -0.035;
        // Swings from the lobe.
        const joint = springJoint(0.07, { stiffness: 6, drag: 0.1, gravity: 0.8 });
        joint.position.y = 0.005;
        joint.add(hoop);
        return joint;
      }),
    undefined,
    'head',
  ),
};
