/**
 * Placeholder 3D pack: primitive shapes built in code, keyed by the same part
 * ids as the 2D pack. It proves the slot/tint contract end to end; real art
 * replaces these bindings with `{ kind: 'gltf', ... }` entries.
 */
import * as THREE from 'three';
import type { BuildContext, ProceduralBinding, ThreeBinding, ThreePack } from '../../renderers/three/types';

const HEAD_Y = 1.72;
const HEAD_R = 0.36;
const HEAD_SCALE = new THREE.Vector3(1, 1.08, 0.95);
const NECK_Y = 1.18;

const BODY_R: Record<string, number> = {
  'body.slim': 0.3,
  'body.average': 0.36,
  'body.broad': 0.44,
};

const bodyRadius = (ctx: BuildContext) => BODY_R[ctx.character.parts.body ?? ''] ?? 0.36;

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(geometry, material);
}

/** A point on the face surface, `x` sideways and `dy` up from head center, nudged out by `lift`. */
function onFace(x: number, dy: number, lift = 0.004): { position: THREE.Vector3; normal: THREE.Vector3 } {
  const sx = x / HEAD_SCALE.x;
  const sy = dy / HEAD_SCALE.y;
  const sz = Math.sqrt(Math.max(0, HEAD_R * HEAD_R - sx * sx - sy * sy));
  const normal = new THREE.Vector3(sx / HEAD_SCALE.x, sy / HEAD_SCALE.y, sz / HEAD_SCALE.z).normalize();
  const position = new THREE.Vector3(x, HEAD_Y + dy, sz * HEAD_SCALE.z).addScaledVector(normal, lift);
  return { position, normal };
}

/** Places a flat decal-like mesh on the face, facing outward. */
function decal(object: THREE.Object3D, x: number, dy: number, lift?: number, spin = 0): THREE.Object3D {
  const { position, normal } = onFace(x, dy, lift);
  object.position.copy(position);
  object.lookAt(position.clone().add(normal));
  object.rotateZ(spin);
  return object;
}

const procedural = (build: ProceduralBinding['build'], variantsBy?: string): ProceduralBinding => ({
  kind: 'procedural',
  build,
  variantsBy,
});

/** Builds both sides: `make(side)` with side = 1 (character's right, screen left) and -1. */
function pair(make: (side: 1 | -1) => THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.add(make(1), make(-1));
  return group;
}

// ---------------------------------------------------------------- body

function buildBody(radius: number) {
  return procedural((ctx) => {
    const skin = ctx.material('skin');
    const group = new THREE.Group();
    const torso = mesh(new THREE.CapsuleGeometry(radius, 0.5, 8, 24), skin);
    torso.position.y = 0.55;
    torso.scale.z = 0.72;
    const neck = mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.4, 16), skin);
    neck.position.y = NECK_Y + 0.1;
    const head = mesh(new THREE.SphereGeometry(HEAD_R, 40, 28), skin);
    head.position.y = HEAD_Y;
    head.scale.copy(HEAD_SCALE);
    const ears = pair((side) => {
      const ear = mesh(new THREE.SphereGeometry(0.06, 16, 12), skin);
      ear.position.set(side * HEAD_R * 0.98, HEAD_Y - 0.02, 0);
      ear.scale.set(0.45, 0.9, 0.6);
      return ear;
    });
    const arms = pair((side) => {
      const arm = mesh(new THREE.CapsuleGeometry(0.09, 0.55, 6, 12), skin);
      arm.position.set(side * (radius + 0.12), 0.48, 0);
      arm.rotation.z = side * 0.12;
      return arm;
    });
    const nose = mesh(new THREE.ConeGeometry(0.018, 0.05, 8), ctx.material('skin', { shade: 0.85 }));
    decal(nose, 0, -0.04, 0.01).rotateX(Math.PI / 2);
    group.add(torso, neck, head, ears, arms, nose);
    return group;
  });
}

// ---------------------------------------------------------------- face

interface Eye3D {
  w: number;
  h: number;
  tilt: number;
  drop?: number;
}

const EYES: Record<string, Eye3D> = {
  'eyes.round': { w: 0.07, h: 0.05, tilt: 0.02 },
  'eyes.sharp': { w: 0.08, h: 0.038, tilt: 0.25 },
  'eyes.sleepy': { w: 0.075, h: 0.026, tilt: 0, drop: 0.008 },
  'eyes.wide': { w: 0.078, h: 0.062, tilt: 0.08 },
  'eyes.narrow': { w: 0.075, h: 0.02, tilt: 0.15 },
};

