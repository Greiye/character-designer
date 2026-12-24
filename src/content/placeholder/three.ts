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
 * - Hair is made of locks, each a chain of spring joints (bangs, sides,
 *   back, tails), so they sway and settle; hoops, pendants and scarf tails
 *   hang from spring joints too. Head and shoulder colliders keep them out.
 */
import type { CharacterData } from '../../core';
import * as THREE from 'three';
import { springJoint, type SpringParams } from '../../renderers/three/springs';
import type { BuildContext, ProceduralBinding, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { drawFace } from './face';
import { HUMANOID_ANIMATIONS, HUMANOID_CLIP_SHOULDERS, humanoidAnimations } from '../humanoid/animations';
import { HUMANOID_PROPS } from '../humanoid/props';
import { buildHumanoidSkeleton, skinHumanoid } from '../humanoid/rig';
import { FEMALE_SOFT_BONES, refineFemale, reshapeFemaleCm } from '../humanoid/female';
import {
  HUMANOID_FACE_LAYOUT,
  HUMANOID_TEXTURE_CHANNELS,
  cachedHumanoidTexture,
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
  'body.female': 0.33,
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

/** Moves and scales something modeled in design space onto a head or neck. */
export interface Fit {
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

/**
 * Wraps a design-space build so it lands on the Humanoid. With `anchorFrom`,
 * the build is relative to that anchor; with `under` as well, the build is
 * absolute but placed under the anchor `under` (so it follows its bone).
 */
function fitted(binding: ThreeBinding, fit: Fit, anchorFrom?: THREE.Vector3Tuple, under?: keyof typeof ANCHORS): ThreeBinding {
  if (binding.kind !== 'procedural') return binding;
  return {
    ...binding,
    ...(under ? { anchor: under } : {}),
    build: (ctx) => {
      const g = new THREE.Group();
      g.scale.copy(fit.scale);
      const offset = fit.to.clone().sub(fit.from.clone().multiply(fit.scale));
      if (under) g.position.copy(offset).sub(new THREE.Vector3(...fitPoint(ANCHOR_FIT[under], ANCHORS[under])));
      else if (!anchorFrom) g.position.copy(offset);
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

/** Torso/leg width and depth per body type. Arms move out with the shoulders. The female body has its own reshape. */
const BODY_SHAPE: Record<string, { width: number; depth: number }> = {
  'body.slim': { width: 0.88, depth: 0.9 },
  'body.average': { width: 1, depth: 1 },
  'body.broad': { width: 1.16, depth: 1.12 },
};
const FEMALE = 'body.female';
const SHOULDER_CM = 18;

/** Reshapes a mesh point (centimeters) for a body type: torso and legs widen or slim, arms move with the shoulders, the head stays. */
function reshapeCm(body: string): (x: number, y: number, z: number) => THREE.Vector3Tuple {
  if (body === FEMALE) return reshapeFemaleCm;
  const shape = BODY_SHAPE[body] ?? BODY_SHAPE['body.average']!;
  return (x, y, z) => {
    const neckUp = y > 150; // leave the head alone
    const ax = Math.abs(x);
    const nx = neckUp ? x : ax <= SHOULDER_CM ? x * shape.width : x + Math.sign(x) * SHOULDER_CM * (shape.width - 1);
    return [nx, y, neckUp || ax > SHOULDER_CM ? z : z * shape.depth];
  };
}

/** Mesh corners before reshaping (centimeters) and their UVs; the female body has more triangles where it curves. */
function bodySource(layout: UvLayout, body: string): { positions: Float32Array; uvs: Float32Array } {
  const { positions, uv } = humanoidData();
  return body === FEMALE ? refineFemale(positions, uv[layout]) : { positions, uvs: uv[layout] };
}

/** The Humanoid mesh in meters with one UV set, reshaped for a body type. */
export function humanoidGeometry(layout: UvLayout, body = 'body.average', source = bodySource(layout, body)): THREE.BufferGeometry {
  const { positions, uvs } = source;
  const reshape = reshapeCm(body);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = reshape(positions[i]!, positions[i + 1]!, positions[i + 2]!);
    out[i] = x / 100;
    out[i + 1] = y / 100;
    out[i + 2] = z / 100;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs.slice(), 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** The skinned body: Humanoid mesh + skeleton (bones named as in `HUMANOID_BONES`), in bind pose. */
export function humanoidBody(layout: UvLayout, body: string, material: THREE.Material): THREE.SkinnedMesh {
  const source = bodySource(layout, body);
  const soft = body === FEMALE ? FEMALE_SOFT_BONES : [];
  const geometry = humanoidGeometry(layout, body, source);
  skinHumanoid(geometry, source.positions, soft);
  const skinned = new THREE.SkinnedMesh(geometry, material);
  const { root, skeleton } = buildHumanoidSkeleton(reshapeCm(body), soft);
  skinned.add(root);
  skinned.bind(skeleton);
  // Bones move it past its bind-pose bounds.
  skinned.frustumCulled = false;
  return skinned;
}

function buildBody(id: string, layout: UvLayout) {
  return procedural((ctx) => {
    const body = humanoidBody(layout, id, ctx.textureMaterial());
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

interface LockOptions {
  /** Segment count and length (design units). */
  segments: number;
  length: number;
  /** Half-width at the root and at the tip. */
  width: number;
  tip?: number;
  /** Depth relative to width (flat locks < 1). */
  depth?: number;
  /** Sides of each segment's cross-section. */
  sides?: number;
  spring?: SpringParams;
  /** Stiffness multiplier from root to tip (tips are looser). */
  looser?: number;
}

/**
 * A hair lock: a chain of spring joints, each holding one tapered segment.
 * It hangs along the root joint's local -Y; set the root's position and
 * rotation to place it.
 */
function lock(ctx: BuildContext, o: LockOptions): THREE.Group {
  const seg = o.length / o.segments;
  const tip = o.tip ?? o.width * 0.15;
  let root: THREE.Group | null = null;
  let parent: THREE.Group | null = null;
  for (let i = 0; i < o.segments; i++) {
    const r0 = o.width + (tip - o.width) * (i / o.segments);
    const r1 = o.width + (tip - o.width) * ((i + 1) / o.segments);
    const stiffness = (o.spring?.stiffness ?? 12) * Math.pow(o.looser ?? 0.75, i);
    const joint = springJoint(seg, { hitRadius: r1 * 0.3, ...o.spring, stiffness });
    const geometry = new THREE.CylinderGeometry(r0, r1, seg * 1.04, o.sides ?? 5, 1);
    geometry.translate(0, -seg / 2, 0);
    const piece = mesh(geometry, ctx.material('hair'));
    piece.scale.z = o.depth ?? 0.45;
    joint.add(piece);
    if (parent) {
      joint.position.y = -seg;
      parent.add(joint);
    } else root = joint;
    parent = joint;
  }
  return root!;
}

/** A lock rooted on the head at `angle` around it (0 = front, +x = character's left), hanging down. */
function headLock(ctx: BuildContext, angle: number, dy: number, tilt: number, o: LockOptions, out = 1.06): THREE.Group {
  const l = lock(ctx, o);
  l.position.set(Math.sin(angle) * HEAD_R * HEAD_SCALE.x * out, HEAD_Y + dy, Math.cos(angle) * HEAD_R * HEAD_SCALE.z * out);
  l.rotation.set(-tilt, angle, 0, 'YXZ');
  return l;
}

/** Bangs across the forehead: short chains that brush aside when the head turns. */
function fringe(ctx: BuildContext, count: number, length: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const x = (i / (count - 1) - 0.5) * 0.5;
    const { position } = onFace(x, 0.17, 0.03);
    const bang = lock(ctx, { segments: 2, length, width: 0.055, tip: 0.008, depth: 0.6, spring: { stiffness: 20, gravity: 0.2 } });
    bang.position.copy(position);
    bang.rotation.set(-0.3, x * 0.6, 0, 'YXZ');
    g.add(bang);
  }
  return g;
}

/** Locks around the sides and back, leaving the face open. */
function curtain(ctx: BuildContext, count: number, from: number, o: LockOptions, flare: number, dy = 0.06): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const angle = from + ((Math.PI * 2 - from * 2) * i) / (count - 1);
    g.add(headLock(ctx, angle, dy, flare, o));
  }
  return g;
}

const HAIR: Record<string, ThreeBinding> = {
  'hair.crop': procedural((ctx) => group(hairCap(ctx), fringe(ctx, 6, 0.12))),
  'hair.spiky': procedural((ctx) => {
    const g = group(hairCap(ctx), fringe(ctx, 5, 0.16));
    const down = new THREE.Vector3(0, -1, 0);
    for (let i = 0; i < 11; i++) {
      const angle = (i / 11) * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(angle) * 0.75, 0.75, Math.sin(angle) * 0.75 - 0.25).normalize();
      // Spikes are stiff springs pointing out: they only jiggle.
      const spike = lock(ctx, { segments: 2, length: 0.32, width: 0.07, tip: 0.004, depth: 1, spring: { stiffness: 40, gravity: 0.05 }, looser: 0.9 });
      spike.position.set(0, HEAD_Y + 0.05, 0).addScaledVector(dir, HEAD_R * 1.0);
      spike.quaternion.setFromUnitVectors(down, dir);
      g.add(spike);
    }
    return g;
  }),
  'hair.bob': procedural((ctx) =>
    group(
      hairCap(ctx, 0.46),
      curtain(ctx, 13, 1.05, { segments: 3, length: 0.5, width: 0.085, tip: 0.05, spring: { stiffness: 14, drag: 0.25 } }, 0.12),
      fringe(ctx, 7, 0.11),
    ),
  ),
  'hair.long': procedural((ctx) =>
    group(
      hairCap(ctx, 0.46),
      curtain(ctx, 15, 0.95, { segments: 4, length: 1.08, width: 0.085, tip: 0.04, spring: { stiffness: 11, drag: 0.25, gravity: 0.5 } }, 0.16),
      fringe(ctx, 5, 0.13),
    ),
  ),
  'hair.twintails': procedural((ctx) =>
    group(
      hairCap(ctx),
      fringe(ctx, 6, 0.11),
      pair((side) => {
        const tail = lock(ctx, { segments: 4, length: 0.72, width: 0.1, tip: 0.035, depth: 1, sides: 6, spring: { stiffness: 9, drag: 0.2, gravity: 0.6 } });
        const tie = mesh(new THREE.TorusGeometry(0.07, 0.025, SEG.tube, SEG.ring), ctx.material('accent'));
        tie.rotation.x = Math.PI / 2;
        const g = group(tail, tie);
        g.position.set(side * HEAD_R * 1.05, HEAD_Y + 0.08, -0.05);
        g.rotation.z = side * 0.3;
        return g;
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

const NECKWEAR: Record<string, ThreeBinding> = {
  'acc.scarf': procedural((ctx) => {
    const wrap = mesh(new THREE.TorusGeometry(0.15, 0.06, SEG.tube + 1, 9), ctx.material('accent'));
    wrap.rotation.x = Math.PI / 2;
    // The tail is a two-joint chain hanging from the knot.
    const knot = springJoint(0.19, { stiffness: 10, drag: 0.3, gravity: 0.6 });
    const lower = springJoint(0.19, { stiffness: 8, drag: 0.3, gravity: 0.6 });
    for (const [joint, shade] of [[knot, 0.9], [lower, 0.82]] as const) {
      const piece = mesh(new THREE.BoxGeometry(0.1, 0.2, 0.04), ctx.material('accent', { shade }));
      piece.position.y = -0.095;
      joint.add(piece);
    }
    lower.position.y = -0.19;
    knot.add(lower);
    knot.position.set(0.1, -0.03, bodyRadius(ctx) * 0.72 + 0.04);
    knot.rotation.z = 0.12;
    return group(wrap, knot);
  }, 'body', 'neck'),
  'neck.pendant': procedural((ctx) => {
    const chain = mesh(new THREE.TorusGeometry(0.15, 0.007, 3, 12), ctx.material(null, { color: '#b9b2a0' }));
    chain.rotation.x = Math.PI / 2 - 0.75;
    chain.position.set(0, -0.08, 0.06);
    const gem = mesh(new THREE.OctahedronGeometry(0.04, 0), ctx.material('accent'));
    gem.scale.set(0.8, 1.2, 0.5);
    gem.position.y = -0.05;
    const drop = springJoint(0.06, { stiffness: 7, drag: 0.15, gravity: 0.8 });
    drop.position.set(0, -0.1, bodyRadius(ctx) * 0.72 * 0.55 + 0.06);
    drop.add(gem);
    return group(chain, drop);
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
const BEARD_PARTS = ['beard.stubble', 'beard.short', 'beard.full'];
const OUTFIT_PARTS = ['outfit.tee', 'outfit.jacket', 'outfit.robe', 'outfit.armor'];

const ANCHORED: Record<string, ThreeBinding>[] = [HATS, GLASSES, EARRINGS, NECKWEAR];

/** Design-space measures, for fitting the accessories onto another head. */
export const DESIGN_HEAD = {
  center: [0, HEAD_Y, 0] as THREE.Vector3Tuple,
  radii: [HEAD_R * HEAD_SCALE.x, HEAD_R * HEAD_SCALE.y, HEAD_R * HEAD_SCALE.z] as THREE.Vector3Tuple,
  neck: [0, NECK_Y, 0] as THREE.Vector3Tuple,
  anchors: ANCHORS,
};

/** Hats, glasses, earrings and neckwear, fitted onto a head and neck other than the Humanoid's. */
export function accessoryParts(head: Fit, neck: Fit): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const set of ANCHORED) {
    for (const [id, binding] of Object.entries(set)) {
      const anchor = (binding.kind === 'procedural' && binding.anchor) as keyof typeof ANCHORS;
      parts[id] = fitted(binding, anchor === 'neck' ? neck : head, ANCHORS[anchor]);
    }
  }
  return parts;
}

function buildParts(layout: UvLayout): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const id of [...Object.keys(BODY_SHAPE), FEMALE]) parts[id] = buildBody(id, layout);
  for (const id of FACE_PARTS) parts[id] = { kind: 'face' };
  for (const id of BEARD_PARTS) parts[id] = { kind: 'face' };
  for (const id of OUTFIT_PARTS) parts[id] = { kind: 'texture' };
  // Hair is built around the head and hangs under the head anchor, so it follows the head bone.
  for (const [id, binding] of Object.entries(HAIR)) parts[id] = fitted(binding, FIT_HEAD, undefined, 'head');
  for (const set of ANCHORED) {
    for (const [id, binding] of Object.entries(set)) {
      const anchor = (binding.kind === 'procedural' && binding.anchor) as keyof typeof ANCHORS;
      parts[id] = fitted(binding, ANCHOR_FIT[anchor], ANCHORS[anchor]);
    }
  }
  return parts;
}

/** Face and jaw width sliders: widens the head of the body mesh in place. */
function shapeHead(root: THREE.Object3D, shape: CharacterData['shape']): void {
  const width = 0.09 * (shape?.faceWidth ?? 0);
  const jaw = 0.17 * (shape?.jaw ?? 0);
  const key = `${width}|${jaw}`;
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { geometry } = mesh;
    const store = geometry.userData as { headKey?: string; restX?: Float32Array };
    if ((store.headKey ?? '0|0') === key) return;
    store.headKey = key;
    const p = geometry.getAttribute('position');
    const rest = (store.restX ??= Float32Array.from({ length: p.count }, (_, i) => p.getX(i)));
    const head = mesh.skeleton.bones.findIndex((b) => b.name === 'head');
    const index = geometry.getAttribute('skinIndex');
    const weight = geometry.getAttribute('skinWeight');
    const eyeY = HUMANOID_HEAD.center.y;
    for (let i = 0; i < p.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (index.getComponent(i, k) === head) w += weight.getComponent(i, k);
      const low = Math.min(1, Math.max(0, (eyeY - p.getY(i)) / 0.06));
      p.setX(i, rest[i]! * (1 + w * (width + jaw * low)));
    }
    p.needsUpdate = true;
  });
}

export { layerClips } from '../humanoid/actions';

const FACE_SIZE = 512;

/** The pack for one UV layout of the Humanoid. */
export function humanoidPack(layout: UvLayout = 'nonOverlapping'): ThreePack {
  const paintTexture = cachedHumanoidTexture(layout);
  return {
    registry: 'placeholder',
    renderer: 'three',
    camera: { position: [0, 1.15, 4.6], target: [0, 1.0, 0], fov: 30, minDistance: 0.6, head: { position: [0.18, 1.68, 1.25], target: [0, 1.65, 0] } },
    flatShading: true,
    anchors: Object.fromEntries(
      Object.entries(ANCHORS).map(([k, p]) => [
        k,
        { position: fitPoint(ANCHOR_FIT[k as keyof typeof ANCHORS], p), bone: k === 'neck' ? 'neck' : 'head' },
      ]),
    ),
    // Bones from the rig; the renderer plays `idle` and these clips by name.
    animations: humanoidAnimations(),
    animationInfo: HUMANOID_ANIMATIONS,
    props: HUMANOID_PROPS,
    clipShoulders: HUMANOID_CLIP_SHOULDERS,
    idleAnimation: 'idle',
    face: {
      size: FACE_SIZE,
      draw: (ctx, character, options) => drawFace(ctx, character, { ...options, layout: HUMANOID_FACE_LAYOUT }),
      slots: ['eyes', 'brows', 'mouth', 'beard'],
      tintChannels: ['eyes', 'hair', 'skin'],
    },
    // Head and shoulders, for hair locks and dangling accessories (meters).
    springColliders: [
      { position: HUMANOID_HEAD.center.toArray(), radius: 0.075, bone: 'head' },
      { position: [0, 1.36, -0.005], radius: 0.11, bone: 'chest' },
      { position: [0.13, 1.43, -0.005], radius: 0.065, bone: 'chest' },
      { position: [-0.13, 1.43, -0.005], radius: 0.065, bone: 'chest' },
    ],
    texture: {
      size: 2048,
      draw: (ctx, character, { face, faceSize }) => paintTexture(ctx, character, face ?? null, faceSize ?? FACE_SIZE),
      tintChannels: HUMANOID_TEXTURE_CHANNELS,
    },
    parts: buildParts(layout),
    update: (root, character) => shapeHead(root, character.shape),
  };
}

export const placeholderPackThree: ThreePack = humanoidPack('nonOverlapping');
