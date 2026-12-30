/** The maker's clips on the file's own skeleton. */
import * as THREE from 'three';
import { HandPlacement } from '../renderers/three/hands';
import type { AnimationInfo, BodyRig } from '../renderers/three/types';
import type { ExportRig } from './skeleton';

const FPS = 30;

interface Track {
  node: THREE.Object3D;
  bone: number;
  what: 'quaternion' | 'position';
  curve: THREE.KeyframeTrack;
}

/** Puts the renderer's body in the poses of its clips, and writes them for the file. */
export class ClipMaker {
  private readonly rest: { node: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion }[];
  private readonly hands: HandPlacement | null;
  private readonly read = new Map<THREE.AnimationClip, { track: Track; at: THREE.Interpolant }[]>();

  constructor(
    private readonly rig: ExportRig,
    shoulders: BodyRig['clipShoulders'],
  ) {
    this.rest = rig.bones.map(({ from }) => ({ node: from, position: from.position.clone(), quaternion: from.quaternion.clone() }));
    this.hands = shoulders ? new HandPlacement(rig.root, shoulders) : null;
  }

  private tracks(clip: THREE.AnimationClip): Track[] {
    return clip.tracks.flatMap((curve) => {
      const dot = curve.name.lastIndexOf('.');
      const what = curve.name.slice(dot + 1);
      const bone = this.rig.find(curve.name.slice(0, dot));
      if (bone < 0 || (what !== 'quaternion' && what !== 'position')) return [];
      return [{ node: this.rig.bones[bone]!.from, bone, what, curve }];
    });
  }

  /** Back to how the body stood when the rig was read. */
  reset(): void {
    for (const { node, position, quaternion } of this.rest) {
      node.position.copy(position);
      node.quaternion.copy(quaternion);
    }
  }

  pose(clip: THREE.AnimationClip, time: number, placedHands: boolean): void {
    this.reset();
    let read = this.read.get(clip);
    if (!read) {
      read = this.tracks(clip).map((track) => ({ track, at: (track.curve as unknown as { createInterpolant(out: Float32Array): THREE.Interpolant }).createInterpolant(new Float32Array(track.curve.getValueSize())) }));
      this.read.set(clip, read);
    }
    for (const { track, at } of read) (track.node[track.what] as THREE.Quaternion).fromArray(at.evaluate(time) as unknown as number[]);
    if (placedHands) this.hands?.apply(true, 1);
    this.rig.root.updateMatrixWorld(true);
  }

  /** `turned`: bones that something else holds in place all the while, such as fingers around a grip. */
  write(name: string, clip: THREE.AnimationClip, info: AnimationInfo | undefined, turned: ReadonlyMap<number, THREE.Quaternion> = new Map()): THREE.AnimationClip {
    const { rig } = this;
    const made = new Map<string, THREE.KeyframeTrack>();
    const file = (bone: number) => rig.bones[bone]!.name;
    this.reset();
    rig.root.updateMatrixWorld(true);
    for (const { node, bone, what, curve } of this.tracks(clip)) {
      const to = `${file(bone)}.${what}`;
      if (what === 'quaternion') {
        made.set(to, new THREE.QuaternionKeyframeTrack(to, Array.from(curve.times), Array.from(curve.values)));
        continue;
      }
      const { parent } = rig.bones[bone]!;
      const place = rig.toFile.clone().multiply(node.parent!.matrixWorld);
      const from = parent < 0 ? new THREE.Vector3() : rig.bones[parent]!.at;
      const at = new THREE.Vector3();
      const values = Array.from(curve.values);
      for (let i = 0; i < values.length; i += 3) at.fromArray(values, i).applyMatrix4(place).sub(from).toArray(values, i);
      made.set(to, new THREE.VectorKeyframeTrack(to, Array.from(curve.times), values));
    }
    for (const [bone, q] of turned) {
      const to = `${file(bone)}.quaternion`;
      if (!made.has(to)) made.set(to, new THREE.QuaternionKeyframeTrack(to, [0], q.toArray()));
    }
    if (info?.placedHands && this.hands) this.placeHands(clip, made);
    const out = new THREE.AnimationClip(name, clip.duration, [...made.values()]);
    const { loop = false, next, hold, props, label } = info ?? {};
    out.userData = { ...(label ? { label } : {}), loop, ...(next ? { next } : {}), ...(hold ? { hold } : {}), ...(props?.length ? { props } : {}) };
    return out;
  }

  /** Arms that reach where the clip puts the hands on this body, which the renderer works out every frame. */
  private placeHands(clip: THREE.AnimationClip, made: Map<string, THREE.KeyframeTrack>): void {
    const arms = ['left', 'right'].flatMap((side) => ['UpperArm', 'LowerArm', 'Hand'].map((b) => this.rig.find(side + b))).filter((i) => i >= 0);
    const frames = Math.max(1, Math.round(clip.duration * FPS));
    const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * clip.duration);
    const values = arms.map((): number[] => []);
    for (const time of times) {
      this.pose(clip, time, true);
      arms.forEach((bone, i) => {
        const q = this.rig.bones[bone]!.from.quaternion;
        const last = values[i]!.slice(-4);
        // The short way round between frames.
        const sign = last.length && q.x * last[0]! + q.y * last[1]! + q.z * last[2]! + q.w * last[3]! < 0 ? -1 : 1;
        values[i]!.push(q.x * sign, q.y * sign, q.z * sign, q.w * sign);
      });
    }
    this.reset();
    arms.forEach((bone, i) => {
      const to = `${this.rig.bones[bone]!.name}.quaternion`;
      made.set(to, new THREE.QuaternionKeyframeTrack(to, times, values[i]!).optimize());
    });
  }
}
