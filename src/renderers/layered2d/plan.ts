import type { PartRegistry } from '../../core/registry';
import type { CharacterData, HexColor, PartId, SlotId } from '../../core/types';
import type { LayerDef, LayerMove, Layered2DPack } from './types';

export interface PlannedLayer {
  slot: SlotId;
  part: PartId;
  src: string;
  z: number;
  /** Resolved color, or null for untinted art. */
  tint: HexColor | null;
  /** Set when face sliders move this layer. */
  moves?: LayerMove[];
}

/** Layers for one part, picking the variant that matches the character. */
export function layersForPart(pack: Layered2DPack, character: CharacterData, partId: PartId): LayerDef[] {
  const asset = pack.parts[partId];
  if (!asset) return [];
  if (asset.variantsBy && asset.variants) {
    const key = character.parts[asset.variantsBy];
    const variant = key ? asset.variants[key] : undefined;
    if (variant) return variant;
  }
  return asset.layers;
}

function resolveTint(registry: PartRegistry, character: CharacterData, { tint }: LayerDef): HexColor | null {
  return tint ? (character.tints[tint] ?? registry.channel(tint)?.default ?? null) : null;
}

/** Layers of a part's own picture in the character's colors, or null when it has none. */
export function planIcon(registry: PartRegistry, pack: Layered2DPack, character: CharacterData, part: PartId): PlannedLayer[] | null {
  const icon = pack.parts[part]?.icon;
  const slot = registry.part(part)?.slot;
  if (!icon || !slot) return null;
  return icon
    .map((layer) => ({ slot, part, src: layer.src, z: layer.z, tint: resolveTint(registry, character, layer) }))
    .sort((a, b) => a.z - b.z);
}

/**
 * The full draw list for a character, back to front. Pure, so it is tested
 * without a canvas. Ties in z keep registry slot order, then layer order.
 */
export function planLayers(
  registry: PartRegistry,
  pack: Layered2DPack,
  character: CharacterData,
): PlannedLayer[] {
  const planned: (PlannedLayer & { order: number })[] = [];
  let order = 0;
  for (const slot of registry.slots) {
    const partId = character.parts[slot.id];
    if (!partId) continue;
    const moves = character.shape ? pack.adjust?.(slot.id, character) : null;
    for (const layer of layersForPart(pack, character, partId)) {
      if (layer.piece && character.piecesOff?.includes(layer.piece)) continue;
      planned.push({
        slot: slot.id,
        part: partId,
        src: layer.src,
        z: layer.z,
        tint: resolveTint(registry, character, layer),
        ...(moves ? { moves } : {}),
        order: order++,
      });
    }
  }
  planned.sort((a, b) => a.z - b.z || a.order - b.order);
  return planned.map(({ order: _order, ...layer }) => layer);
}
