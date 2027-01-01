/**
 * Renderer-agnostic data model.
 *
 * Nothing in this file knows about pixels, canvases or meshes. A slot id, a
 * part id and a tint channel id mean the same thing to every renderer, so a
 * character saved from the 2D designer loads unchanged into a 3D renderer
 * that ships an asset pack keyed by the same ids.
 */

import type { FaceData } from './face';
import type { Credit, ModelData } from './model';
import type { Personality } from './personality';
import type { PoseId } from './pose';
import type { LikenessData, ShapeData } from './shape';
import type { SkinData } from './skin';
import type { Stats } from './stats';

export type SlotId = string;
export type PartId = string;
export type TintChannelId = string;
/** One piece of a part, e.g. `shoulders.left`. Unique in the registry. */
export type PieceId = string;
export type CategoryId = string;
export type OutfitId = string;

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
  /** A required slot that `ViewOptions.hidden` may still leave out of the picture, e.g. hair. `false` keeps an optional slot out of that list. */
  hideable?: boolean;
  /** Part a fresh character starts with. Omit on optional slots to start empty. */
  defaultPart?: PartId;
  /** Tint channels the UI offers next to this slot. */
  tintChannels?: TintChannelId[];
  /** Chance Randomize leaves this optional slot empty, when it differs from the rest. */
  emptyChance?: number;
  /** Splits a long slot in the UI, e.g. bodies into male and female: one group shows at a time. */
  groups?: PartGroupDef[];
}

export interface PartGroupDef {
  id: string;
  label: string;
  /** Put on instead of the part with the same label when someone switches to this group from the slot's default part. */
  preferred?: PartId;
}

/** A piece of a part that can be left off, e.g. one of two shoulder caps. */
export interface PieceDef {
  id: PieceId;
  label: string;
  /** Row it shows in, e.g. `Elbows` for a left and a right one. Defaults to the slot's label. */
  group?: string;
  /** What the other pieces sit on: without it, none of the part is worn. */
  base?: boolean;
}

/** One option for a slot. Renderer assets live in asset packs keyed by `id`. */
export interface PartDef {
  id: PartId;
  slot: SlotId;
  label: string;
  /** One of the slot's `groups`. Parts of different groups with the same label belong together: switching groups goes from one to the other. */
  group?: string;
  /** Free-form tags (style, faction, unlock group...). */
  tags?: string[];
  /**
   * Swatches this part offers instead of a channel's own, e.g. a race's skin
   * tones. Putting the part on moves a color the old part offered to the
   * first one here; a custom color stays.
   */
  palettes?: Record<TintChannelId, HexColor[]>;
  /**
   * Set on parts that only some looks draw: what the others show in its
   * place, or null for nothing. The character still stores the part itself.
   */
  standIn?: PartId | null;
  /** Who made it, where its license asks for that. Exports carry it along. */
  credit?: Credit;
  /** False leaves it out of Randomize: clothes for one occasion. */
  random?: boolean;
  /** Pieces that can be worn one by one. The slot must be optional. */
  pieces?: PieceDef[];
}

/** Parts (and colors) put on together, e.g. a full armor set. The character only stores the parts. */
export interface PartSetDef {
  id: string;
  label: string;
  /** UI tab that offers it. */
  category: CategoryId;
  /** Slots it fills, or empties with `null`. Other slots stay as they are. */
  parts: Record<SlotId, PartId | null>;
  tints?: Record<TintChannelId, HexColor>;
}

/** A UI tab grouping one or more slots. */
export interface CategoryDef {
  id: CategoryId;
  label: string;
  /** Its slots, and the colors only they use, are what a saved outfit holds. */
  wardrobe?: boolean;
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
  sets?: PartSetDef[];
  /**
   * Part ids this registry no longer has, and what to wear instead, so older
   * saves keep their look (e.g. one outfit that became a top, pants and shoes).
   */
  retired?: Record<PartId, Record<SlotId, PartId | null>>;
}

/** One saved look: what goes in the wardrobe slots, and its colors. */
export interface OutfitData {
  id: OutfitId;
  name: string;
  parts: Record<SlotId, PartId | null>;
  piecesOff?: PieceId[];
  tints: Record<TintChannelId, HexColor>;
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
  /** Pieces of the worn parts that are left off, e.g. `shoulders.left`. Left out when everything is on. */
  piecesOff?: PieceId[];
  tints: Record<TintChannelId, HexColor>;
  /** Saved outfits. `parts`, `piecesOff` and `tints` above always say what is on now. */
  outfits?: OutfitData[];
  /** The outfit being worn. Left out when the clothes belong to none. */
  outfit?: OutfitId;
  /** Clip the character rests in instead of the idle one. Left out when it just stands. */
  pose?: PoseId;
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
  /** Personal face scan worn in the stylized look. Only its id; the scan is a separate private file. */
  likeness?: LikenessData;
  /** Imported 3D model that stands in for the maker's body, in views that show such models. Only its id; the file is separate. */
  model?: ModelData;
  /** Tattoos, scars, freckles, moles and makeup. Left out when there are none. */
  skin?: SkinData;
  created: string;
  updated: string;
}

export const CHARACTER_FORMAT = 'greiye.character' as const;
export const CHARACTER_VERSION = 3;
