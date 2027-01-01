/** The soft chest and hips in a clip: the maker's own physics, written down as keyframes for the file's soft bones. */
import * as THREE from 'three';
import type { ClipMaker } from './motion';
import type { ExportRig } from './skeleton';

const FPS = 30;
/** Physics steps per keyframe. */
const STEPS = 2;
/** Seconds a pose is held for the body to come to rest in it. */
const SETTLE = 1.5;
/** A loop runs until it repeats to within this many meters, at most this often. */
const REPEATS = 1e-4;
const MOST_LOOPS = 8;
/** Seconds at the end of a clip that doesn't loop, over which the movement fades into rest. */
const FADE = 0.3;
/** Movement (meters) and change of shape too small to keep. */
const STILL = 2e-4;
/** Files can't shear a bone, and a hard swing that only squashes looks crushed: the least and most a part may be stretched. */
const STRETCH = [0.7, 1.4] as const;

interface SoftPart {
  bone: number;
  node: THREE.Object3D;
  /** The node's matrix at rest, inverted. */
  rest: THREE.Matrix4;
  /** From the node's space at rest to the file's. */
  place: THREE.Matrix4;
  back: THREE.Matrix4;
  /** The middle of the moving points in the file, which ends up exactly where the physics has it. */
  middle: THREE.Vector3;
}

/** Turn of a matrix that may also stretch and shear: the nearest rotation. */
export function nearestTurn(m: THREE.Matrix4): THREE.Matrix3 {
  const turn = new THREE.Matrix3().setFromMatrix4(m);
  for (let i = 0; i < 12; i++) {
    const other = turn.clone().invert().transpose();
    turn.elements.forEach((v, k) => (turn.elements[k] = (v + other.elements[k]!) / 2));
  }
  return turn;
}

export class SoftMotion {
  private readonly parts: SoftPart[];

  /** `simulate` moves the renderer's soft bones on by some seconds; a second or more starts them from rest. */
  constructor(private readonly rig: ExportRig, private readonly body: ClipMaker, private readonly simulate: (dt: number) => void) {
    body.reset();
    rig.root.updateMatrixWorld(true);
    this.parts = rig.bones.flatMap(({ from: node }, bone) => {
      if (!node.userData.soft) return [];
      const stand = new THREE.Matrix4().compose(node.position, node.quaternion, node.scale);
      const place = new THREE.Matrix4().multiplyMatrices(rig.toFile, node.parent!.matrixWorld).multiply(stand);
      return [{ bone, node, rest: stand.invert(), place, back: place.clone().invert(), middle: new THREE.Vector3(...(node.userData.soft as THREE.Vector3Tuple)).applyMatrix4(place) }];
    });
  }

  /** Adds the movement to a clip written by `ClipMaker`. */
  add(out: THREE.AnimationClip, clip: THREE.AnimationClip, loop: boolean): void {
    if (!this.parts.length) return;
    const frames = Math.max(1, Math.round(clip.duration * FPS));
    const dt = clip.duration / frames / STEPS;
    const at = (step: number) => this.body.pose(clip, (step / STEPS / frames) * clip.duration, false);
    const hold = (step: number) => {
      at(step);
      for (let t = 0; t < SETTLE; t += 1 / 60) this.simulate(1 / 60);
      return this.now();
    };
    const play = () => {
      const keys = [this.now()];
      for (let step = 1; step <= frames * STEPS; step++) {
        at(step);
        this.simulate(dt);
        if (step % STEPS === 0) keys.push(this.now());
      }
      return keys;
    };

    at(0);
    this.simulate(1);
    hold(0);
    let keys = play();
    if (loop) {
      for (let i = 1; i < MOST_LOOPS && gap(keys[0]!, keys[frames]!) > REPEATS; i++) keys = play();
      keys[frames] = keys[0]!;
    } else {
      // The next clip starts at rest, and a last pose that is held has to be one the body can rest in.
      const end = hold(frames * STEPS);
      const fade = Math.min(FADE, clip.duration / 2);
      keys = keys.map((key, i) => {
        const left = ((frames - i) / frames) * clip.duration;
        const k = THREE.MathUtils.smoothstep(fade - left, 0, fade);
        return k ? key.map((m, p) => mix(m, end[p]!, k)) : key;
      });
    }
    this.simulate(1);
    this.body.reset();

    const times = keys.map((_, i) => (i / frames) * clip.duration);
    this.parts.forEach((part, p) => out.tracks.push(...this.tracks(part, times, keys.map((key) => key[p]!))));
  }

  /** How far each part is from rest, in the file's bind pose. */
  private now(): THREE.Matrix4[] {
    return this.parts.map(({ node, rest, place, back }) => new THREE.Matrix4().multiplyMatrices(place, rest).multiply(node.matrix).multiply(back));
  }

  private tracks({ bone, middle }: SoftPart, times: number[], keys: THREE.Matrix4[]): THREE.KeyframeTrack[] {
    const { name, at, parent } = this.rig.bones[bone]!;
    const from = parent < 0 ? new THREE.Vector3() : this.rig.bones[parent]!.at;
    const [position, quaternion, scale]: [number[], number[], number[]] = [[], [], []];
    const last = new THREE.Quaternion();
    for (const key of keys) {
      const turn = nearestTurn(key);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(turn));
      if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last.copy(q);
      const own = turn.transpose().multiply(new THREE.Matrix3().setFromMatrix4(key)).elements;
      const stretch = new THREE.Vector3(own[0], own[4], own[8]).clampScalar(...STRETCH);
      const arm = middle.clone().sub(at).multiply(stretch).applyQuaternion(q);
      position.push(...middle.clone().applyMatrix4(key).sub(arm).sub(from).toArray());
      quaternion.push(...q.toArray());
      scale.push(...stretch.toArray());
    }
    const home = at.clone().sub(from).toArray();
    const moves = position.some((v, i) => Math.abs(v - home[i % 3]!) > STILL) || quaternion.some((v, i) => i % 4 < 3 && Math.abs(v) > 0.002) || scale.some((v) => Math.abs(v - 1) > 0.002);
    // One key at rest, or an engine keeps what the clip before left behind.
    if (!moves) return [
      new THREE.VectorKeyframeTrack(`${name}.position`, [0], home),
      new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0], [0, 0, 0, 1]),
      new THREE.VectorKeyframeTrack(`${name}.scale`, [0], [1, 1, 1]),
    ];
    return [
      new THREE.VectorKeyframeTrack(`${name}.position`, times, position),
      new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quaternion),
      new THREE.VectorKeyframeTrack(`${name}.scale`, times, scale),
    ];
  }
}

const mix = (a: THREE.Matrix4, b: THREE.Matrix4, k: number) => new THREE.Matrix4().fromArray(a.elements.map((v, i) => v + (b.elements[i]! - v) * k));

/** The most any part's place differs, in meters. */
function gap(a: readonly THREE.Matrix4[], b: readonly THREE.Matrix4[]): number {
  return Math.max(...a.map((m, i) => Math.max(...m.elements.map((v, k) => Math.abs(v - b[i]!.elements[k]!)))));
}
