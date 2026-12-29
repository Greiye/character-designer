import { importCharacter, serializeCharacter, type ImportOptions } from '../core/schema';
import type { PartRegistry } from '../core/registry';
import type { CharacterData } from '../core/types';

/** Characters someone saved in this browser, newest first. Throws where the browser blocks or fills up storage. */
export class CharacterLibrary {
  constructor(
    private readonly key: string,
    private readonly registry: PartRegistry,
    private readonly options: () => ImportOptions,
  ) {}

  /** The stored entries as they are, so ones this build can't read survive a save. */
  private raw(): unknown[] {
    const text = localStorage.getItem(this.key);
    if (!text) return [];
    const list: unknown = JSON.parse(text);
    if (!Array.isArray(list)) throw new Error('the saved list is damaged');
    return list;
  }

  private write(list: unknown[]): void {
    localStorage.setItem(this.key, JSON.stringify(list));
  }

  list(): CharacterData[] {
    return this.raw().flatMap((entry) => {
      try {
        return [importCharacter(entry, this.registry, this.options()).character];
      } catch {
        return []; // from a newer build, or broken: not shown, but kept
      }
    });
  }

  /** Adds a character, or replaces the saved one with its id. */
  put(character: CharacterData): void {
    const entry: unknown = JSON.parse(serializeCharacter(character));
    const list = this.raw();
    const at = list.findIndex((e) => idOf(e) === character.id);
    if (at < 0) list.unshift(entry);
    else list[at] = entry;
    this.write(list);
  }

  remove(id: string): void {
    this.write(this.raw().filter((e) => idOf(e) !== id));
  }
}

const idOf = (entry: unknown) => (entry as { id?: unknown } | null)?.id;
