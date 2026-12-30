import { hslToHex, normalizeHex } from './color';
import { slotLock, tintLock, type LockId } from './locks';
import { takeOffOutfit, wardrobeChannels, wardrobeSlots } from './outfits';
import { keepPiecesOff } from './pieces';
import type { PartRegistry } from './registry';
import { pick, type Rng } from './rng';
import {
  CHARACTER_FORMAT,
  CHARACTER_VERSION,
  type CharacterData,
  type HexColor,
  type PartId,
  type SlotId,
  type TintChannelId,
} from './types';

export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `char-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function now(): string {
  return new Date().toISOString();
}

/** A fresh character with every slot and tint at the registry defaults. */
export function createCharacter(
  registry: PartRegistry,
  init: Partial<Pick<CharacterData, 'id' | 'name' | 'meta' | 'personality' | 'stats' | 'face'>> = {},
): CharacterData {
  const stamp = now();
  return {
    format: CHARACTER_FORMAT,
    version: CHARACTER_VERSION,
    id: init.id ?? newId(),
    name: init.name ?? 'New character',
    registry: registry.id,
    parts: defaultParts(registry),
    tints: defaultTints(registry),
    meta: init.meta ?? {},
    ...(init.personality ? { personality: init.personality } : {}),
    ...(init.stats ? { stats: init.stats } : {}),
    ...(init.face ? { face: init.face } : {}),
    created: stamp,
    updated: stamp,
  };
}

export function defaultParts(registry: PartRegistry): Record<SlotId, PartId | null> {
  const parts: Record<SlotId, PartId | null> = {};
  for (const slot of registry.slots) parts[slot.id] = registry.defaultPartFor(slot.id);
  return parts;
}

export function defaultTints(registry: PartRegistry): Record<TintChannelId, HexColor> {
  const tints: Record<TintChannelId, HexColor> = {};
  for (const channel of registry.tintChannels) tints[channel.id] = channel.default;
  return tints;
}

/** Equip a part with all its pieces (or clear an optional slot with `null`). Returns a new object. */
export function setPart(
  registry: PartRegistry,
  character: CharacterData,
  slot: SlotId,
  partId: PartId | null,
): CharacterData {
  const def = registry.slot(slot);
  if (!def) throw new Error(`Unknown slot "${slot}"`);
  if (partId === null) {
    if (!def.optional) throw new Error(`Slot "${slot}" is required and can't be empty`);
  } else if (!registry.fits(slot, partId)) {
    throw new Error(`Part "${partId}" doesn't fit slot "${slot}"`);
  }
  const parts = { ...character.parts, [slot]: partId };
  return keepPiecesOff(registry, { ...character, parts, tints: recolor(registry, character, parts), updated: now() }, [slot]);
}

/** Moves colors that came from the old parts' palettes onto the new ones' (a race's skin tones). Custom colors stay. */
function recolor(registry: PartRegistry, { parts: before, tints }: CharacterData, parts: CharacterData['parts']): CharacterData['tints'] {
  let next = tints;
  for (const { id, default: own } of registry.tintChannels) {
    const [from, to] = [registry.paletteFor(id, before), registry.paletteFor(id, parts)];
    const color = tints[id];
    if (from === to || !color || to.includes(color) || !(from.includes(color) || color === own)) continue;
    next = { ...next, [id]: to.includes(own) || !to.length ? own : to[0]! };
  }
  return next;
}

export function setTint(
  registry: PartRegistry,
  character: CharacterData,
  channel: TintChannelId,
  color: string,
): CharacterData {
  if (!registry.channel(channel)) throw new Error(`Unknown tint channel "${channel}"`);
  const hex = normalizeHex(color);
  if (!hex) throw new Error(`Not a hex color: ${color}`);
  return { ...character, tints: { ...character.tints, [channel]: hex }, updated: now() };
}

