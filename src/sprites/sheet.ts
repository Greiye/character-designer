/**
 * A sprite sheet: one image and a JSON file that says where every frame is.
 *
 * The JSON is the "hash" layout TexturePacker writes, which Phaser, PixiJS and
 * most engines load as is. Frames are named `clip/direction/number`. What a
 * character needs on top (feet, timing, loops) is in `meta.sprites`.
 */
import { DIRECTIONS, type Direction } from './directions';

export const SHEET_VERSION = 1;

export interface SpriteClip {
  /** Top left of the clip's block on the image: a row per direction, a column per frame. */
  x: number;
  y: number;
  /** Size of one frame. The same for the whole clip. */
  width: number;
  height: number;
  /** Where the character stands inside a frame, in pixels from its top left. */
  origin: { x: number; y: number };
  frames: number;
  /** Milliseconds per frame. */
  frameMs: number;
  loop: boolean;
  /** Stays on the last frame when it ends (a death). */
  hold?: boolean;
  /** Clip that follows when this one ends. */
  next?: string;
}

export interface SpriteSheetData {
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; anchor: { x: number; y: number } }>;
  /** Frame names in order, per `clip/direction`. */
  animations: Record<string, string[]>;
  meta: {
    app: string;
    version: string;
    image: string;
    format: 'RGBA8888';
    size: { w: number; h: number };
    scale: string;
    sprites: {
      version: number;
      name: string;
      style: string;
      /** Rows of every clip, top to bottom. */
      directions: readonly Direction[];
      clips: Record<string, SpriteClip>;
    };
  };
}

export type ClipFrames = Omit<SpriteClip, 'x' | 'y'>;

/** Widest a sheet gets; phones can't load textures much larger. */
const MAX_WIDTH = 4096;

/** Places clips on one image: next to each other while they fit, then in a new band below. */
export function layoutSheet(clips: Record<string, ClipFrames>): { width: number; height: number; clips: Record<string, SpriteClip> } {
  const placed: Record<string, SpriteClip> = {};
  let [x, y, band, width] = [0, 0, 0, 0];
  for (const [name, clip] of Object.entries(clips)) {
    const w = clip.width * clip.frames;
    if (x && x + w > MAX_WIDTH) [x, y, band] = [0, y + band, 0];
    placed[name] = { ...clip, x, y };
    x += w;
    width = Math.max(width, x);
    band = Math.max(band, clip.height * DIRECTIONS.length);
  }
  return { width, height: y + band, clips: placed };
}

export function frameRect(clip: SpriteClip, direction: Direction, frame: number): { x: number; y: number; w: number; h: number } {
  return { x: clip.x + clip.width * frame, y: clip.y + clip.height * DIRECTIONS.indexOf(direction), w: clip.width, h: clip.height };
}

export function sheetData(layout: ReturnType<typeof layoutSheet>, info: { name: string; style: string; image: string }): SpriteSheetData {
  const frames: SpriteSheetData['frames'] = {};
  const animations: SpriteSheetData['animations'] = {};
  for (const [name, clip] of Object.entries(layout.clips)) {
    const anchor = { x: clip.origin.x / clip.width, y: clip.origin.y / clip.height };
    for (const direction of DIRECTIONS) {
      const names = Array.from({ length: clip.frames }, (_, i) => `${name}/${direction}/${i}`);
      names.forEach((key, i) => (frames[key] = { frame: frameRect(clip, direction, i), anchor }));
      animations[`${name}/${direction}`] = names;
    }
  }
  return {
    frames,
    animations,
    meta: {
      app: 'https://github.com/Greiye/character-designer',
      version: '1.0',
      image: info.image,
      format: 'RGBA8888',
      size: { w: layout.width, h: layout.height },
      scale: '1',
      sprites: { version: SHEET_VERSION, name: info.name, style: info.style, directions: DIRECTIONS, clips: layout.clips },
    },
  };
}

/**
 * When to take the frames of a clip, in seconds. A loop leaves out its end,
 * which is its start again; other clips include both ends.
 */
export function frameTimes(duration: number, loop: boolean, max: number, rate = 12): { times: number[]; frameMs: number } {
  if (!(duration > 0)) return { times: [0], frameMs: 1000 };
  const count = Math.max(loop ? 1 : 2, Math.min(max, Math.round(duration * rate)));
  // Just short of the end, where the next clip would take over.
  const times = Array.from({ length: count }, (_, i) => (loop ? (duration * i) / count : ((duration * 0.995) * i) / (count - 1)));
  return { times, frameMs: Math.round((duration * 1000) / count) };
}
