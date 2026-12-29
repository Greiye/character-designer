/**
 * Saved outfits: several looks for one character, such as everyday, combat
 * and beach. An outfit holds what goes in the wardrobe slots (those in a
 * category marked `wardrobe`), their colors and the pieces left off. Race,
 * body, hair and face belong to the person and never change with it.
 *
 * `character.outfit` names the outfit being worn. Changes to the clothes go
 * into it: `CharacterStore` calls `syncOutfit` after every change.
 */
import type { PartRegistry } from './registry';
import type { CharacterData, OutfitData, OutfitId, SlotId, TintChannelId } from './types';

export const MAX_OUTFITS = 24;
export const MAX_OUTFIT_NAME = 40;

/** Slots an outfit fills. */
export function wardrobeSlots(registry: PartRegistry): SlotId[] {
  const categories = new Set(registry.categories.filter((c) => c.wardrobe).map((c) => c.id));
  return registry.slots.filter((s) => categories.has(s.category)).map((s) => s.id);
}

/** Color channels an outfit sets: those only wardrobe slots use. */
export function wardrobeChannels(registry: PartRegistry): TintChannelId[] {
  const slots = new Set(wardrobeSlots(registry));
  const users = (id: TintChannelId) => registry.slots.filter((s) => s.tintChannels?.includes(id));
  return registry.tintChannels.map((c) => c.id).filter((id) => users(id).length > 0 && users(id).every((s) => slots.has(s.id)));
}

/** What the character has on now, as an outfit stores it. */
export function currentClothes(registry: PartRegistry, character: CharacterData): Pick<OutfitData, 'parts' | 'piecesOff' | 'tints'> {
  const slots = wardrobeSlots(registry);
  const piecesOff = (character.piecesOff ?? []).filter((id) => slots.includes(registry.pieceOwner(id)?.slot ?? ''));
  return {
    parts: Object.fromEntries(slots.map((id) => [id, character.parts[id] ?? null])),
    ...(piecesOff.length ? { piecesOff } : {}),
    tints: Object.fromEntries(wardrobeChannels(registry).map((id) => [id, character.tints[id] ?? registry.channel(id)!.default])),
  };
}

function sameClothes(a: Pick<OutfitData, 'parts' | 'piecesOff' | 'tints'>, b: Pick<OutfitData, 'parts' | 'piecesOff' | 'tints'>): boolean {
  const same = (x: Record<string, unknown>, y: Record<string, unknown>) => [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => (x[k] ?? null) === (y[k] ?? null));
  return same(a.parts, b.parts) && same(a.tints, b.tints) && [...(a.piecesOff ?? [])].sort().join() === [...(b.piecesOff ?? [])].sort().join();
}

/** Writes the clothes the character has on into the outfit it wears. Returns the same object when nothing changed. */
export function syncOutfit(registry: PartRegistry, character: CharacterData): CharacterData {
  const { outfit: worn, outfits = [] } = character;
  if (worn === undefined) return character;
  const saved = outfits.find((o) => o.id === worn);
  if (!saved) return takeOffOutfit(character);
  const now = currentClothes(registry, character);
  if (sameClothes(saved, now)) return character;
  return { ...character, outfits: outfits.map((o) => (o === saved ? { id: o.id, name: o.name, ...now } : o)) };
}

/** Keeps the clothes on but no longer ties them to a saved outfit. */
export function takeOffOutfit(character: CharacterData): CharacterData {
  const { outfit: _worn, ...rest } = character;
  return rest;
}

function cleanName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, MAX_OUTFIT_NAME).trim();
  if (!clean) throw new Error('An outfit needs a name');
  return clean;
}

const stamp = () => new Date().toISOString();

/** Saves the clothes the character has on as a new outfit, and wears it. */
export function addOutfit(registry: PartRegistry, character: CharacterData, name: string): CharacterData {
  const outfits = character.outfits ?? [];
  if (outfits.length >= MAX_OUTFITS) throw new Error(`A character can have ${MAX_OUTFITS} outfits`);
  const clean = cleanName(name);
  const base = clean.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'outfit';
  let id = base;
  for (let n = 2; outfits.some((o) => o.id === id); n++) id = `${base}-${n}`;
  return { ...character, outfits: [...outfits, { id, name: clean, ...currentClothes(registry, character) }], outfit: id, updated: stamp() };
}

/** The character in one of its outfits. For games too: `wearOutfit(registry, character, 'beach')`. */
export function wearOutfit(registry: PartRegistry, character: CharacterData, id: OutfitId): CharacterData {
  const outfit = character.outfits?.find((o) => o.id === id);
  if (!outfit) throw new Error(`Unknown outfit "${id}"`);
  const slots = wardrobeSlots(registry);
  const { piecesOff, ...rest } = character;
  const off = [...(piecesOff ?? []).filter((p) => !slots.includes(registry.pieceOwner(p)?.slot ?? '')), ...(outfit.piecesOff ?? [])];
  return {
    ...rest,
    parts: { ...character.parts, ...outfit.parts },
    tints: { ...character.tints, ...outfit.tints },
    ...(off.length ? { piecesOff: off } : {}),
    outfit: id,
    updated: stamp(),
  };
}

/** Puts the clothes the character has on into an outfit it isn't wearing, and wears that one. */
export function replaceOutfit(registry: PartRegistry, character: CharacterData, id: OutfitId): CharacterData {
  if (!character.outfits?.some((o) => o.id === id)) throw new Error(`Unknown outfit "${id}"`);
  return syncOutfit(registry, { ...character, outfit: id, updated: stamp() });
}

export function renameOutfit(character: CharacterData, id: OutfitId, name: string): CharacterData {
  if (!character.outfits?.some((o) => o.id === id)) throw new Error(`Unknown outfit "${id}"`);
  const clean = cleanName(name);
  return { ...character, outfits: character.outfits.map((o) => (o.id === id ? { ...o, name: clean } : o)), updated: stamp() };
}

/** Forgets an outfit. The clothes stay on when it is the one being worn. */
export function removeOutfit(character: CharacterData, id: OutfitId): CharacterData {
  const { outfits = [], ...rest } = character.outfit === id ? takeOffOutfit(character) : character;
  const left = outfits.filter((o) => o.id !== id);
  return { ...rest, ...(left.length ? { outfits: left } : {}), updated: stamp() };
}
