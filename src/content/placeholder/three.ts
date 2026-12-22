/**
 * 3D pack on the Humanoid base mesh (`../humanoid`): one low-poly, UV-mapped,
 * flat-shaded body keyed by the same part ids as the 2D pack.
 *
 * - The body is the Humanoid mesh; body types widen or slim its torso.
 * - Outfits are painted into the character texture by body region (shirt,
 *   sleeves, pants, shoes), not built as meshes.
 * - Eyes, brows and mouth are face decals: drawn per expression into a face
 *   square, which is warped onto the head's UVs.
 * - Hair and accessories are built in a roomy "design head" space below and
 *   fitted onto the Humanoid head; accessories hang off attach points.
 */
import * as THREE from 'three';
import type { BuildContext, ProceduralBinding, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { drawFace } from './face';
import {
  HUMANOID_FACE_LAYOUT,
  HUMANOID_TEXTURE_CHANNELS,
  drawHumanoidTexture,
  humanoidData,
  type UvLayout,
} from '../humanoid';

// Design space: hair and accessories are modeled around this big head, then fitted (see FIT).
const HEAD_Y = 1.72;
const HEAD_R = 0.36;
const HEAD_SCALE = new THREE.Vector3(1, 1.08, 0.95);
const NECK_Y = 1.18;
const CROWN_Y = HEAD_Y + HEAD_R * HEAD_SCALE.y * 0.62;
/** Ears sit just inside the head's silhouette. */
const EAR_X = HEAD_R * 0.86;
const EAR_Y = HEAD_Y - 0.02;

/** Low-poly segment counts. */
const SEG = { head: 10, headRings: 7, limb: 7, cap: 2, ring: 8, tube: 4, cone: 5 } as const;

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

/** Places a flat object on the face, facing outward. Positions are in character space. */
function decal(object: THREE.Object3D, x: number, dy: number, lift?: number, spin = 0): THREE.Object3D {
  const { position, normal } = onFace(x, dy, lift);
  object.position.copy(position);
  object.lookAt(position.clone().add(normal));
  object.rotateZ(spin);
  return object;
}

/** Moves an object built in character space into an anchor's local space. */
function at(anchor: THREE.Vector3Tuple, object: THREE.Object3D): THREE.Object3D {
  object.position.sub(new THREE.Vector3(...anchor));
  return object;
}

const procedural = (build: ProceduralBinding['build'], variantsBy?: string, anchor?: string): ProceduralBinding => ({
  kind: 'procedural',
  build,
  ...(variantsBy ? { variantsBy } : {}),
  ...(anchor ? { anchor } : {}),
});

/** Builds both sides: `make(side)` with side = 1 (character's right, screen left) and -1. */
function pair(make: (side: 1 | -1) => THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.add(make(1), make(-1));
  return group;
}

function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...children);
  return g;
}

// ---------------------------------------------------------------- fitting design space onto the Humanoid

/** Humanoid head as an ellipsoid (meters): center and radii, measured from the mesh. */
const HUMANOID_HEAD = { center: new THREE.Vector3(0, 1.69, 0.027), radii: new THREE.Vector3(0.09, 0.12, 0.108) };
/** Humanoid neck base. */
const HUMANOID_NECK = new THREE.Vector3(0, 1.52, 0.01);

interface Fit {
  from: THREE.Vector3;
  to: THREE.Vector3;
  scale: THREE.Vector3;
}
const FIT_HEAD: Fit = {
  from: new THREE.Vector3(0, HEAD_Y, 0),
  to: HUMANOID_HEAD.center,
  scale: HUMANOID_HEAD.radii.clone().divide(new THREE.Vector3(HEAD_R, HEAD_R, HEAD_R).multiply(HEAD_SCALE)),
};
const FIT_NECK: Fit = { from: new THREE.Vector3(0, NECK_Y, 0), to: HUMANOID_NECK, scale: new THREE.Vector3(0.48, 0.46, 0.5) };

/** A design-space point in Humanoid space. */
const fitPoint = (fit: Fit, p: THREE.Vector3Tuple): THREE.Vector3Tuple =>
  new THREE.Vector3(...p).sub(fit.from).multiply(fit.scale).add(fit.to).toArray();

