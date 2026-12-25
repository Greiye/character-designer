/**
 * 3D pack on the Humanoid base mesh (`../humanoid`): one low-poly, UV-mapped,
 * flat-shaded body keyed by the same part ids as the 2D pack.
 *
 * - The body is the Humanoid mesh; body types widen or slim its torso.
 * - Clothes are painted into the character texture (`../humanoid/clothes`);
 *   armor is low-poly meshes on the body's bones (`../humanoid/armor`).
 * - Eyes, brows and mouth are face decals: drawn per expression into a face
 *   square, which is warped onto the head's UVs.
 * - Hair and accessories are built in a roomy "design head" space below and
 *   fitted onto the Humanoid head; accessories hang off attach points.
 * - Hair and accessories are 2.5D: drawings (`./drawn`) on a few flat strips
 *   and cards, unlit and cut out. A hairstyle is a crown of fixed ribbons
 *   plus a handful of ribbons on short spring chains; hoops, pendants and
 *   scarf tails swing on one joint each. Head and shoulder colliders keep
 *   them out of the body.
 */
import type { CharacterData } from '../../core';
import * as THREE from 'three';
import { springData, springJoint, type SpringParams } from '../../renderers/three/springs';
import type { BuildContext, ProceduralBinding, ThreeBinding, ThreePack } from '../../renderers/three/types';
import { drawnTexture, strandTexture, type DrawingName, type Strands } from './drawn';
import { drawFace } from './face';
import { HUMANOID_ANIMATIONS, HUMANOID_CLIP_SHOULDERS, humanoidAnimations } from '../humanoid/animations';
import { HUMANOID_ARMOR, buildArmor } from '../humanoid/armor';
import { HUMANOID_PROPS } from '../humanoid/props';
import { buildHumanoidSkeleton, skinHumanoid } from '../humanoid/rig';
import { FEMALE_SOFT_BONES, refineFemale, reshapeFemaleCm } from '../humanoid/female';
import {
  HUMANOID_CLOTHES,
  HUMANOID_FACE_LAYOUT,
  HUMANOID_TEXTURE_CHANNELS,
  cachedHumanoidTexture,
  humanoidData,
  type UvLayout,
} from '../humanoid';

// Design space: hair and accessories are modeled around this big head, then fitted (see FIT).
export const HEAD_Y = 1.72;
export const HEAD_R = 0.36;
export const HEAD_SCALE = new THREE.Vector3(1, 1.08, 0.95);
const NECK_Y = 1.18;
const CROWN_Y = HEAD_Y + HEAD_R * HEAD_SCALE.y * 0.62;
/** Ears sit just inside the head's silhouette. */
export const EAR_X = HEAD_R * 0.86;
export const EAR_Y = HEAD_Y - 0.02;

const BODY_R: Record<string, number> = {
  'body.slim': 0.3,
  'body.average': 0.36,
  'body.broad': 0.44,
  'body.female': 0.33,
};

const bodyRadius = (ctx: BuildContext) => BODY_R[ctx.character.parts.body ?? ''] ?? 0.36;

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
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
export function decal(object: THREE.Object3D, x: number, dy: number, lift?: number, spin = 0): THREE.Object3D {
  const { position, normal } = onFace(x, dy, lift);
  object.position.copy(position);
  object.lookAt(position.clone().add(normal));
  object.rotateZ(spin);
  return object;
}

/** Moves an object built in character space into an anchor's local space. */
export function at(anchor: THREE.Vector3Tuple, object: THREE.Object3D): THREE.Object3D {
  object.position.sub(new THREE.Vector3(...anchor));
  return object;
}

export const procedural = (build: ProceduralBinding['build'], variantsBy?: string, anchor?: string): ProceduralBinding => ({
  kind: 'procedural',
  build,
  ...(variantsBy ? { variantsBy } : {}),
  ...(anchor ? { anchor } : {}),
});

