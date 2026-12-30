import type { OptionIcons } from './icons';
import type { Credit } from './model';
import type { ViewOptionKey, ViewOptions } from './options';
import type { PartRegistry } from './registry';
import type { SkinPlace } from './skin';
import type { CharacterData, PartId } from './types';

/** A scene or element people can pick. */
export interface StageChoice {
  id: string;
  label: string;
  /** Picture of it, for the picker. */
  image?: string;
}

/**
 * What every renderer (2D layers today, Three.js meshes later) implements.
 * The designer UI only talks to this interface, so swapping renderers never
 * touches the UI or the saved character format.
 */
export interface CharacterRenderer {
  /** Surroundings and things to put around the character, for the `scene` and `elements` view options. */
  readonly scenes?: readonly StageChoice[];
  readonly elements?: readonly StageChoice[];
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
  /** False when the view can't show `character.pose`, e.g. a bust. */
  readonly poses?: boolean;
  /** The `ViewOptions` this renderer acts on. */
  readonly viewOptions?: readonly ViewOptionKey[];
  /** Changes how the character is shown: physics, wind, light, camera, quality... Merges into what was set before. */
  setOptions?(options: Partial<ViewOptions>): void;
  /** Draws option icons in this view's style. The caller disposes them. */
  icons?(): OptionIcons | null;
  /** The place on the skin under a point of the page, for putting a tattoo there. Null when there is no bare skin. */
  pickSkin?(clientX: number, clientY: number): SkinPlace | null;
  /** Who made what this view shows of the character, where that has to be said. */
  credit?(character: CharacterData): Credit | null;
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
  /** Parts in the registry with no asset in the pack, and no stand-in. */
  missing: PartId[];
  /** Assets in the pack for parts the registry doesn't have. */
  unknown: PartId[];
}

/** Which registry parts a pack can't draw yet. Handy while art is still coming in. */
export function checkCoverage(registry: PartRegistry, pack: AssetPack<unknown>): Coverage {
  const assetIds = new Set(Object.keys(pack.parts));
  return {
    missing: registry.parts.filter((p) => !assetIds.has(p.id) && p.standIn === undefined).map((p) => p.id),
    unknown: [...assetIds].filter((id) => !registry.part(id)),
  };
}

/** The character as a look shows it: parts it has no drawing of are swapped for their stand-ins. */
export function withStandIns(registry: PartRegistry, character: CharacterData, drawn: (part: PartId) => boolean): CharacterData {
  const swaps = Object.entries(character.parts).flatMap(([slot, id]) => {
    const standIn = id && !drawn(id) ? registry.part(id)?.standIn : undefined;
    return standIn === undefined ? [] : [[slot, standIn] as const];
  });
  return swaps.length ? { ...character, parts: { ...character.parts, ...Object.fromEntries(swaps) } } : character;
}
