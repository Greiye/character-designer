import { createCharacter } from './character';
import { normalizeHex } from './color';
import { readFace, type ExpressionDef } from './face';
import { characterChecksum, checkIntegrity, type Integrity } from './integrity';
import { readPersonality, type PersonalityDef } from './personality';
import { readModel } from './model';
import { readLikeness, readShape, type ShapeSliderDef } from './shape';
import { readSkin, type SkinDef } from './skin';
import { readStats, type StatsDef } from './stats';
import { MAX_OUTFITS, MAX_OUTFIT_NAME, currentClothes, syncOutfit } from './outfits';
import { readPose, type PoseDef } from './pose';
import { wearOnly, wearsPiece } from './pieces';
import type { PartRegistry } from './registry';
import { CHARACTER_FORMAT, CHARACTER_VERSION, type CharacterData, type OutfitData } from './types';

export class CharacterFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CharacterFormatError';
  }
}

export interface ImportResult {
  character: CharacterData;
  /** Things that were fixed up on the way in (unknown parts, bad colors...). */
  warnings: string[];
  /**
   * Whether the file matches the checksum written on export. `modified`
   * files still load; show a tag, don't refuse them.
   */
  integrity: Integrity;
}

/**
 * Upgrades older saves one version at a time. Add an entry here whenever
 * CHARACTER_VERSION goes up: `migrations[1]` turns a v1 object into v2, and so on.
 */
const migrations: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // v2 adds optional `stats`, `face` and `check`. Nothing to convert.
  1: (raw) => ({ ...raw }),
  // v3 adds optional `shape` and `likeness` (later also `piecesOff`, `skin` and `model`). Nothing to convert.
  2: (raw) => ({ ...raw }),
};

export function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let data = raw;
  let version = typeof data.version === 'number' ? data.version : NaN;
  if (!Number.isInteger(version) || version < 1) {
    throw new CharacterFormatError('Missing or invalid "version"');
  }
  if (version > CHARACTER_VERSION) {
    throw new CharacterFormatError(
      `Saved with format version ${version}, this build reads up to ${CHARACTER_VERSION}. Update the designer.`,
    );
  }
  while (version < CHARACTER_VERSION) {
    const step = migrations[version];
    if (!step) throw new CharacterFormatError(`No migration from version ${version}`);
    data = step(data);
    version += 1;
    data.version = version;
  }
  return data;
}

/** Pretty JSON for files and clipboard, stamped with a checksum (`check`). */
export function serializeCharacter(character: CharacterData): string {
  const plain = JSON.parse(JSON.stringify(character)) as Record<string, unknown>;
  delete plain.check;
  return JSON.stringify({ ...plain, check: characterChecksum(plain) }, null, 2);
}

/**
 * Reads a saved character (JSON text or parsed object) against a registry.
 * Structural problems throw; content problems (a part this registry doesn't
 * have, a bad color) fall back to defaults and come back as warnings, so a
 * character made with a bigger art pack still opens in a smaller one.
 */
export interface ImportOptions {
  /** Roll tables to check a saved personality against. */
  personality?: PersonalityDef;
  /** Point-buy rules to check saved stats against. Without them stats load as is. */
  stats?: StatsDef;
  /** Expressions the art pack draws. Without them any expression id loads. */
  expressions?: ExpressionDef[];
  /** Face sliders. Without them any slider id loads. */
  shape?: ShapeSliderDef[];
  /** Poses the art packs have. Without them any pose loads. */
  poses?: PoseDef[];
  /** Skin designs and makeup the art pack draws. Without them any id loads. */
  skin?: SkinDef;
}

export function importCharacter(
  input: string | unknown,
  registry: PartRegistry,
  options: ImportOptions = {},
): ImportResult {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new CharacterFormatError('Not valid JSON');
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CharacterFormatError('Expected a JSON object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== CHARACTER_FORMAT) {
    throw new CharacterFormatError(`Not a character file (format should be "${CHARACTER_FORMAT}")`);
  }
  const integrity = checkIntegrity(obj);
  const data = migrate({ ...obj });
  const warnings: string[] = [];
  if (integrity === 'modified') warnings.push('File was edited after export (checksum mismatch)');

  let base = createCharacter(registry, {
    id: typeof data.id === 'string' && data.id ? data.id : undefined,
    name: typeof data.name === 'string' ? data.name : undefined,
    meta: isPlainObject(data.meta) ? (data.meta as Record<string, unknown>) : {},
  });

  if (typeof data.registry === 'string' && data.registry !== registry.id) {
    warnings.push(`Made with registry "${data.registry}", loading into "${registry.id}"`);
  }

  base = readWorn(data, base, registry, warnings);
  const outfits = readOutfits(data.outfits, registry, warnings);
  if (outfits.length) base.outfits = outfits;
  if (typeof data.outfit === 'string' && outfits.some((o) => o.id === data.outfit)) base = syncOutfit(registry, { ...base, outfit: data.outfit });

  const personality = readPersonality(data.personality, options.personality, warnings);
  if (personality) base.personality = personality;

  const stats = readStats(data.stats, options.stats, warnings);
  if (stats) base.stats = stats;
  if (data.face !== undefined || options.expressions) base.face = readFace(data.face, options.expressions, warnings);

  const shape = readShape(data.shape, options.shape, warnings);
  if (shape) base.shape = shape;
  const likeness = readLikeness(data.likeness, warnings);
  if (likeness) base.likeness = likeness;
  const model = readModel(data.model, warnings);
  if (model) base.model = model;
  const pose = readPose(data.pose, options.poses, warnings);
  if (pose) base.pose = pose;
  const skin = readSkin(data.skin, options.skin, warnings);
  if (skin) base.skin = skin;

  if (typeof data.created === 'string') base.created = data.created;
  if (typeof data.updated === 'string') base.updated = data.updated;

  return { character: base, warnings, integrity };
}

