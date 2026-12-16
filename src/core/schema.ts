import { createCharacter } from './character';
import { normalizeHex } from './color';
import { readPersonality, type PersonalityDef } from './personality';
import type { PartRegistry } from './registry';
import { CHARACTER_FORMAT, CHARACTER_VERSION, type CharacterData } from './types';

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
}

/**
 * Upgrades older saves one version at a time. Add an entry here whenever
 * CHARACTER_VERSION goes up: `migrations[1]` turns a v1 object into v2, and so on.
 */
const migrations: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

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

/** Pretty JSON for files and clipboard. */
export function serializeCharacter(character: CharacterData): string {
  return JSON.stringify(character, null, 2);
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
  const data = migrate({ ...obj });
  const warnings: string[] = [];

  const base = createCharacter(registry, {
    id: typeof data.id === 'string' && data.id ? data.id : undefined,
    name: typeof data.name === 'string' ? data.name : undefined,
    meta: isPlainObject(data.meta) ? (data.meta as Record<string, unknown>) : {},
  });

  if (typeof data.registry === 'string' && data.registry !== registry.id) {
    warnings.push(`Made with registry "${data.registry}", loading into "${registry.id}"`);
  }

  const parts = isPlainObject(data.parts) ? (data.parts as Record<string, unknown>) : {};
  for (const [slotId, partId] of Object.entries(parts)) {
    const slot = registry.slot(slotId);
    if (!slot) {
      warnings.push(`Dropped unknown slot "${slotId}"`);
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

  const personality = readPersonality(data.personality, options.personality, warnings);
  if (personality) base.personality = personality;

  if (typeof data.created === 'string') base.created = data.created;
  if (typeof data.updated === 'string') base.updated = data.updated;

  return { character: base, warnings };
}

function isPlainObject(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
