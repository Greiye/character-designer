/**
 * Decodes the retargeted clip library (`clips.data.ts`) into plain
 * THREE.AnimationClips for the Humanoid's bones. Source: Quaternius'
 * Universal Animation Library 1 and 2 (CC0), see `scripts/ual-to-clips.mjs`.
 */
import * as THREE from 'three';
import { decodeBase64 } from './index';
import { CLIP_FPS, CLIP_FRAMES, CLIP_INDEX, CLIP_VALUES } from './clips.data';
import { HUMANOID_BONES } from './rig';

interface ClipSlice {
  length: number;
  counts: number[];
  /** Where the clip starts in the shared streams. */
  frame: number;
  value: number;
}

let library: { slices: Map<string, ClipSlice>; frames: Uint16Array; values: Int16Array } | null = null;

function open() {
  if (library) return library;
  const slices = new Map<string, ClipSlice>();
  let frame = 0;
  let value = 0;
  for (const [name, [length, ...counts]] of Object.entries(CLIP_INDEX)) {
    slices.set(name, { length: length!, counts, frame, value });
    counts.forEach((n, track) => {
      frame += n;
      value += n * (track === 0 ? 3 : 4);
    });
  }
  library = {
    slices,
    frames: new Uint16Array(decodeBase64(CLIP_FRAMES).slice().buffer),
    values: new Int16Array(decodeBase64(CLIP_VALUES).slice().buffer),
  };
  return library;
}

export const LIBRARY_CLIPS: readonly string[] = Object.keys(CLIP_INDEX);

/** One clip of the library, decoded. */
export function libraryClip(name: string): THREE.AnimationClip {
  const { slices, frames, values } = open();
  const slice = slices.get(name);
  if (!slice) throw new Error(`No library clip "${name}"`);
  let { frame, value } = slice;
  const tracks = slice.counts.map((count, track) => {
    const size = track === 0 ? 3 : 4;
    const times = Array.from(frames.subarray(frame, frame + count), (f) => f / CLIP_FPS);
    const data = Array.from(values.subarray(value, value + count * size), (v) => v / (track === 0 ? 10000 : 32767));
    frame += count;
    value += count * size;
    return track === 0
      ? new THREE.VectorKeyframeTrack('hips.position', times, data)
      : new THREE.QuaternionKeyframeTrack(`${HUMANOID_BONES[track - 1]}.quaternion`, times, data);
  });
  return new THREE.AnimationClip(name, slice.length / CLIP_FPS, tracks);
}