/** Puts on a set of the registry: its parts, and its colors if it has any. Returns a new object. */
export function applySet(registry: PartRegistry, character: CharacterData, setId: string): CharacterData {
  const set = registry.sets.find((s) => s.id === setId);
  if (!set) throw new Error(`Unknown set "${setId}"`);
  const next = { ...character, parts: { ...character.parts, ...set.parts }, tints: { ...character.tints, ...set.tints }, updated: now() };
  return keepPiecesOff(registry, next, Object.keys(set.parts));
}

/** Whether the character wears every part of a set, whole and in the set's colors. */
export function wearsSet(registry: PartRegistry, character: CharacterData, setId: string): boolean {
  const set = registry.sets.find((s) => s.id === setId);
  return (
    !!set &&
    Object.entries(set.parts).every(([slot, part]) => (character.parts[slot] ?? null) === part && !character.piecesOff?.some((id) => registry.pieceOwner(id)?.slot === slot)) &&
    Object.entries(set.tints ?? {}).every(([channel, color]) => character.tints[channel] === color)
  );
}

/**
 * Back to registry defaults. Keeps id, name, meta, personality, stats and
 * created. The face goes back to its default expression without paint, the
 * sliders to 0, a face scan, an imported model, skin details and makeup are
 * taken off and the character stands. Saved
 * outfits stay as they are; none of them is worn any more.
 */
export function resetCharacter(registry: PartRegistry, character: CharacterData, defaultExpression?: string): CharacterData {
  const { shape: _shape, likeness: _likeness, model: _model, piecesOff: _pieces, pose: _pose, skin: _skin, outfit: _outfit, ...rest } = character;
  return {
    ...rest,
    ...(character.face ? { face: { expression: defaultExpression ?? character.face.expression } } : {}),
    registry: registry.id,
    parts: defaultParts(registry),
    tints: defaultTints(registry),
    updated: now(),
  };
}

export interface RandomizeOptions {
  /** Limit randomizing to these slots (default: all). */
  slots?: SlotId[];
  /** Limit randomizing to these tint channels (default: all). */
  tintChannels?: TintChannelId[];
  /** Chance an optional slot ends up empty (default: the slot's own, or 0.35). */
  emptyChance?: number;
  /** Chance a tint comes from outside the channel palette (default 0.15). */
  offPaletteChance?: number;
  /** What stays as it is. */
  locks?: ReadonlySet<LockId>;
}

/**
 * Random parts and tints. Deterministic for a given rng seed. New clothes
 * belong to no saved outfit, so rerolling never overwrites one.
 */
export function randomizeCharacter(
  registry: PartRegistry,
  character: CharacterData,
  rng: Rng,
  options: RandomizeOptions = {},
): CharacterData {
  const offPalette = options.offPaletteChance ?? 0.15;
  const parts = { ...character.parts };
  const tints = { ...character.tints };

  const slots = (options.slots ?? registry.slots.map((s) => s.id)).filter((id) => !options.locks?.has(slotLock(id)));
  for (const slotId of slots) {
    const slot = registry.slot(slotId);
    if (!slot) continue;
    const choices = registry.partsFor(slotId).filter((p) => p.random !== false);
    if (slot.optional && (choices.length === 0 || rng() < (options.emptyChance ?? slot.emptyChance ?? 0.35))) {
      parts[slotId] = null;
    } else if (choices.length) {
      parts[slotId] = pick(rng, choices).id;
    }
  }

  const channels = (options.tintChannels ?? registry.tintChannels.map((t) => t.id)).filter((id) => !options.locks?.has(tintLock(id)));
  for (const channelId of channels) {
    const channel = registry.channel(channelId);
    if (!channel) continue;
    const palette = registry.paletteFor(channelId, parts);
    tints[channelId] =
      palette.length && rng() >= offPalette
        ? pick(rng, palette)
        : hslToHex(rng() * 360, 0.35 + rng() * 0.5, 0.3 + rng() * 0.45);
  }

  const next = keepPiecesOff(registry, { ...character, parts, tints, updated: now() }, slots);
  const redressed = wardrobeSlots(registry).some((id) => slots.includes(id)) || wardrobeChannels(registry).some((id) => channels.includes(id));
  return redressed ? takeOffOutfit(next) : next;
}