/** Puts the parts, pieces and colors of a file, or of an outfit in it, on `base`. */
function readWorn(data: Record<string, unknown>, base: CharacterData, registry: PartRegistry, warnings: string[]): CharacterData {
  const parts = isPlainObject(data.parts) ? (data.parts as Record<string, unknown>) : {};
  const relocated: [string, string][] = [];
  for (const [slotId, partId] of Object.entries(parts)) {
    const replacement = typeof partId === 'string' ? registry.replacementFor(partId) : undefined;
    if (replacement) {
      // An older save: same clothes, now in slots of their own. What the file says about those slots wins.
      for (const [slot, part] of Object.entries(replacement)) if (!(slot in parts) || slot === slotId) base.parts[slot] = part;
      continue;
    }
    const slot = registry.slot(slotId);
    if (!slot) {
      // A slot this registry dropped, holding a part it moved elsewhere: follow the part.
      const home = typeof partId === 'string' ? registry.part(partId)?.slot : undefined;
      if (home) relocated.push([home, partId as string]);
      else warnings.push(`Dropped unknown slot "${slotId}"`);
      continue;
    }
    if (partId === null) {
      if (slot.optional) base.parts[slotId] = null;
      else warnings.push(`Slot "${slotId}" can't be empty, kept the default`);
    } else if (typeof partId === 'string' && registry.fits(slotId, partId)) {
      base.parts[slotId] = partId;
    } else {
      warnings.push(`Part "${String(partId)}" isn't available for "${slotId}", kept the default`);
    }
  }

  for (const [home, partId] of relocated) {
    if (home in parts) continue; // the file already says what goes there
    base.parts[home] = partId;
    warnings.push(`Moved "${partId}" to slot "${home}"`);
  }

  if (Array.isArray(data.piecesOff)) {
    for (const id of data.piecesOff as unknown[]) {
      const owner = typeof id === 'string' ? registry.pieceOwner(id) : undefined;
      if (!owner) warnings.push(`Dropped unknown piece "${String(id)}"`);
      else if (wearsPiece(registry, base, id as string)) {
        base = wearOnly(registry, base, owner.id, owner.pieces!.map((p) => p.id).filter((p) => p !== id && wearsPiece(registry, base, p)));
      }
    }
  }

  const tints = isPlainObject(data.tints) ? (data.tints as Record<string, unknown>) : {};
  for (const [channelId, color] of Object.entries(tints)) {
    if (!registry.channel(channelId)) {
      warnings.push(`Dropped unknown tint channel "${channelId}"`);
      continue;
    }
    const hex = typeof color === 'string' ? normalizeHex(color) : null;
    if (hex) base.tints[channelId] = hex;
    else warnings.push(`Bad color for "${channelId}", kept the default`);
  }
  return base;
}

function readOutfits(raw: unknown, registry: PartRegistry, warnings: string[]): OutfitData[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    warnings.push('Outfits were not a list, dropped them');
    return [];
  }
  const out: OutfitData[] = [];
  for (const entry of raw as unknown[]) {
    const { id, name, ...worn } = (isPlainObject(entry) ? entry : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !id || out.some((o) => o.id === id)) {
      warnings.push('Dropped an outfit that was not readable');
      continue;
    }
    if (out.length >= MAX_OUTFITS) {
      warnings.push(`Kept the first ${MAX_OUTFITS} outfits`);
      break;
    }
    const label = (typeof name === 'string' && name.trim().slice(0, MAX_OUTFIT_NAME)) || 'Outfit';
    const notes: string[] = [];
    const dressed = readWorn(worn, createCharacter(registry), registry, notes);
    warnings.push(...notes.map((note) => `Outfit "${label}": ${note}`));
    out.push({ id, name: label, ...currentClothes(registry, dressed) });
  }
  return out;
}

function isPlainObject(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