function buildEyes(eye: Eye3D) {
  return procedural((ctx) =>
    pair((side) => {
      const group = new THREE.Group();
      const white = mesh(new THREE.CircleGeometry(1, 32), ctx.material(null, { color: '#fbfbfb', unlit: true }));
      white.scale.set(eye.w, eye.h, 1);
      const irisR = Math.min(eye.h * 0.95, eye.w * 0.6);
      const iris = mesh(new THREE.CircleGeometry(irisR, 32), ctx.material('eyes', { unlit: true }));
      iris.position.set(0, -(eye.drop ?? 0), 0.002);
      const pupil = mesh(new THREE.CircleGeometry(irisR * 0.45, 24), ctx.material(null, { color: '#222222', unlit: true }));
      pupil.position.set(0, -(eye.drop ?? 0), 0.004);
      const glint = mesh(new THREE.CircleGeometry(irisR * 0.25, 16), ctx.material(null, { color: '#ffffff', unlit: true }));
      glint.position.set(-irisR * 0.35, irisR * 0.35 - (eye.drop ?? 0), 0.006);
      const lid = mesh(new THREE.BoxGeometry(eye.w * 2.1, 0.012, 0.004), ctx.material(null, { color: '#2a2024', unlit: true }));
      lid.position.set(0, eye.h * 0.92, 0.007);
      group.add(white, iris, pupil, glint, lid);
      return decal(group, side * 0.12, -0.005, 0.004, side * eye.tilt);
    }),
  );
}

const BROWS: Record<string, number> = {
  'brows.soft': 0.08,
  'brows.straight': 0,
  'brows.stern': -0.3,
  'brows.worried': 0.3,
};

function buildBrows(spin: number) {
  return procedural((ctx) =>
    pair((side) => {
      const brow = mesh(new THREE.BoxGeometry(0.11, 0.018, 0.01), ctx.material('hair', { shade: 0.7 }));
      return decal(brow, side * 0.12, 0.085, 0.01, side * spin);
    }),
  );
}

const MOUTHS: Record<string, (ctx: BuildContext) => THREE.Object3D> = {
  'mouth.smile': (ctx) => {
    const arc = mesh(new THREE.TorusGeometry(0.045, 0.006, 8, 24, Math.PI * 0.7), ctx.material(null, { color: '#5a2e33', unlit: true }));
    return decal(arc, 0, -0.13, 0.006, Math.PI + Math.PI * 0.15);
  },
  'mouth.neutral': (ctx) =>
    decal(mesh(new THREE.BoxGeometry(0.06, 0.009, 0.004), ctx.material(null, { color: '#5a2e33', unlit: true })), 0, -0.14, 0.004),
  'mouth.open': (ctx) => {
    const half = mesh(new THREE.CircleGeometry(0.04, 24, Math.PI, Math.PI), ctx.material(null, { color: '#6b2a33', unlit: true }));
    half.scale.y = 0.8;
    return decal(half, 0, -0.125, 0.004);
  },
  'mouth.smirk': (ctx) =>
    decal(mesh(new THREE.BoxGeometry(0.06, 0.009, 0.004), ctx.material(null, { color: '#5a2e33', unlit: true })), 0.01, -0.135, 0.004, 0.25),
};

// ---------------------------------------------------------------- hair

function hairCap(ctx: BuildContext, coverage = 0.42): THREE.Mesh {
  const cap = mesh(new THREE.SphereGeometry(HEAD_R * 1.07, 40, 20, 0, Math.PI * 2, 0, Math.PI * coverage), ctx.material('hair'));
  cap.position.y = HEAD_Y + 0.01;
  cap.scale.copy(HEAD_SCALE);
  cap.rotation.x = -0.28;
  return cap;
}

function fringe(ctx: BuildContext, count: number, length: number): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const x = (i / (count - 1) - 0.5) * 0.5;
    const tuft = mesh(new THREE.ConeGeometry(0.05, length, 10), ctx.material('hair'));
    const { position, normal } = onFace(x, 0.17, 0.02);
    tuft.position.copy(position);
    tuft.rotation.x = Math.PI + 0.25;
    tuft.position.addScaledVector(normal, 0.01);
    group.add(tuft);
  }
  return group;
}

