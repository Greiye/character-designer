/**
 * Single pieces of a part that can be worn or left off on their own, such as
 * the left shoulder of a pair. A character stores the ones it left off
 * (`piecesOff`), so a part without any entry is worn whole, as in older saves.
 */
import type { PartRegistry } from './registry';
import type { CharacterData, PartId, PieceId, SlotId } from './types';

/** `piecesOff` without the pieces that belong to these slots, or to parts no longer worn. */
export function keepPiecesOff(registry: PartRegistry, character: CharacterData, changed: readonly SlotId[] = []): CharacterData {
  const { piecesOff, ...rest } = character;
  const kept = (piecesOff ?? []).filter((id) => {
    const part = registry.pieceOwner(id);
    return part && character.parts[part.slot] === part.id && !changed.includes(part.slot);
  });
  return kept.length ? { ...rest, piecesOff: kept } : rest;
}

/** Whether a character wears a piece. */
export function wearsPiece(registry: PartRegistry, character: CharacterData, piece: PieceId): boolean {
  const part = registry.pieceOwner(piece);
  return !!part && character.parts[part.slot] === part.id && !character.piecesOff?.includes(piece);
}

/**
 * Puts one piece on or takes it off. Putting on a piece of a part that isn't
 * worn yet puts on that piece alone, with the base it sits on. Taking off a
 * base, or the last piece, empties the slot. Returns a new object.
 */
export function setPiece(registry: PartRegistry, character: CharacterData, piece: PieceId, on: boolean): CharacterData {
  const part = registry.pieceOwner(piece);
  if (!part) throw new Error(`Unknown piece "${piece}"`);
  const pieces = part.pieces!;
  const worn = pieces.filter((p) => (p.id === piece ? on : wearsPiece(registry, character, p.id) || (on && p.base))).map((p) => p.id);
  return wearOnly(registry, character, part.id, worn);
}

/** Wears exactly these pieces of a part, or nothing in its slot when that leaves none, or no base. */
export function wearOnly(registry: PartRegistry, character: CharacterData, partId: PartId, worn: readonly PieceId[]): CharacterData {
  const { slot, pieces = [] } = registry.part(partId)!;
  const some = worn.length > 0 && pieces.every((p) => !p.base || worn.includes(p.id));
  const next = keepPiecesOff(registry, { ...character, parts: { ...character.parts, [slot]: some ? partId : null }, updated: new Date().toISOString() }, [slot]);
  const off = some ? pieces.filter((p) => !worn.includes(p.id)).map((p) => p.id) : [];
  return off.length ? { ...next, piecesOff: [...(next.piecesOff ?? []), ...off] } : next;
}