/** Wraps a design-space build so it lands on the Humanoid. With an anchor, the build is relative to it. */
function fitted(binding: ThreeBinding, fit: Fit, anchorFrom?: THREE.Vector3Tuple): ThreeBinding {
  if (binding.kind !== 'procedural') return binding;
  return {
    ...binding,
    build: (ctx) => {
      const g = new THREE.Group();
      g.scale.copy(fit.scale);
      if (!anchorFrom) g.position.copy(fit.to).sub(fit.from.clone().multiply(fit.scale));
      g.add(binding.build(ctx));
      return g;
    },
  };
}

// ---------------------------------------------------------------- anchors

/** Attach points in design space; the pack exports them fitted onto the Humanoid. */
const ANCHORS = {
  head: [0, HEAD_Y, 0],
  crown: [0, CROWN_Y, 0],
  eyes: [0, HEAD_Y, HEAD_R * HEAD_SCALE.z],
  earL: [EAR_X, EAR_Y, 0],
  earR: [-EAR_X, EAR_Y, 0],
  neck: [0, NECK_Y, 0],
} satisfies Record<string, THREE.Vector3Tuple>;

const ANCHOR_FIT: Record<keyof typeof ANCHORS, Fit> = {
  head: FIT_HEAD,
  crown: FIT_HEAD,
  eyes: FIT_HEAD,
  earL: FIT_HEAD,
  earR: FIT_HEAD,
  neck: FIT_NECK,
};

// ---------------------------------------------------------------- body

/** Torso/leg width and depth per body type. Arms move out with the shoulders. */
const BODY_SHAPE: Record<string, { width: number; depth: number }> = {
  'body.slim': { width: 0.88, depth: 0.9 },
  'body.average': { width: 1, depth: 1 },
  'body.broad': { width: 1.16, depth: 1.12 },
};
const SHOULDER_CM = 18;

/** The Humanoid mesh in meters with one UV set, reshaped for a body type. */
export function humanoidGeometry(layout: UvLayout, body = 'body.average'): THREE.BufferGeometry {
  const { positions, uv } = humanoidData();
  const shape = BODY_SHAPE[body] ?? BODY_SHAPE['body.average']!;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    const neckUp = y > 150; // leave the head alone
    const ax = Math.abs(x);
    const nx = neckUp ? x : ax <= SHOULDER_CM ? x * shape.width : x + Math.sign(x) * SHOULDER_CM * (shape.width - 1);
    out[i] = nx / 100;
    out[i + 1] = y / 100;
    out[i + 2] = (neckUp || ax > SHOULDER_CM ? z : z * shape.depth) / 100;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv[layout].slice(), 2));
  geometry.computeVertexNormals();
  return geometry;
}

function buildBody(id: string, layout: UvLayout) {
  return procedural((ctx) => {
    const body = mesh(humanoidGeometry(layout, id), ctx.textureMaterial());
    body.name = 'humanoid';
    return body;
  });
}

// ---------------------------------------------------------------- hair

function hairCap(ctx: BuildContext, coverage = 0.42): THREE.Mesh {
  const cap = mesh(new THREE.SphereGeometry(HEAD_R * 1.07, SEG.head, 5, 0, Math.PI * 2, 0, Math.PI * coverage), ctx.material('hair'));
  cap.position.y = HEAD_Y + 0.01;
  cap.scale.copy(HEAD_SCALE);
  cap.rotation.x = -0.28;
  return cap;
}

function fringe(ctx: BuildContext, count: number, length: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const x = (i / (count - 1) - 0.5) * 0.5;
    const tuft = mesh(new THREE.ConeGeometry(0.05, length, SEG.cone), ctx.material('hair'));
    const { position, normal } = onFace(x, 0.17, 0.02);
    tuft.position.copy(position);
    tuft.rotation.x = Math.PI + 0.25;
    tuft.position.addScaledVector(normal, 0.01);
    g.add(tuft);
  }
  return g;
}

/** Open-front tube of hair around the head (bob, long). */
function hairShell(ctx: BuildContext, height: number, flare: number): THREE.Mesh {
  const shell = mesh(
    new THREE.CylinderGeometry(HEAD_R * 1.08, HEAD_R * 1.08 + flare, height, 10, 1, true, Math.PI * 0.22, Math.PI * 1.56),
    ctx.material('hair'),
  );
  shell.position.y = HEAD_Y - height / 2 + 0.08;
  return shell;
}

