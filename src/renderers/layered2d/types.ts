import type { AssetPack } from '../../core/renderer';
import type { CharacterData, PartId, PieceId, SlotId, TintChannelId } from '../../core/types';

/**
 * Standard draw order. Lower draws first (further back). Art packs can use
 * any numbers; these are the ones the placeholder art and the README use.
 */
export const Z = {
  BACK_ITEM: 5,
  HAIR_BACK: 10,
  BODY: 20,
  BEARD: 25,
  OUTFIT: 30,
  OUTFIT_TRIM: 31,
  OUTFIT_DETAIL: 32,
  CHEST_ARMOR: 34,
  ARMOR_TRIM: 35,
  SHOULDER_ARMOR: 36,
  NECK_ACCESSORY: 40,
  MOUTH: 44,
  EYE_WHITES: 45,
  EYE_IRIS: 46,
  EYE_LINES: 47,
  BROWS: 48,
  FACE_ACCESSORY: 55,
  HAIR_FRONT: 60,
  HAIR_FRONT_DETAIL: 61,
  HEAD_ACCESSORY: 70,
} as const;

/** One image in the stack. Every image is the full canvas size, already aligned. */
export interface LayerDef {
  /** URL, path or data URI of a transparent PNG/SVG at the pack's canvas size. */
  src: string;
  z: number;
  /**
   * Tint channel to multiply over this layer, or omit for full-color art.
   * Tinted layers should be drawn in grayscale: white takes the exact tint,
   * grays become shades of it, near-black stays line art.
   */
  tint?: TintChannelId | null;
  /** Piece of the part this draws. Skipped while the character leaves it off. */
  piece?: PieceId;
}

/** The 2D asset for one part. */
export interface Part2DAsset {
  layers: LayerDef[];
  /**
   * Slot whose part picks a variant, e.g. `body` so an outfit can have one
   * drawing per body type. Falls back to `layers` when there's no variant.
   */
  variantsBy?: SlotId;
  variants?: Record<PartId, LayerDef[]>;
  /**
   * Picture of the part alone, for its option thumbnail. Use it when the part
   * is out of frame on the character (e.g. shoes on a bust), with empty `layers`.
   */
  icon?: LayerDef[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draws one region of a layer moved and scaled, for the face sliders. */
export interface LayerMove {
  /** Part of the canvas this applies to. */
  area: Rect;
  /** Point that scaling keeps in place. */
  origin: [number, number];
  offset?: [number, number];
  scale?: [number, number];
}

export interface Layered2DPack extends AssetPack<Part2DAsset> {
  renderer: '2d';
  /** Pixel size every layer is drawn at. */
  canvas: { width: number; height: number };
  /** How face sliders move a slot's layers, or null to draw them as they are. */
  adjust?(slot: SlotId, character: CharacterData): LayerMove[] | null;
  /** Crop used for each slot's option thumbnails (defaults to the whole canvas). */
  focus?: Record<SlotId, Rect>;
  /** Slots left empty in a slot's thumbnails because they would cover it (e.g. armor over a shirt). */
  thumbnailWithout?: Record<SlotId, SlotId[]>;
}