/** Builds both sides: `make(side)` with side = 1 (character's right, screen left) and -1. */
export function pair(make: (side: 1 | -1) => THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.add(make(1), make(-1));
  return group;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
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
export function fitted(binding: ThreeBinding, fit: Fit, anchorFrom?: THREE.Vector3Tuple, under?: keyof typeof ANCHORS): ThreeBinding {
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
export const ANCHORS = {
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

type Row = THREE.Vector3[];

/** One material per drawing and shade for each build, instead of one per strip. */
const drawnMaterials = new WeakMap<BuildContext, Map<string, THREE.Material>>();
function drawnMaterial(ctx: BuildContext, channel: string | null, key: string, map: THREE.Texture, shade = 1): THREE.Material {
  let materials = drawnMaterials.get(ctx);
  if (!materials) drawnMaterials.set(ctx, (materials = new Map()));
  const id = `${channel}|${key}|${shade}`;
  let material = materials.get(id);
  if (!material) materials.set(id, (material = ctx.material(channel, { unlit: true, map, shade })));
  return material;
}
const hairMaterial = (ctx: BuildContext, kind: Strands, shade?: number) => drawnMaterial(ctx, 'hair', kind, strandTexture(kind), shade);
const accentMaterial = (ctx: BuildContext, name: DrawingName, shade?: number) => drawnMaterial(ctx, 'accent', name, drawnTexture(name), shade);
const plainMaterial = (ctx: BuildContext, name: DrawingName) => drawnMaterial(ctx, null, name, drawnTexture(name));

/** Flat strips as one geometry. Each strip is rows of points (all rows equally long); u runs along a row, v from the first row to the last. */
function strips(list: { rows: Row[]; v0?: number; v1?: number }[]): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const { rows, v0 = 0, v1 = 1 } of list) {
    const first = position.length / 3;
    const n = rows[0]!.length;
    rows.forEach((row, i) => {
      row.forEach((p, k) => {
        position.push(p.x, p.y, p.z);
        uv.push(k / (n - 1), v0 + ((v1 - v0) * i) / (rows.length - 1));
      });
      if (!i) return;
      for (let k = 0; k < n - 1; k++) {
        const a = first + (i - 1) * n + k;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const CROWN_RIBBONS = 8;

/**
 * Ribbons from the top of the head down to the hairline, as one fixed mesh.
 * `front` and `back` are how far down they reach (fraction of a half turn).
 * With `tips` they end in points, for hair that stops there.
 */
function crown(ctx: BuildContext, front: number, back: number, tips = false): THREE.Mesh {
  const half = (Math.PI / CROWN_RIBBONS) * 1.15;
  const list = Array.from({ length: CROWN_RIBBONS }, (_, i) => {
    const angle = ((i + 0.5) / CROWN_RIBBONS) * Math.PI * 2;
    const down = Math.PI * (front + ((back - front) * (1 - Math.cos(angle))) / 2);
    const point = (phi: number, a: number, r: number) =>
      new THREE.Vector3(Math.sin(a) * Math.sin(phi), Math.cos(phi), Math.cos(a) * Math.sin(phi)).multiplyScalar(HEAD_R * r);
    // One edge rides over the neighbor, like shingles.
    return { rows: [0.02, 0.27, 0.52, 0.77, 1].map((k) => [point(k * down, angle - half, 1.1), point(k * down, angle + half, 1.16)]) };
  });
  const m = mesh(strips(list), hairMaterial(ctx, tips ? 'lock' : 'crown'));
  m.position.y = HEAD_Y + 0.01;
  m.scale.copy(HEAD_SCALE);
  if (underHat(ctx)) m.scale.multiplyScalar(0.96); // pressed flat
  m.rotation.x = -0.2;
  return m;
}

interface LockOptions {
  /** Spring joints in the chain. Keep it at 1 or 2. */
  joints: number;
  length: number;
  /** Half-width at the root and at the tip. */
  width: number;
  tip?: number;
  /** Straight pieces per joint: more follow a curl more smoothly without another spring. */
  bends?: number;
  /** Total bend from root to tip in radians: positive curls in toward the head, negative flicks out. */
  curl?: number;
  /** Two crossed ribbons, for locks seen from every side (tails, spikes). */
  crossed?: boolean;
  /** Multiplier on the hair color. */
  shade?: number;
  spring?: SpringParams;
}

/**
 * A hair lock: one drawn ribbon on a short chain of spring joints. It hangs
 * along the root joint's local -Y and faces +Z; set the root's position and
 * rotation to place it.
 */
function lock(ctx: BuildContext, o: LockOptions): THREE.Group {
  const bends = o.bends ?? 1;
  const total = o.joints * bends;
  const step = o.length / total;
  const turn = (o.curl ?? 0) / total;
  const tip = o.tip ?? o.width;
  const material = hairMaterial(ctx, 'lock', o.shade);
  let root: THREE.Group | null = null;
  let parent: { joint: THREE.Group; end: THREE.Vector3; heading: number } | null = null;
  for (let j = 0; j < o.joints; j++) {
    const row = (y: number, z: number, k: number, across: 'x' | 'z'): Row => {
      const r = o.width + (tip - o.width) * (k / total);
      return across === 'x' ? [new THREE.Vector3(-r, y, z), new THREE.Vector3(r, y, z)] : [new THREE.Vector3(0, y, z - r), new THREE.Vector3(0, y, z + r)];
    };
    const at = new THREE.Vector3();
    let heading = 0;
    const points = [at.clone()];
    for (let i = 0; i < bends; i++) {
      heading += turn;
      at.add(new THREE.Vector3(0, -Math.cos(heading), -Math.sin(heading)).multiplyScalar(step));
      points.push(at.clone());
    }
    const list = (o.crossed ? (['x', 'z'] as const) : (['x'] as const)).map((across) => ({
      rows: points.map((p, i) => row(p.y, p.z, j * bends + i, across)),
      v0: j / o.joints,
      v1: (j + 1) / o.joints,
    }));
    const joint = new THREE.Group();
    joint.userData.spring = springData(at.length(), {
      hitRadius: 0.02,
      ...o.spring,
      stiffness: (o.spring?.stiffness ?? 12) * Math.pow(0.7, j),
      axis: at.clone().normalize().toArray(),
    });
    joint.add(mesh(strips(list), material));
    if (parent) {
      joint.position.copy(parent.end);
      joint.rotation.x = parent.heading;
      parent.joint.add(joint);
    } else root = joint;
    parent = { joint, end: at, heading };
  }
  return root!;
}

/** A lock rooted on the head at `angle` around it (0 = front, +x = character's left), hanging down. */
function headLock(ctx: BuildContext, angle: number, dy: number, tilt: number, o: LockOptions, out = 1.08): THREE.Group {
  const l = lock(ctx, o);
  l.position.set(Math.sin(angle) * HEAD_R * HEAD_SCALE.x * out, HEAD_Y + dy, Math.cos(angle) * HEAD_R * HEAD_SCALE.z * out);
  l.rotation.set(-tilt, angle, 0, 'YXZ');
  return l;
}

/** Hats that cover the top of the head. Hair is rebuilt when the hat changes, tucked in under these. */
const COVERING_HATS = ['hat.cap', 'hat.beanie', 'hat.wizard', 'hat.helmet'];
const underHat = (ctx: BuildContext) => COVERING_HATS.includes(ctx.character.parts.hat ?? '');

/** Bangs: a few wide ribbons fanned over the forehead, one joint each. Entries are [x, sideways turn, length]. */
function bangs(ctx: BuildContext, list: [number, number, number][], width = 0.12): THREE.Group {
  const g = new THREE.Group();
  // Under a hat they start lower and lie flat, coming out below its edge.
  const tucked = underHat(ctx);
  list.forEach(([x, turn, full], i) => {
    const length = tucked ? full * 0.5 : full;
    // Later ones lie on top.
    // Outer ones stand off further, to clear the corners of the low-poly forehead.
    const { position } = onFace(x, tucked ? 0.17 : 0.27, 0.024 + Math.abs(x) * 0.2 + i * 0.004);
    const bang = lock(ctx, { joints: 1, bends: 3, length, width, tip: width * 0.9, curl: tucked ? 0.3 : 0.8, spring: { stiffness: 22, gravity: 0.1, maxAngle: 0.5 } });
    bang.position.copy(position);
    bang.rotation.set(tucked ? -0.3 : -0.82, x * 1.4, turn, 'YXZ');
    g.add(bang);
  });
  return g;
}
const STRAIGHT_BANGS: [number, number, number][] = [[-0.18, -0.25, 0.35], [0.18, 0.25, 0.35], [-0.07, 0, 0.29], [0.08, 0, 0.29]];

/** Ribbons around the sides and back, leaving the face open. Every other one is a little darker and sits further in. */
function curtain(ctx: BuildContext, count: number, from: number, tilt: number, dy: number, o: LockOptions, out = 1.02): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const angle = from + ((Math.PI * 2 - from * 2) * i) / (count - 1);
    const under = i % 2 === 1;
    g.add(headLock(ctx, angle, dy, tilt, { ...o, shade: under ? 0.86 : 1 }, under ? out - 0.05 : out));
  }
  return g;
}

const HAIR: Record<string, ThreeBinding> = {
  'hair.crop': procedural((ctx) => group(crown(ctx, 0.43, 0.72, true), bangs(ctx, STRAIGHT_BANGS))),
  'hair.spiky': procedural((ctx) => {
    const g = group(crown(ctx, 0.43, 0.7, true), bangs(ctx, [[-0.17, -0.35, 0.34], [0.17, 0.35, 0.34], [0, 0.12, 0.33]]));
    if (underHat(ctx)) return g; // the hat flattens the spikes
    const down = new THREE.Vector3(0, -1, 0);
    // Stiff springs pointing up and back: they only jiggle.
    for (const [x, y, z] of [[0, 1, 0.45], [-0.6, 0.8, 0.1], [0.6, 0.8, 0.1], [0, 1, -0.35], [-0.6, 0.45, -0.6], [0.6, 0.45, -0.6]] as const) {
      const dir = new THREE.Vector3(x, y, z).normalize();
      const spike = lock(ctx, { joints: 1, length: 0.36, width: 0.15, tip: 0.1, crossed: true, spring: { stiffness: 40, gravity: 0.05, maxAngle: 0.3 } });
      spike.position.set(0, HEAD_Y, 0).addScaledVector(dir, HEAD_R * 0.95);
      spike.quaternion.setFromUnitVectors(down, dir);
      g.add(spike);
    }
    return g;
  }),
  'hair.bob': procedural((ctx) =>
    group(
      crown(ctx, 0.43, 0.54),
      curtain(ctx, 8, 1.0, 0.3, 0.12, { joints: 1, bends: 3, length: 0.56, width: 0.17, tip: 0.15, curl: 0.75, spring: { stiffness: 14, drag: 0.25, maxAngle: 0.6 } }),
      bangs(ctx, STRAIGHT_BANGS),
    ),
  ),
  'hair.long': procedural((ctx) =>
    group(
      crown(ctx, 0.43, 0.54),
      curtain(ctx, 8, 1.0, 0.2, 0.12, { joints: 2, length: 1.15, width: 0.17, tip: 0.17, curl: 0.1, spring: { stiffness: 11, drag: 0.25, gravity: 0.5, hitRadius: 0.06 } }),
      bangs(ctx, STRAIGHT_BANGS),
    ),
  ),
  'hair.twintails': procedural((ctx) =>
    group(
      crown(ctx, 0.43, 0.72, true),
      bangs(ctx, STRAIGHT_BANGS),
      pair((side) => {
        const tail = lock(ctx, { joints: 2, bends: 2, length: 0.85, width: 0.13, tip: 0.13, curl: 0.35, crossed: true, spring: { stiffness: 9, drag: 0.2, gravity: 0.6 } });
        const tie = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 6, 1, true), accentMaterial(ctx, 'band'));
        const g = group(tail, tie);
        g.position.set(side * HEAD_R * 1.08, HEAD_Y + 0.1, -0.05);
        g.rotation.z = side * 0.35;
        return g;
      }),
    ),
  ),
  // Big ribbons from a side parting, out over the ears and back in at the jaw.
  'hair.swept': procedural((ctx) =>
    group(
      crown(ctx, 0.43, 0.5),
      curtain(ctx, 7, 0.95, 0.75, 0.22, { joints: 1, bends: 4, length: 0.86, width: 0.21, tip: 0.17, curl: 1.9, spring: { stiffness: 16, drag: 0.28, gravity: 0.2, maxAngle: 0.5 } }, 0.9),
      bangs(ctx, [[-0.14, -0.9, 0.42], [0.16, 0.7, 0.4], [0.02, -0.75, 0.5]], 0.14),
    ),
  ),
};

// ---------------------------------------------------------------- accessories (one per attach point)

/** A flat drawn card, facing +Z. */
const card = (width: number, height: number, material: THREE.Material) => mesh(new THREE.PlaneGeometry(width, height), material);

/** Two cards crossed at a right angle, so something small shows from every side. */
function crossed(width: number, height: number, material: THREE.Material): THREE.Group {
  const side = card(width, height, material);
  side.rotation.y = Math.PI / 2;
  return group(card(width, height, material), side);
}

/** An open band (cylinder without caps), 8 sides. */
const band = (top: number, bottom: number, height: number, material: THREE.Material) => mesh(new THREE.CylinderGeometry(top, bottom, height, 8, 1, true), material);

/** Dome over the top of the head, in crown-anchor space. */
function dome(ctx: BuildContext, drawing: DrawingName, grow: number, coverage: number): THREE.Mesh {
  const d = mesh(new THREE.SphereGeometry(HEAD_R * (1.23 + grow), 8, 3, 0, Math.PI * 2, 0, Math.PI * coverage), accentMaterial(ctx, drawing));
  d.position.y = HEAD_Y + 0.02;
  d.scale.copy(HEAD_SCALE);
  d.rotation.x = -0.2;
  return at(ANCHORS.crown, d) as THREE.Mesh;
}

const HATS: Record<string, ThreeBinding> = {
  'acc.headband': procedural((ctx) => {
    const ring = band(HEAD_R * 1.2, HEAD_R * 1.25, 0.075, accentMaterial(ctx, 'band'));
    ring.position.y = HEAD_Y + 0.14;
    ring.rotation.x = -0.3;
    return at(ANCHORS.crown, ring);
  }, undefined, 'crown'),
  'hat.cap': procedural((ctx) => {
    const visor = card(0.62, 0.36, accentMaterial(ctx, 'visor', 0.85));
    visor.position.set(0, HEAD_Y + 0.17, HEAD_R + 0.17);
    visor.rotation.x = -Math.PI / 2 + 0.3;
    return group(dome(ctx, 'panels', 0, 0.44), at(ANCHORS.crown, visor));
  }, undefined, 'crown'),
  'hat.beanie': procedural((ctx) => {
    const cuff = band(HEAD_R * 1.26, HEAD_R * 1.29, 0.13, accentMaterial(ctx, 'ribbed', 0.9));
    cuff.position.y = HEAD_Y + 0.13;
    cuff.rotation.x = -0.2;
    const pom = crossed(0.19, 0.19, accentMaterial(ctx, 'pompom'));
    pom.position.set(0, HEAD_Y + HEAD_R * 1.42, -0.08);
    return group(dome(ctx, 'knit', 0.02, 0.45), at(ANCHORS.crown, cuff), at(ANCHORS.crown, pom));
  }, undefined, 'crown'),
  'hat.wizard': procedural((ctx) => {
    const brim = card(1.2, 1.2, accentMaterial(ctx, 'brim', 0.85));
    brim.position.y = HEAD_Y + 0.2;
    brim.rotation.x = -Math.PI / 2 - 0.15;
    const cone = mesh(new THREE.ConeGeometry(HEAD_R * 1.12, 0.85, 7, 1, true), accentMaterial(ctx, 'cone'));
    cone.position.set(0, HEAD_Y + 0.6, -0.06);
    cone.rotation.x = -0.2;
    return group(at(ANCHORS.crown, brim), at(ANCHORS.crown, cone));
  }, undefined, 'crown'),
};

const HELMET_SIDES = 10;
/** Size against the head, just over the tucked-in hair. */
const HELMET_R = HEAD_R * 1.36;

/** Rings from the top of the helmet to its edge, which is high over the brow and low over the ears and neck. */
function helmetShell(): { shell: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const point = (k: number, i: number, r: number) => {
    const a = (i / HELMET_SIDES) * Math.PI * 2;
    const front = (1 + Math.cos(a)) / 2;
    const phi = k * Math.PI * (0.63 - 0.22 * front * front);
    return new THREE.Vector3(Math.sin(a) * Math.sin(phi), Math.cos(phi), Math.cos(a) * Math.sin(phi)).multiplyScalar(HELMET_R * r);
  };
  const ring = (k: number, r = 1): Row => Array.from({ length: HELMET_SIDES + 1 }, (_, i) => point(k, i, r));
  return {
    shell: strips([{ rows: [ring(0.02), ring(0.4), ring(0.75), ring(1)] }]),
    edge: strips([{ rows: [ring(1), ring(1.04, 0.9)] }]),
  };
}

/** Solid and lit like the rest of the armor, so the realistic look wears it too. */
export const HELMETS: Record<string, ThreeBinding> = {
  'hat.helmet': procedural((ctx) => {
    const plate = ctx.material('armor', { shade: 0.82 });
    const light = ctx.material('armor');
    const dark = ctx.material('armor', { shade: 0.35 });
    const { shell, edge } = helmetShell();
    const dome = group(mesh(shell, plate), mesh(edge, dark));
    dome.position.set(0, HEAD_Y + 0.03, 0.01);
    dome.scale.copy(HEAD_SCALE).multiply(new THREE.Vector3(1.03, 1, 1.06));
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, tilt = 0) => {
      const b = mesh(new THREE.BoxGeometry(w, h, d), material);
      b.position.set(x, HEAD_Y + y, z);
      b.rotation.x = tilt;
      return b;
    };
    // Mount over the brow, rails along the sides, headset on both ears and a microphone on one.
    const g = group(
      dome,
      box(0.17, 0.13, 0.05, dark, 0, 0.3, HELMET_R * 0.87, -0.5),
      box(0.09, 0.09, 0.05, light, 0, 0.3, HELMET_R * 0.93, -0.5),
      pair((side) => {
        const rail = box(0.04, 0.06, 0.26, dark, side * HELMET_R * 0.97, 0.09, 0, 0.12);
        const cup = mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.1, 6), light);
        cup.rotation.z = -side * (Math.PI / 2);
        cup.position.set(side * (HELMET_R + 0.01), HEAD_Y - 0.1, 0);
        return group(rail, cup);
      }),
    );
    const from = new THREE.Vector3(HELMET_R, HEAD_Y - 0.16, 0.06);
    const to = new THREE.Vector3(0.17, HEAD_Y - 0.26, HEAD_R * 1.12);
    const boom = mesh(new THREE.BoxGeometry(0.022, 0.022, from.distanceTo(to)), dark);
    boom.position.copy(from).add(to).multiplyScalar(0.5);
    boom.lookAt(to);
    g.add(boom, box(0.07, 0.05, 0.05, dark, 0.15, -0.26, HEAD_R * 1.12));
    for (const child of g.children) at(ANCHORS.crown, child);
    return g;
  }, undefined, 'crown'),
};