/** Open-front tube of hair around the head (bob, long). */
function hairShell(ctx: BuildContext, height: number, flare: number): THREE.Mesh {
  const shell = mesh(
    new THREE.CylinderGeometry(HEAD_R * 1.08, HEAD_R * 1.08 + flare, height, 32, 1, true, Math.PI * 0.22, Math.PI * 1.56),
    ctx.material('hair'),
  );
  shell.position.y = HEAD_Y - height / 2 + 0.08;
  return shell;
}

const HAIR: Record<string, ThreeBinding> = {
  'hair.crop': procedural((ctx) => {
    const group = new THREE.Group();
    group.add(hairCap(ctx), fringe(ctx, 6, 0.12));
    return group;
  }),
  'hair.spiky': procedural((ctx) => {
    const group = new THREE.Group();
    group.add(hairCap(ctx), fringe(ctx, 5, 0.16));
    for (let i = 0; i < 11; i++) {
      const angle = (i / 11) * Math.PI * 2;
      const spike = mesh(new THREE.ConeGeometry(0.07, 0.32, 10), ctx.material('hair'));
      const dir = new THREE.Vector3(Math.cos(angle) * 0.75, 0.75, Math.sin(angle) * 0.75 - 0.25).normalize();
      spike.position.set(0, HEAD_Y + 0.05, 0).addScaledVector(dir, HEAD_R * 1.05);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      group.add(spike);
    }
    return group;
  }),
  'hair.bob': procedural((ctx) => {
    const group = new THREE.Group();
    group.add(hairCap(ctx, 0.46), hairShell(ctx, 0.48, 0.04), fringe(ctx, 7, 0.1));
    return group;
  }),
  'hair.long': procedural((ctx) => {
    const group = new THREE.Group();
    group.add(hairCap(ctx, 0.46), hairShell(ctx, 1.05, 0.16), fringe(ctx, 5, 0.12));
    return group;
  }),
  'hair.twintails': procedural((ctx) => {
    const group = new THREE.Group();
    group.add(hairCap(ctx), fringe(ctx, 6, 0.11));
    group.add(
      pair((side) => {
        const tail = new THREE.Group();
        const lock = mesh(new THREE.CapsuleGeometry(0.1, 0.62, 6, 12), ctx.material('hair'));
        lock.position.y = -0.38;
        const tie = mesh(new THREE.TorusGeometry(0.07, 0.025, 8, 20), ctx.material('accent'));
        tie.rotation.x = Math.PI / 2;
        tail.add(lock, tie);
        tail.position.set(side * HEAD_R * 1.05, HEAD_Y + 0.08, -0.05);
        tail.rotation.z = side * 0.3;
        return tail;
      }),
    );
    return group;
  }),
};

// ---------------------------------------------------------------- outfits

function torsoShell(ctx: BuildContext, channel: string, grow: number, shade?: number): THREE.Mesh {
  const r = bodyRadius(ctx) + grow;
  const shell = mesh(new THREE.CapsuleGeometry(r, 0.5, 8, 24), ctx.material(channel, { shade }));
  shell.position.y = 0.55;
  shell.scale.z = 0.72 + grow;
  return shell;
}

function sleeves(ctx: BuildContext, channel: string): THREE.Group {
  const r = bodyRadius(ctx);
  return pair((side) => {
    const sleeve = mesh(new THREE.CapsuleGeometry(0.11, 0.22, 6, 12), ctx.material(channel));
    sleeve.position.set(side * (r + 0.13), 0.72, 0);
    sleeve.rotation.z = side * 0.12;
    return sleeve;
  });
}

function band(ctx: BuildContext, channel: string, y: number, grow: number, height: number): THREE.Mesh {
  const r = bodyRadius(ctx) + grow;
  const ring = mesh(new THREE.CylinderGeometry(r, r, height, 32, 1, true), ctx.material(channel));
  ring.position.y = y;
  ring.scale.z = 0.72 + grow;
  return ring;
}

