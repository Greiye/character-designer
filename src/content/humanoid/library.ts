/**
 * Decodes the retargeted clip library (`clips.data.ts`, `clips2.data.ts`) into plain
 * THREE.AnimationClips for the Humanoid's bones. Source: Quaternius'
 * Universal Animation Library 1 and 2 and character packs (CC0), see `scripts/ual-to-clips.mjs`.
 */
import * as THREE from 'three';
import { decodeBase64 } from './index';
import * as first from './clips.data';
import * as second from './clips2.data';
import { HUMANOID_BONES } from './rig';

interface ClipSlice {
  length: number;
  counts: number[];
  data: ClipData;
  /** Where the clip starts in the data's streams. */
  frame: number;
  value: number;
}

interface ClipData {
  frames: Uint16Array;
  values: Int16Array;
}

const FILES = [first, second];
const FPS = first.CLIP_FPS;
let library: Map<string, ClipSlice> | null = null;

function open() {
  if (library) return library;
  library = new Map<string, ClipSlice>();
  for (const { CLIP_INDEX, CLIP_FRAMES, CLIP_VALUES } of FILES) {
    const data: ClipData = {
      frames: new Uint16Array(decodeBase64(CLIP_FRAMES).slice().buffer),
      values: new Int16Array(decodeBase64(CLIP_VALUES).slice().buffer),
    };
    let frame = 0;
    let value = 0;
    for (const [name, [length, ...counts]] of Object.entries(CLIP_INDEX)) {
      library.set(name, { length: length!, counts, data, frame, value });
      counts.forEach((n, track) => {
        frame += n;
        value += n * (track === 0 ? 3 : 4);
      });
    }
  }
  return library;
}

export const LIBRARY_CLIPS: readonly string[] = FILES.flatMap((f) => Object.keys(f.CLIP_INDEX));

/** One clip of the library, decoded. */
export function libraryClip(name: string): THREE.AnimationClip {
  const slice = open().get(name);
  if (!slice) throw new Error(`No library clip "${name}"`);
  let { frame, value } = slice;
  const { frames, values } = slice.data;
  const tracks = slice.counts.map((count, track) => {
    const size = track === 0 ? 3 : 4;
    const times = Array.from(frames.subarray(frame, frame + count), (f) => f / FPS);
    const data = Array.from(values.subarray(value, value + count * size), (v) => v / (track === 0 ? 10000 : 32767));
    frame += count;
    value += count * size;
    return track === 0
      ? new THREE.VectorKeyframeTrack('hips.position', times, data)
      : new THREE.QuaternionKeyframeTrack(`${HUMANOID_BONES[track - 1]}.quaternion`, times, data);
  });
  return new THREE.AnimationClip(name, slice.length / FPS, tracks);
}
