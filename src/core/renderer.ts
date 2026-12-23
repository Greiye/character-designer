import type { PartRegistry } from './registry';
import type { CharacterData, PartId } from './types';
import type { ViewOptionGroupId, ViewOptionsPatch } from './view-options';

/**
 * What every renderer (2D layers today, Three.js meshes later) implements.
 * The designer UI only talks to this interface, so swapping renderers never
 * touches the UI or the saved character format.
 */
export interface CharacterRenderer {
  /** Short id, e.g. `2d` or `three`. */
  readonly kind: string;
  /** Attach to a container element. Called once before the first render. */
  mount(container: HTMLElement): void;
  /** Draw this character. Safe to call often; later calls win. */
  render(character: CharacterData): Promise<void>;
  /** Call after the container changes size. */
  resize?(): void;
  /** Close-up of the head, or the whole figure, where the view has a camera. */
  focus?(on: 'head' | 'body'): void;
  /** Groups of view options this look has a use for; the designer only shows these. */
  readonly optionGroups?: readonly ViewOptionGroupId[];
  /** Changes how the character is shown (motion, wind, light...). What the patch leaves out stays as it is. */
  setOptions?(options: ViewOptionsPatch): void;
  /** PNG of the current view, where the renderer supports it. */
  exportImage?(): Promise<Blob>;
  /** Release GPU/DOM resources. */
  dispose(): void;
}

/**
 * Asset packs map registry part ids to renderer-specific assets. A 3D pack is
 * just another pack keyed by the same ids as the 2D one.
 */
export interface AssetPack<TAsset> {
  /** Registry id this pack was made for. */
  registry: string;
  /** Renderer kind this pack feeds. */
  renderer: string;
  parts: Record<PartId, TAsset>;
}

export interface Coverage {
  /** Parts in the registry with no asset in the pack. */
  missing: PartId[];
  /** Assets in the pack for parts the registry doesn't have. */
  unknown: PartId[];
}

/** Which registry parts a pack can't draw yet. Handy while art is still coming in. */
export function checkCoverage(registry: PartRegistry, pack: AssetPack<unknown>): Coverage {
  const assetIds = new Set(Object.keys(pack.parts));
  return {
    missing: registry.parts.filter((p) => !assetIds.has(p.id)).map((p) => p.id),
    unknown: [...assetIds].filter((id) => !registry.part(id)),
  };
}