const HAIR: Record<string, ThreeBinding> = {
  'hair.crop': procedural((ctx) => group(hairCap(ctx), fringe(ctx, 6, 0.12))),
  'hair.spiky': procedural((ctx) => {
    const g = group(hairCap(ctx), fringe(ctx, 5, 0.16));
    for (let i = 0; i < 11; i++) {
      const angle = (i / 11) * Math.PI * 2;
      const spike = mesh(new THREE.ConeGeometry(0.07, 0.32, SEG.cone), ctx.material('hair'));
      const dir = new THREE.Vector3(Math.cos(angle) * 0.75, 0.75, Math.sin(angle) * 0.75 - 0.25).normalize();
      spike.position.set(0, HEAD_Y + 0.05, 0).addScaledVector(dir, HEAD_R * 1.05);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      g.add(spike);
    }
    return g;
  }),
  'hair.bob': procedural((ctx) => group(hairCap(ctx, 0.46), hairShell(ctx, 0.48, 0.04), fringe(ctx, 7, 0.1))),
  'hair.long': procedural((ctx) => group(hairCap(ctx, 0.46), hairShell(ctx, 1.05, 0.16), fringe(ctx, 5, 0.12))),
  'hair.twintails': procedural((ctx) =>
    group(
      hairCap(ctx),
      fringe(ctx, 6, 0.11),
      pair((side) => {
        const lock = mesh(new THREE.CapsuleGeometry(0.1, 0.62, SEG.cap, 6), ctx.material('hair'));
        lock.position.y = -0.38;
        const tie = mesh(new THREE.TorusGeometry(0.07, 0.025, SEG.tube, SEG.ring), ctx.material('accent'));
        tie.rotation.x = Math.PI / 2;
        const tail = group(lock, tie);
        tail.position.set(side * HEAD_R * 1.05, HEAD_Y + 0.08, -0.05);
        tail.rotation.z = side * 0.3;
        return tail;
      }),
    ),
  ),
};

// ---------------------------------------------------------------- accessories (one per attach point)

/** Dome over the top of the head, in crown-anchor space. */
function dome(ctx: BuildContext, grow: number, coverage: number, shade?: number): THREE.Mesh {
  const d = mesh(
    new THREE.SphereGeometry(HEAD_R * (1.1 + grow), SEG.head, 4, 0, Math.PI * 2, 0, Math.PI * coverage),
    ctx.material('accent', { shade }),
  );
  d.position.y = HEAD_Y + 0.02;
  d.scale.copy(HEAD_SCALE);
  d.rotation.x = -0.2;
  return at(ANCHORS.crown, d) as THREE.Mesh;
}