/** Glasses: one strip bent around the face, arms included. */
function eyewear(ctx: BuildContext, drawing: DrawingName): THREE.Mesh {
  const front = onFace(0, 0.017, 0.06).position.z;
  const corner = onFace(0.25, 0.017, 0.022).position;
  // Five equal parts of the drawing: arm, three across the face, arm.
  const path: [number, number][] = [[-HEAD_R * 0.9, 0.04], [-corner.x, corner.z], [-0.085, front], [0.085, front], [corner.x, corner.z], [HEAD_R * 0.9, 0.04]];
  const row = (y: number): Row => path.map(([x, z]) => new THREE.Vector3(x, HEAD_Y + y, z));
  return at(ANCHORS.eyes, mesh(strips([{ rows: [row(-0.065), row(0.1)] }]), plainMaterial(ctx, drawing))) as THREE.Mesh;
}

const GLASSES: Record<string, ThreeBinding> = {
  'acc.glasses': procedural((ctx) => eyewear(ctx, 'glasses.clear'), undefined, 'eyes'),
  'glasses.shades': procedural((ctx) => eyewear(ctx, 'glasses.dark'), undefined, 'eyes'),
};

/** Earrings hang off the `head` anchor so one part covers both ears. */
function earPair(make: (side: 1 | -1) => THREE.Object3D): THREE.Group {
  return pair((side) => {
    const piece = make(side);
    piece.position.add(new THREE.Vector3(side * EAR_X * 1.05, EAR_Y - 0.065 - HEAD_Y, 0.03));
    return piece;
  });
}

