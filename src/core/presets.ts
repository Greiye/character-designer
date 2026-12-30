import { importCharacter, type ImportOptions, type ImportResult } from './schema';
import type { PartRegistry } from './registry';
import { CHARACTER_FORMAT, CHARACTER_VERSION, type CharacterData } from './types';

/** A character that ships with the content. Loading one makes a fresh copy, so edits never change the preset. */
export interface PresetDef {
  id: string;
  /** Name of the character. */
  name: string;
  /** One line under the name. */
  description?: string;
  /** Address of a picture for its card, where drawing the character would mean a large download. */
  picture?: string;
  /** The look that draws this character best, for designers to open it in. */
  view?: string;
  /** What an exported character file says, or the parts of it that differ from a new character. */
  character: Partial<CharacterData>;
}

/** A copy of a preset, with an id of its own. `warnings` says what the registry doesn't know. */
export function createFromPreset(registry: PartRegistry, preset: PresetDef, options: ImportOptions = {}): ImportResult {
  const stamp = new Date().toISOString();
  return importCharacter(
    { version: CHARACTER_VERSION, ...preset.character, format: CHARACTER_FORMAT, registry: registry.id, name: preset.name, id: undefined, check: undefined, created: stamp, updated: stamp },
    registry,
    options,
  );
}
