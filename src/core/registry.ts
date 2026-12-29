import { isHexColor } from './color';
import type {
  CategoryDef,
  CategoryId,
  HexColor,
  PartDef,
  PartId,
  PartSetDef,
  PieceId,
  RegistryDef,
  SlotDef,
  SlotId,
  TintChannelDef,
  TintChannelId,
} from './types';

export class RegistryError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid registry:\n- ${problems.join('\n- ')}`);
    this.name = 'RegistryError';
  }
}

/** Checks a registry definition and returns every problem found (empty when valid). */
export function validateRegistry(def: RegistryDef): string[] {
  const problems: string[] = [];
  const dupes = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`duplicate ${kind} id "${id}"`);
      seen.add(id);
    }
    return seen;
  };

  const categories = dupes('category', def.categories.map((c) => c.id));
  const slots = dupes('slot', def.slots.map((s) => s.id));
  const channels = dupes('tint channel', def.tintChannels.map((t) => t.id));
  dupes('part', def.parts.map((p) => p.id));

  for (const channel of def.tintChannels) {
    if (!isHexColor(channel.default)) problems.push(`tint channel "${channel.id}" default is not a hex color`);
    for (const swatch of channel.palette ?? []) {
      if (!isHexColor(swatch)) problems.push(`tint channel "${channel.id}" palette has bad color "${swatch}"`);
    }
  }

  dupes('piece', def.parts.flatMap((p) => (p.pieces ?? []).map((piece) => piece.id)));
  for (const part of def.parts) {
    if (!slots.has(part.slot)) problems.push(`part "${part.id}" uses unknown slot "${part.slot}"`);
    else if (part.pieces && !def.slots.find((s) => s.id === part.slot)!.optional) problems.push(`part "${part.id}" has pieces, but slot "${part.slot}" can't be empty`);
    if (part.standIn && def.parts.find((p) => p.id === part.standIn)?.slot !== part.slot) problems.push(`part "${part.id}" has stand-in "${part.standIn}", which is not a part of slot "${part.slot}"`);
    else if (part.standIn && def.parts.find((p) => p.id === part.standIn)!.standIn !== undefined) problems.push(`stand-in "${part.standIn}" of part "${part.id}" has a stand-in itself`);
    if (part.standIn === null && !def.slots.find((s) => s.id === part.slot)?.optional) problems.push(`part "${part.id}" needs a stand-in, because slot "${part.slot}" can't be empty`);
    for (const [channel, colors] of Object.entries(part.palettes ?? {})) {
      if (!channels.has(channel)) problems.push(`part "${part.id}" has a palette for unknown tint channel "${channel}"`);
      if (!colors.length) problems.push(`part "${part.id}" has an empty palette for "${channel}"`);
      for (const color of colors) if (!isHexColor(color)) problems.push(`part "${part.id}" palette has bad color "${color}"`);
    }
  }

  for (const slot of def.slots) {
    if (!categories.has(slot.category)) problems.push(`slot "${slot.id}" uses unknown category "${slot.category}"`);
    for (const channel of slot.tintChannels ?? []) {
      if (!channels.has(channel)) problems.push(`slot "${slot.id}" uses unknown tint channel "${channel}"`);
    }
    const options = def.parts.filter((p) => p.slot === slot.id);
    if (slot.defaultPart !== undefined && !options.some((p) => p.id === slot.defaultPart)) {
      problems.push(`slot "${slot.id}" default part "${slot.defaultPart}" is not one of its parts`);
    }
    dupes(`group of slot "${slot.id}"`, (slot.groups ?? []).map((g) => g.id));
    for (const part of options) {
      if (slot.groups ? !slot.groups.some((g) => g.id === part.group) : part.group !== undefined) problems.push(`part "${part.id}" uses unknown group "${part.group ?? ''}" of slot "${slot.id}"`);
    }
    if (!slot.optional && options.length === 0) problems.push(`required slot "${slot.id}" has no parts`);
  }

  const checkParts = (owner: string, parts: Record<SlotId, PartId | null>) => {
    for (const [slotId, partId] of Object.entries(parts)) {
      const slot = def.slots.find((s) => s.id === slotId);
      if (!slot) problems.push(`${owner} uses unknown slot "${slotId}"`);
      else if (partId === null) {
        if (!slot.optional) problems.push(`${owner} empties required slot "${slotId}"`);
      } else if (!def.parts.some((p) => p.id === partId && p.slot === slotId)) problems.push(`${owner} has no part "${partId}" for slot "${slotId}"`);
    }
  };
  dupes('set', (def.sets ?? []).map((s) => s.id));
  for (const set of def.sets ?? []) {
    if (!categories.has(set.category)) problems.push(`set "${set.id}" uses unknown category "${set.category}"`);
    checkParts(`set "${set.id}"`, set.parts);
    for (const [channel, color] of Object.entries(set.tints ?? {})) {
      if (!channels.has(channel)) problems.push(`set "${set.id}" uses unknown tint channel "${channel}"`);
      if (!isHexColor(color)) problems.push(`set "${set.id}" has bad color "${color}"`);
    }
  }
  for (const [id, parts] of Object.entries(def.retired ?? {})) {
    if (def.parts.some((p) => p.id === id)) problems.push(`retired part "${id}" is still a part`);
    checkParts(`retired part "${id}"`, parts);
  }

  return problems;
}

