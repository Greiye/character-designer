/**
 * Design space: hats, glasses and earrings are modeled around one roomy head
 * and then fitted onto the head of a body. Shared by the 3D looks.
 */
import * as THREE from 'three';
import type { CharacterData } from '../../core';
import type { BuildContext, ProceduralBinding, ThreeBinding } from '../../renderers/three/types';

export const HEAD_Y = 1.72;
export const HEAD_R = 0.36;
export const HEAD_SCALE = new THREE.Vector3(1, 1.08, 0.95);
const NECK_Y = 1.18;
const CROWN_Y = HEAD_Y + HEAD_R * HEAD_SCALE.y * 0.62;
/** Ears sit just inside the head's silhouette. */
export const EAR_X = HEAD_R * 0.86;
export const EAR_Y = HEAD_Y - 0.02;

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

/** Moves and scales something modeled in design space onto a head or neck. */
export interface Fit {
  from: THREE.Vector3;
  to: THREE.Vector3;
  scale: THREE.Vector3;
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

/** Design-space measures, for fitting the accessories onto another head. */
export const DESIGN_HEAD = {
  center: [0, HEAD_Y, 0] as THREE.Vector3Tuple,
  radii: [HEAD_R * HEAD_SCALE.x, HEAD_R * HEAD_SCALE.y, HEAD_R * HEAD_SCALE.z] as THREE.Vector3Tuple,
  neck: [0, NECK_Y, 0] as THREE.Vector3Tuple,
  anchors: ANCHORS,
};

/**
 * Wraps a design-space build so it lands on a head: `anchorFrom` is the
 * attach point the build is relative to.
 */
export function fitted(binding: ThreeBinding, fit: Fit, anchorFrom?: THREE.Vector3Tuple): ThreeBinding {
  if (binding.kind !== 'procedural') return binding;
  return {
    ...binding,
    build: (ctx: BuildContext) => {
      const g = new THREE.Group();
      g.scale.copy(fit.scale);
      if (!anchorFrom) g.position.copy(fit.to).sub(fit.from.clone().multiply(fit.scale));
      g.add(binding.build(ctx));
      return g;
    },
  };
}

/** For baking parts into a low-poly mesh: they tag their materials like any pack's, and the sculptor reads the tags. */
export const tagging = (character = {} as CharacterData): BuildContext => ({
  character,
  faceMaterial: () => new THREE.MeshBasicMaterial(),
  textureMaterial: () => new THREE.MeshBasicMaterial(),
  material: (channel, options = {}) => {
    const material = new THREE.MeshBasicMaterial({ color: options.color ?? '#ffffff' });
    if (channel) Object.assign(material.userData, { tintChannel: channel, shade: options.shade ?? 1 });
    return material;
  },
});
