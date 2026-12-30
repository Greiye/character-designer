/** Weapons, seats and mounts as files of their own: a game hangs them on the bone their file names. */
import * as THREE from 'three';
import type { AnimationInfo, PropDef } from '../renderers/three/types';
import type { Baker } from './bake';
import { meshesOf, triangles, writeGlb } from './glb';
import type { ClipMaker } from './motion';
import { faceted, meshesUnder, piecesOf } from './pieces';
import type { ExportRig } from './skeleton';
import { SurfaceMaker } from './surfaces';

const FPS = 30;
/** A part that doesn't show is shrunk away: glTF has no visibility. */
const HIDDEN = 1e-4;

/** `object` hangs on the renderer's body. `clips` are the exported ones that use it. */
export async function propGlb(
  name: string,
  def: PropDef,
  object: THREE.Object3D,
  rig: ExportRig,
  baker: Baker,
  clips: readonly { name: string; clip: THREE.AnimationClip; info: AnimationInfo | undefined }[],
  body: ClipMaker,
): Promise<{ data: Uint8Array<ArrayBuffer>; triangles: number }> {
  const bone = def.bone ? rig.find(def.bone) : -1;
  // The origin is the joint it hangs on, or the floor between the feet.
  const toProp = new THREE.Matrix4().makeTranslation(bone < 0 ? new THREE.Vector3() : rig.bones[bone]!.at.clone().negate()).multiply(rig.toFile);
  // Only props that move need their parts apart, and only named parts move.
  const parts: THREE.Object3D[] = [object];
  if (def.animate) object.traverse((o) => void (o !== object && o.name && parts.push(o)));
  const above = (o: THREE.Object3D): THREE.Object3D => {
    let p = o.parent!;
    while (!parts.includes(p)) p = p.parent!;
    return p;
  };
  const shown = new Map(parts.map((o) => [o, o.visible]));
  for (const o of parts) o.visible = true;
  rig.root.updateMatrixWorld(true);

  const maker = new SurfaceMaker(baker, 64, true);
  const nodes = parts.map((from, i) => {
    const node = new THREE.Group();
    node.name = i ? `${from.name.replace(/[^\w-]+/g, '_')}_${i}` : name;
    return { from, node, of: [] as THREE.Mesh[] };
  });
  // Each part's shapes in its own space; the whole prop's in the file's.
  const whole = toProp.clone().multiply(object.matrixWorld);
  const owner = new Map<THREE.Mesh, (typeof nodes)[number]>();
  for (const mesh of meshesUnder(object)) {
    const own = nodes.find((n) => n.from === (parts.includes(mesh) ? mesh : above(mesh)))!;
    owner.set(mesh, own);
    const space = own.from === object ? toProp : own.from.matrixWorld.clone().invert();
    // The steps of toon light make these plain shapes look faceted, which ordinary light only does when they are.
    for (const piece of piecesOf(mesh, null, space)) maker.add((piece.material as THREE.MeshToonMaterial).isMeshToonMaterial ? faceted(piece) : piece);
  }
  const surfaces = maker.finish();
  const all: THREE.Mesh[] = [];
  for (const own of nodes) {
    const meshes = meshesOf(surfaces.filter((s) => owner.get(s.piece.mesh) === own), null);
    meshes.forEach((m, i) => (m.name = `${own.node.name}_mesh${i || ''}`));
    if (meshes.length) own.node.add(...meshes);
    all.push(...meshes);
  }
  for (const [o, visible] of shown) o.visible = visible;

  /** Where a part is within the one it hangs on. */
  const local = (own: (typeof nodes)[number]) => {
    const parent = above(own.from);
    const m = parent === object ? whole.clone() : new THREE.Matrix4();
    m.multiply(parent.matrixWorld.clone().invert()).multiply(own.from.matrixWorld);
    const [position, quaternion, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    m.decompose(position, quaternion, scale);
    if (!own.from.visible) scale.setScalar(HIDDEN);
    return { position, quaternion, scale };
  };
  const moving = nodes.slice(1);
  for (const own of moving) {
    nodes.find((n) => n.from === above(own.from))!.node.add(own.node);
    const { position, quaternion, scale } = local(own);
    own.node.position.copy(position);
    own.node.quaternion.copy(quaternion);
    own.node.scale.copy(scale);
  }

  const animations: THREE.AnimationClip[] = [];
  for (const { name: clipName, clip, info } of def.animate ? clips : []) {
    const frames = Math.max(1, Math.round(clip.duration * FPS));
    const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * clip.duration);
    const seen = moving.map(() => ({ position: [] as number[], quaternion: [] as number[], scale: [] as number[] }));
    for (const time of times) {
      body.pose(clip, time, !!info?.placedHands);
      def.animate!(object, { clip: clipName, time, phase: time / (clip.duration || 1), bone: (b) => rig.root.getObjectByName(b) });
      rig.root.updateMatrixWorld(true);
      moving.forEach((own, i) => {
        const { position, quaternion, scale } = local(own);
        const last = new THREE.Quaternion().fromArray(seen[i]!.quaternion.length ? seen[i]!.quaternion.slice(-4) : [0, 0, 0, 1]);
        if (last.dot(quaternion) < 0) quaternion.set(-quaternion.x, -quaternion.y, -quaternion.z, -quaternion.w);
        seen[i]!.position.push(...position.toArray());
        seen[i]!.quaternion.push(...quaternion.toArray());
        seen[i]!.scale.push(...scale.toArray());
      });
    }
    const tracks = moving.flatMap(({ node }, i) => {
      const { position, quaternion, scale } = seen[i]!;
      const changes = (values: number[], rest: number[]) => values.some((v, k) => Math.abs(v - rest[k % rest.length]!) > 1e-4);
      return [
        ...(changes(position, node.position.toArray()) ? [new THREE.VectorKeyframeTrack(`${node.name}.position`, times, position)] : []),
        ...(changes(quaternion, node.quaternion.toArray()) ? [new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, quaternion)] : []),
        ...(changes(scale, node.scale.toArray()) ? [new THREE.VectorKeyframeTrack(`${node.name}.scale`, times, scale)] : []),
      ];
    });
    if (tracks.length) animations.push(new THREE.AnimationClip(clipName, clip.duration, tracks.map((t) => t.optimize())));
  }
  body.reset();
  rig.root.updateMatrixWorld(true);

  const root = nodes[0]!.node;
  root.userData = { bone: bone < 0 ? null : rig.bones[bone]!.name };
  const data = await writeGlb(root, animations);
  const count = triangles(all);
  for (const m of all) m.geometry.dispose();
  return { data, triangles: count };
}