/** Read-only lookups over a validated registry. */
export class PartRegistry {
  readonly id: string;
  readonly version: number;
  private readonly slotMap = new Map<SlotId, SlotDef>();
  private readonly partMap = new Map<PartId, PartDef>();
  private readonly pieceMap = new Map<PieceId, PartDef>();
  private readonly channelMap = new Map<TintChannelId, TintChannelDef>();

  constructor(readonly def: RegistryDef) {
    const problems = validateRegistry(def);
    if (problems.length) throw new RegistryError(problems);
    this.id = def.id;
    this.version = def.version;
    for (const slot of def.slots) this.slotMap.set(slot.id, slot);
    for (const part of def.parts) {
      this.partMap.set(part.id, part);
      for (const piece of part.pieces ?? []) this.pieceMap.set(piece.id, part);
    }
    for (const channel of def.tintChannels) this.channelMap.set(channel.id, channel);
  }

  get categories(): readonly CategoryDef[] {
    return this.def.categories;
  }

  get slots(): readonly SlotDef[] {
    return this.def.slots;
  }

  get parts(): readonly PartDef[] {
    return this.def.parts;
  }

  get tintChannels(): readonly TintChannelDef[] {
    return this.def.tintChannels;
  }

  get sets(): readonly PartSetDef[] {
    return this.def.sets ?? [];
  }

  /** What replaces a part this registry no longer has. */
  replacementFor(id: PartId): Record<SlotId, PartId | null> | undefined {
    return this.def.retired?.[id];
  }

  slot(id: SlotId): SlotDef | undefined {
    return this.slotMap.get(id);
  }

  part(id: PartId): PartDef | undefined {
    return this.partMap.get(id);
  }

  /** The part a piece belongs to. */
  pieceOwner(id: PieceId): PartDef | undefined {
    return this.pieceMap.get(id);
  }

  channel(id: TintChannelId): TintChannelDef | undefined {
    return this.channelMap.get(id);
  }

  /** Swatches for a channel on a character wearing these parts: a part's own palette (its race's skin tones), else the channel's. */
  paletteFor(channel: TintChannelId, parts: Record<SlotId, PartId | null>): readonly HexColor[] {
    for (const slot of this.def.slots) {
      const id = parts[slot.id];
      const own = id ? this.partMap.get(id)?.palettes?.[channel] : undefined;
      if (own) return own;
    }
    return this.channelMap.get(channel)?.palette ?? [];
  }

  partsFor(slot: SlotId): PartDef[] {
    return this.def.parts.filter((p) => p.slot === slot);
  }

  slotsIn(category: CategoryId): SlotDef[] {
    return this.def.slots.filter((s) => s.category === category);
  }

  /** The part a slot starts with: its default, else its first part (required slots), else empty. */
  defaultPartFor(slot: SlotId): PartId | null {
    const def = this.slotMap.get(slot);
    if (!def) return null;
    if (def.defaultPart) return def.defaultPart;
    if (def.optional) return null;
    return this.partsFor(slot)[0]?.id ?? null;
  }

  /** True when `partId` exists and belongs to `slot`. */
  fits(slot: SlotId, partId: PartId): boolean {
    return this.partMap.get(partId)?.slot === slot;
  }
}