const HATS: Record<string, ThreeBinding> = {
  'acc.headband': procedural((ctx) => {
    const ring = mesh(new THREE.TorusGeometry(HEAD_R * 1.08, 0.03, SEG.tube, 14), ctx.material('accent'));
    ring.position.y = HEAD_Y + 0.12;
    ring.scale.set(1, 0.95, 1);
    ring.rotation.x = Math.PI / 2 - 0.35;
    return at(ANCHORS.crown, ring);
  }, undefined, 'crown'),
  'hat.cap': procedural((ctx) => {
    const brim = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 8, 1, false, -Math.PI / 2, Math.PI), ctx.material('accent', { shade: 0.8 }));
    brim.position.set(0, HEAD_Y + 0.22, HEAD_R * 0.62);
    brim.scale.z = 1.25;
    brim.rotation.x = 0.38;
    const button = mesh(new THREE.SphereGeometry(0.03, 4, 3), ctx.material('accent', { shade: 0.7 }));
    button.position.set(0, HEAD_Y + HEAD_R * 1.13, -0.02);
    return group(dome(ctx, 0, 0.42), at(ANCHORS.crown, brim), at(ANCHORS.crown, button));
  }, undefined, 'crown'),
  'hat.beanie': procedural((ctx) => {
    const cuff = mesh(new THREE.CylinderGeometry(HEAD_R * 1.14, HEAD_R * 1.16, 0.1, SEG.head, 1, true), ctx.material('accent', { shade: 0.8 }));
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
    const ring = mesh(new THREE.TorusGeometry(0.07, 0.008, SEG.tube, 10), frame);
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

const GLASSES: Record<string, ThreeBinding> = {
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

const EARRINGS: Record<string, ThreeBinding> = {
  'earrings.studs': procedural((ctx) => earPair(() => mesh(new THREE.IcosahedronGeometry(0.022, 0), ctx.material('accent'))), undefined, 'head'),
  'earrings.hoops': procedural(
    (ctx) =>
      earPair(() => {
        const hoop = mesh(new THREE.TorusGeometry(0.035, 0.008, SEG.tube, 10), ctx.material('accent'));
        hoop.rotation.y = Math.PI / 2;
        hoop.position.y = -0.03;
        return hoop;
      }),
    undefined,
    'head',
  ),
};

const NECKWEAR: Record<string, ThreeBinding> = {
  'acc.scarf': procedural((ctx) => {
    const wrap = mesh(new THREE.TorusGeometry(0.15, 0.06, SEG.tube + 1, 9), ctx.material('accent'));
    wrap.rotation.x = Math.PI / 2;
    const tail = mesh(new THREE.BoxGeometry(0.1, 0.38, 0.04), ctx.material('accent', { shade: 0.9 }));
    tail.position.set(0.1, -0.22, bodyRadius(ctx) * 0.72 + 0.04);
    tail.rotation.z = 0.12;
    return group(wrap, tail);
  }, 'body', 'neck'),
  'neck.pendant': procedural((ctx) => {
    const chain = mesh(new THREE.TorusGeometry(0.15, 0.007, 3, 12), ctx.material(null, { color: '#b9b2a0' }));
    chain.rotation.x = Math.PI / 2 - 0.75;
    chain.position.set(0, -0.08, 0.06);
    const gem = mesh(new THREE.OctahedronGeometry(0.04, 0), ctx.material('accent'));
    gem.scale.set(0.8, 1.2, 0.5);
    gem.position.set(0, -0.15, bodyRadius(ctx) * 0.72 * 0.55 + 0.06);
    return group(chain, gem);
  }, 'body', 'neck'),
  'neck.choker': procedural((ctx) => {
    const choker = mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.045, 7, 1, true), ctx.material('accent'));
    choker.position.y = 0.1;
    const charm = mesh(new THREE.IcosahedronGeometry(0.018, 0), ctx.material('accent', { shade: 0.8 }));
    charm.position.set(0, 0.07, 0.1);
    return group(choker, charm);
  }, undefined, 'neck'),
};

// ---------------------------------------------------------------- pack

const FACE_PARTS = [
  'eyes.round', 'eyes.sharp', 'eyes.sleepy', 'eyes.wide', 'eyes.narrow',
  'brows.soft', 'brows.straight', 'brows.stern', 'brows.worried',
  'mouth.smile', 'mouth.neutral', 'mouth.open', 'mouth.smirk',
];
const OUTFIT_PARTS = ['outfit.tee', 'outfit.jacket', 'outfit.robe', 'outfit.armor'];

const ANCHORED: Record<string, ThreeBinding>[] = [HATS, GLASSES, EARRINGS, NECKWEAR];

function buildParts(layout: UvLayout): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const id of Object.keys(BODY_SHAPE)) parts[id] = buildBody(id, layout);
  for (const id of FACE_PARTS) parts[id] = { kind: 'face' };
  for (const id of OUTFIT_PARTS) parts[id] = { kind: 'texture' };
  for (const [id, binding] of Object.entries(HAIR)) parts[id] = fitted(binding, FIT_HEAD);
  for (const set of ANCHORED) {
    for (const [id, binding] of Object.entries(set)) {
      const anchor = (binding.kind === 'procedural' && binding.anchor) as keyof typeof ANCHORS;
      parts[id] = fitted(binding, ANCHOR_FIT[anchor], ANCHORS[anchor]);
    }
  }
  return parts;
}

const FACE_SIZE = 512;

/** The pack for one UV layout of the Humanoid. */
export function humanoidPack(layout: UvLayout = 'nonOverlapping'): ThreePack {
  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: { position: [0, 1.15, 4.6], target: [0, 1.0, 0], fov: 30 },
    flatShading: true,
    anchors: Object.fromEntries(
      Object.entries(ANCHORS).map(([k, p]) => [k, { position: fitPoint(ANCHOR_FIT[k as keyof typeof ANCHORS], p) }]),
    ),
    face: {
      size: FACE_SIZE,
      draw: (ctx, character, options) => drawFace(ctx, character, { ...options, layout: HUMANOID_FACE_LAYOUT }),
      slots: ['eyes', 'brows', 'mouth'],
      tintChannels: ['eyes', 'hair', 'skin'],
    },
    texture: {
      size: 2048,
      draw: (ctx, character, { face, faceSize }) => drawHumanoidTexture(ctx, character, { layout, face, faceSize }),
      tintChannels: HUMANOID_TEXTURE_CHANNELS,
    },
    parts: buildParts(layout),
  };
}

export const placeholderPackThree: ThreePack = humanoidPack('nonOverlapping');