const OUTFITS: Record<string, ThreeBinding> = {
  'outfit.tee': procedural((ctx) => {
    const group = new THREE.Group();
    const collar = mesh(new THREE.TorusGeometry(0.12, 0.022, 8, 24), ctx.material('outfitSecondary'));
    collar.position.y = NECK_Y - 0.02;
    collar.rotation.x = Math.PI / 2;
    group.add(torsoShell(ctx, 'outfitPrimary', 0.02), sleeves(ctx, 'outfitPrimary'), collar);
    return group;
  }, 'body'),
  'outfit.jacket': procedural((ctx) => {
    const group = new THREE.Group();
    const r = bodyRadius(ctx) + 0.05;
    const jacket = mesh(
      new THREE.CylinderGeometry(r * 0.92, r * 1.04, 1.0, 32, 1, true, Math.PI * 0.1, Math.PI * 1.8),
      ctx.material('outfitPrimary'),
    );
    jacket.position.y = 0.6;
    jacket.scale.z = 0.78;
    group.add(torsoShell(ctx, 'outfitSecondary', 0.015), jacket, sleeves(ctx, 'outfitPrimary'));
    return group;
  }, 'body'),
  'outfit.robe': procedural((ctx) => {
    const group = new THREE.Group();
    const r = bodyRadius(ctx);
    const collars = pair((side) => {
      const strip = mesh(new THREE.BoxGeometry(0.06, 0.5, 0.02), ctx.material('outfitSecondary'));
      strip.position.set(side * 0.06, 0.92, r * 0.72 + 0.05);
      strip.rotation.z = side * 0.5;
      return strip;
    });
    group.add(torsoShell(ctx, 'outfitPrimary', 0.035), sleeves(ctx, 'outfitPrimary'), collars, band(ctx, 'outfitSecondary', 0.45, 0.05, 0.14));
    return group;
  }, 'body'),
  'outfit.armor': procedural((ctx) => {
    const group = new THREE.Group();
    const r = bodyRadius(ctx);
    const plate = mesh(new THREE.SphereGeometry(r + 0.06, 32, 16, -Math.PI / 2, Math.PI, 0, Math.PI), ctx.material('outfitPrimary'));
    plate.position.y = 0.72;
    plate.scale.set(1, 1.25, 0.78);
    const pauldrons = pair((side) => {
      const pad = mesh(new THREE.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), ctx.material('outfitSecondary'));
      pad.position.set(side * (r + 0.1), 0.98, 0);
      pad.rotation.z = side * -0.4;
      return pad;
    });
    group.add(torsoShell(ctx, 'outfitPrimary', 0.02, 0.7), plate, pauldrons, band(ctx, 'outfitSecondary', 0.3, 0.07, 0.1));
    return group;
  }, 'body'),
};

// ---------------------------------------------------------------- accessories

const ACCESSORIES: Record<string, ThreeBinding> = {
  'acc.headband': procedural((ctx) => {
    const ring = mesh(new THREE.TorusGeometry(HEAD_R * 1.08, 0.025, 10, 40), ctx.material('accent'));
    ring.position.y = HEAD_Y + 0.12;
    ring.scale.set(1, 0.95, 1);
    ring.rotation.x = Math.PI / 2 - 0.35;
    return ring;
  }),
  'acc.scarf': procedural((ctx) => {
    const group = new THREE.Group();
    const wrap = mesh(new THREE.TorusGeometry(0.15, 0.06, 12, 28), ctx.material('accent'));
    wrap.position.y = NECK_Y;
    wrap.rotation.x = Math.PI / 2;
    const tail = mesh(new THREE.BoxGeometry(0.1, 0.38, 0.04), ctx.material('accent', { shade: 0.9 }));
    tail.position.set(0.1, NECK_Y - 0.22, bodyRadius(ctx) * 0.72 + 0.04);
    tail.rotation.z = 0.12;
    group.add(wrap, tail);
    return group;
  }),
  'acc.glasses': procedural((ctx) => {
    const frame = ctx.material(null, { color: '#2a2a2a' });
    const group = pair((side) => {
      const ring = mesh(new THREE.TorusGeometry(0.07, 0.007, 8, 28), frame);
      return decal(ring, side * 0.12, -0.005, 0.03);
    });
    const bridge = mesh(new THREE.BoxGeometry(0.08, 0.008, 0.008), frame);
    group.add(decal(bridge, 0, 0.01, 0.035));
    return group;
  }),
};

function buildParts(): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const [id, r] of Object.entries(BODY_R)) parts[id] = buildBody(r);
  for (const [id, eye] of Object.entries(EYES)) parts[id] = buildEyes(eye);
  for (const [id, spin] of Object.entries(BROWS)) parts[id] = buildBrows(spin);
  for (const [id, build] of Object.entries(MOUTHS)) parts[id] = procedural(build);
  Object.assign(parts, HAIR, OUTFITS, ACCESSORIES);
  return parts;
}

export const placeholderPackThree: ThreePack = {
  registry: 'placeholder',
  renderer: 'three',
  camera: { position: [0, 1.4, 3.4], target: [0, 1.3, 0], fov: 30 },
  parts: buildParts(),
};
