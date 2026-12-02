import type { Material, Object3D } from 'three';
import type { AssetPack } from '../../core/renderer';
import type { CharacterData, PartId, SlotId, TintChannelId } from '../../core/types';

export interface MaterialOptions {
  /** Color for untinted materials, or the base when there's no tint. */
  color?: string;
  /**
   * Multiplier on the tint color (0..1), the 3D twin of drawing a 2D layer
   * in gray instead of white. 0.6 gives a darker shade of the channel.
   */
  shade?: number;
  /** Flat, unlit color (eyes, mouths). */
  unlit?: boolean;
  opacity?: number;
}

export interface BuildContext {
  character: CharacterData;
  /**
   * A material tied to a tint channel (or `null` for a fixed color). Tinted
   * materials recolor in place when the character's tints change, without
   * rebuilding meshes.
   */
  material(channel: TintChannelId | null, options?: MaterialOptions): Material;
}

/** Placeholder or code-built geometry. */
export interface ProceduralBinding {
  kind: 'procedural';
  build(ctx: BuildContext): Object3D;
  /** Rebuild this part when the part in this slot changes (e.g. outfits follow `body`). */
  variantsBy?: SlotId;
}

/**
 * A mesh from a glTF/GLB file. Material names in the file map to tint
 * channels, so one model can carry several colors (hair + hair tie).
 */
export interface GltfBinding {
  kind: 'gltf';
  url: string;
  /** Node to take from the file (default: the whole scene). Lets one file hold every hairstyle. */
  node?: string;
  /** glTF material name -> tint channel. Unlisted materials keep their own color. */
  materials?: Record<string, TintChannelId>;
  variantsBy?: SlotId;
  /** Per-variant file/node, keyed by the part in `variantsBy` (e.g. one outfit mesh per body type). */
  variants?: Record<PartId, { url: string; node?: string }>;
}

export type ThreeBinding = ProceduralBinding | GltfBinding;

export interface ThreePack extends AssetPack<ThreeBinding> {
  renderer: 'three';
  camera?: {
    position: [number, number, number];
    target: [number, number, number];
    fov?: number;
  };
}
