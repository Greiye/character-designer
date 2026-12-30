import type { ViewOptions } from './options';
import type { CharacterData } from './types';

/** `full` keeps every triangle, `balanced` drops what can't be seen, `light` is for crowds and phones. */
export type GameExportDetail = 'full' | 'balanced' | 'light';

/** What people picked in the export window. */
export interface GameExportChoice {
  /** Animations to include, by name. */
  clips: string[];
  /** Largest side of a texture, in pixels. */
  textureSize: number;
  /** How far surfaces may move to save triangles: one of the export's `details`. */
  detail?: GameExportDetail;
  /** Weapons, seats and mounts the chosen animations use. */
  props: boolean;
  /** How the open view shows the character: hidden slots, texture style. */
  view: Partial<ViewOptions>;
}

export interface GameExportFile {
  name: string;
  data: Uint8Array<ArrayBuffer>;
  /** What is in it, for the line under the button. */
  summary: string;
}

/** Writes a character in one look as files a game can load. */
export interface GameExport {
  /** What people get, in a sentence or two. */
  about: string;
  /** Animations to choose from. None where the look has none. */
  clips?: Record<string, { label: string; group: string }>;
  /** There is nothing to write without at least one. */
  needsClips?: boolean;
  /** The ones that are on to start with, as one choice. */
  gameSet?: readonly string[];
  /** Texture sizes to choose from; the first is the default. */
  textureSizes?: readonly number[];
  /** Choices between looks and speed, where the look has triangles to spare; the first is the default. */
  details?: readonly GameExportDetail[];
  /** Whether `props` makes a difference. */
  props?: boolean;
  /** `progress` goes from 0 to 1. */
  run(character: CharacterData, choice: GameExportChoice, progress: (done: number) => void): Promise<GameExportFile>;
}

/** The clips most games start with. */
export const GAME_SET = ['idle', 'walk', 'run', 'jump', 'attack', 'hit', 'death'] as const;
