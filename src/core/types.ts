/**
 * Renderer-agnostic data model.
 *
 * Nothing in this file knows about pixels, canvases or meshes. A slot id, a
 * part id and a tint channel id mean the same thing to every renderer, so a
 * character saved from the 2D designer loads unchanged into a 3D renderer
 * that ships an asset pack keyed by the same ids.
 */

import type { FaceData } from './face';
import type { Personality } from './personality';
import type { LikenessData, ShapeData } from './shape';
import type { Stats } from './stats';

export type SlotId = string;
export type PartId = string;
export type TintChannelId = string;
export type CategoryId = string;

/** A hex color, `#rrggbb`. */
export type HexColor = string;

/** A color channel shared by every part that references it (skin, hair, eyes...). */
export interface TintChannelDef {
  id: TintChannelId;
  label: string;
  /** Color a fresh character starts with. */
  default: HexColor;
  /** Suggested swatches for the picker and for randomize. Free picks are still allowed. */
  palette?: HexColor[];
}

/** One equippable position on a character: hair, eyes, outfit... */
export interface SlotDef {
  id: SlotId;
  label: string;
  /** UI tab this slot shows under. */
  category: CategoryId;
  /** Optional slots may be empty (no part equipped). */
  optional?: boolean;
  /** The view options may hide it, though it is never empty (hair). Optional slots always can be. */
  hideable?: boolean;
  /** Part a fresh character starts with. Omit on optional slots to start empty. */
  defaultPart?: PartId;
  /** Tint channels the UI offers next to this slot. */
  tintChannels?: TintChannelId[];
}

/** One option for a slot. Renderer assets live in asset packs keyed by `id`. */
export interface PartDef {
  id: PartId;
  slot: SlotId;
  label: string;
  /** Free-form tags (style, faction, unlock group...). */
  tags?: string[];
}

/** A UI tab grouping one or more slots. */
export interface CategoryDef {
  id: CategoryId;
  label: string;
}

/** Everything a designer needs to know about the available options. */
export interface RegistryDef {
  /** Stable id stored in saved characters, e.g. `placeholder`. */
  id: string;
  version: number;
  categories: CategoryDef[];
  slots: SlotDef[];
  parts: PartDef[];
  tintChannels: TintChannelDef[];
}

/** The saved character. This is the portable JSON other projects import. */
export interface CharacterData {
  format: typeof CHARACTER_FORMAT;
  version: number;
  id: string;
  name: string;
  /** Registry id the part ids belong to. */
  registry: string;
  /** Equipped part per slot. `null` means an optional slot left empty. */
  parts: Record<SlotId, PartId | null>;
  tints: Record<TintChannelId, HexColor>;
  /** Free-form data owned by other tools (lore links, stats...). Preserved on import and export. */
  meta: Record<string, unknown>;
  /** Rolled personality traits, if the designer has roll tables. */
  personality?: Personality;
  /** Point-buy stats, stat id -> value. Cosmetic: flavor only, never gameplay numbers. */
  stats?: Stats;
  /** Default expression and painted face layer. */
  face?: FaceData;
  /** Face shape sliders, id -> value (-1 to 1, 0 left out). Shared by every look. */
  shape?: ShapeData;
  /** Personal face scan worn in the realistic look. Only its id; the scan is a separate private file. */
  likeness?: LikenessData;
  created: string;
  updated: string;
}

export const CHARACTER_FORMAT = 'greiye.character' as const;
export const CHARACTER_VERSION = 3;