const EARRINGS: Record<string, ThreeBinding> = {
  'earrings.studs': procedural((ctx) => earPair(() => crossed(0.055, 0.055, accentMaterial(ctx, 'stud'))), undefined, 'head'),
  'earrings.hoops': procedural(
    (ctx) =>
      earPair((side) => {
        const hoop = card(0.12, 0.12, accentMaterial(ctx, 'hoop'));
        // Turned halfway, so the flat ring shows from the front and the side.
        hoop.rotation.y = side * 0.75;
        hoop.position.y = -0.055;
        const joint = springJoint(0.1, { stiffness: 6, drag: 0.1, gravity: 0.8 });
        joint.add(hoop);
        return joint;
      }),
    undefined,
    'head',
  ),
};

const NECKWEAR: Record<string, ThreeBinding> = {
  'acc.scarf': procedural((ctx) => {
    const wrap = band(0.17, 0.23, 0.13, accentMaterial(ctx, 'band'));
    wrap.position.y = 0.03;
    const knot = springJoint(0.4, { stiffness: 10, drag: 0.3, gravity: 0.5 });
    const row = (y: number): Row => [new THREE.Vector3(-0.065, y, 0), new THREE.Vector3(0.065, y, 0)];
    knot.add(mesh(strips([{ rows: [row(0), row(-0.4)] }]), accentMaterial(ctx, 'tail', 0.92)));
    knot.position.set(0.1, 0.02, bodyRadius(ctx) * 0.72 + 0.04);
    knot.rotation.z = 0.12;
    return group(wrap, knot);
  }, 'body', 'neck'),
  'neck.pendant': procedural((ctx) => {
    const z = bodyRadius(ctx) * 0.72 * 0.55 + 0.06;
    const chain = card(0.34, 0.24, plainMaterial(ctx, 'chain'));
    // Leans back so the ends reach the sides of the neck.
    chain.position.set(0, 0.0, z - 0.02);
    chain.rotation.x = -0.4;
    const drop = springJoint(0.1, { stiffness: 7, drag: 0.15, gravity: 0.8 });
    drop.position.set(0, -0.09, z + 0.03);
    const gem = card(0.075, 0.12, accentMaterial(ctx, 'gem'));
    gem.position.y = -0.055;
    drop.add(gem);
    return group(chain, drop);
  }, 'body', 'neck'),
  'neck.choker': procedural((ctx) => {
    const choker = band(0.142, 0.147, 0.055, accentMaterial(ctx, 'band'));
    choker.position.y = 0.1;
    const charm = card(0.045, 0.045, accentMaterial(ctx, 'stud', 0.9));
    charm.position.set(0, 0.06, 0.15);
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

const ANCHORED: Record<string, ThreeBinding>[] = [HATS, HELMETS, GLASSES, EARRINGS, NECKWEAR];

/** Design-space measures, for fitting the accessories onto another head. */
export const DESIGN_HEAD = {
  center: [0, HEAD_Y, 0] as THREE.Vector3Tuple,
  radii: [HEAD_R * HEAD_SCALE.x, HEAD_R * HEAD_SCALE.y, HEAD_R * HEAD_SCALE.z] as THREE.Vector3Tuple,
  neck: [0, NECK_Y, 0] as THREE.Vector3Tuple,
  anchors: ANCHORS,
};

function buildParts(layout: UvLayout): Record<string, ThreeBinding> {
  const parts: Record<string, ThreeBinding> = {};
  for (const id of [...Object.keys(BODY_SHAPE), FEMALE]) parts[id] = buildBody(id, layout);
  for (const id of FACE_PARTS) parts[id] = { kind: 'face' };
  for (const id of BEARD_PARTS) parts[id] = { kind: 'face' };
  for (const id of Object.keys(HUMANOID_CLOTHES)) parts[id] = { kind: 'texture' };
  for (const id of HUMANOID_ARMOR) {
    parts[id] = {
      kind: 'procedural',
      // Packs sit further out over a chest plate.
      variantsBy: id.startsWith('back.') ? ['body', 'chest'] : 'body',
      build: (ctx) => {
        const body = ctx.character.parts.body ?? 'body.average';
        return buildArmor(id, { positions: bodySource(layout, body).positions, reshape: reshapeCm(body) }, ctx);
      },
    };
  }
  // Hair is built around the head and hangs under the head anchor, so it follows the head bone.
  for (const [id, binding] of Object.entries(HAIR)) parts[id] = { ...fitted(binding, FIT_HEAD, undefined, 'head'), variantsBy: 'hat' };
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
    if (!mesh.isSkinnedMesh || mesh.userData.wornBones) return;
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

/** Holds the soft bones still under a chest plate. */
function holdUnderArmor(root: THREE.Object3D, plated: boolean): void {
  root.traverse((node) => {
    const spring = node.userData.spring as SpringParams | undefined;
    if (!spring || !/Bust$/.test(node.name)) return;
    node.userData.freeAngle ??= spring.maxAngle;
    spring.maxAngle = plated ? 0 : (node.userData.freeAngle as number);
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
    update: (root, character) => {
      shapeHead(root, character.shape);
      holdUnderArmor(root, !!character.parts.chest);
    },
  };
}

export const placeholderPackThree: ThreePack = humanoidPack('nonOverlapping');
