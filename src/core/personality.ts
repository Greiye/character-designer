/**
 * Personality roll tables.
 *
 * Like the parts registry, this knows nothing about rendering. A table is a
 * die (d6, d12, d20...) and entries that each cover a range of results, the
 * way tabletop roll tables are printed. A rolled trait stores the die result,
 * the entry id and the entry text, so a game that imports the character can
 * use the text without having the tables.
 */
import { createRng, type Rng } from './rng';

export type RollTableId = string;

export interface RollEntry {
  /** Stable id stored in saved characters. */
  id: string;
  text: string;
  /** Die results this entry covers, inclusive. `max` defaults to `min`. */
  min: number;
  max?: number;
}

export interface RollTable {
  id: RollTableId;
  label: string;
  /** Number of sides: 6 for a d6, 20 for a d20. */
  die: number;
  entries: RollEntry[];
}

/** A set of roll tables, e.g. the placeholder set or one per game world. */
export interface PersonalityDef {
  id: string;
  version: number;
  tables: RollTable[];
}

/** One rolled (or picked) row of a table. */
export interface PersonalityTrait {
  /** The die result. For a hand-picked entry, the lowest result it covers. */
  roll: number;
  entry: string;
  text: string;
}

/** What a character stores: the table set and one trait per table. */
export interface Personality {
  set: string;
  traits: Record<RollTableId, PersonalityTrait>;
}

/** Throws if a table's ranges leave a gap, overlap or fall off the die. */
export function validatePersonality(def: PersonalityDef): void {
  const tableIds = new Set<string>();
  for (const table of def.tables) {
    if (tableIds.has(table.id)) throw new Error(`Duplicate roll table "${table.id}"`);
    tableIds.add(table.id);
    if (!Number.isInteger(table.die) || table.die < 2) throw new Error(`Table "${table.id}" needs a die of 2 or more sides`);
    const covered = new Array<string | undefined>(table.die + 1);
    const entryIds = new Set<string>();
    for (const entry of table.entries) {
      if (entryIds.has(entry.id)) throw new Error(`Duplicate entry "${entry.id}" in "${table.id}"`);
      entryIds.add(entry.id);
      const max = entry.max ?? entry.min;
      if (!Number.isInteger(entry.min) || !Number.isInteger(max) || entry.min < 1 || max > table.die || max < entry.min) {
        throw new Error(`Entry "${entry.id}" in "${table.id}" has a bad range ${entry.min}-${max} for a d${table.die}`);
      }
      for (let n = entry.min; n <= max; n++) {
        if (covered[n]) throw new Error(`Table "${table.id}": ${n} is covered by "${covered[n]}" and "${entry.id}"`);
        covered[n] = entry.id;
      }
    }
    for (let n = 1; n <= table.die; n++) {
      if (!covered[n]) throw new Error(`Table "${table.id}": no entry for a roll of ${n}`);
    }
  }
}

export function rangeLabel(entry: RollEntry): string {
  const max = entry.max ?? entry.min;
  return max === entry.min ? String(entry.min) : `${entry.min}–${max}`;
}

export function entryForRoll(table: RollTable, roll: number): RollEntry | undefined {
  return table.entries.find((e) => roll >= e.min && roll <= (e.max ?? e.min));
}

/** Roll the table's die once and look up the entry. */
export function rollOnTable(table: RollTable, rng: Rng): PersonalityTrait {
  const roll = 1 + Math.floor(rng() * table.die);
  const entry = entryForRoll(table, roll);
  if (!entry) throw new Error(`Table "${table.id}" has no entry for ${roll}`);
  return { roll, entry: entry.id, text: entry.text };
}

/**
 * Roll every table (or just `only`), keeping traits already on `current`
 * for the tables not rolled. Deterministic for a given rng.
 */
export function rollPersonality(
  def: PersonalityDef,
  rng: Rng,
  current?: Personality,
  only?: RollTableId[],
): Personality {
  const traits: Record<RollTableId, PersonalityTrait> = current?.set === def.id ? { ...current.traits } : {};
  for (const table of def.tables) {
    if (only && !only.includes(table.id)) continue;
    traits[table.id] = rollOnTable(table, rng);
  }
  return { set: def.id, traits };
}

/** Pick an entry by hand instead of rolling. */
export function pickTrait(def: PersonalityDef, current: Personality | undefined, tableId: RollTableId, entryId: string): Personality {
  const table = def.tables.find((t) => t.id === tableId);
  if (!table) throw new Error(`Unknown roll table "${tableId}"`);
  const entry = table.entries.find((e) => e.id === entryId);
  if (!entry) throw new Error(`Unknown entry "${entryId}" in "${tableId}"`);
  const traits = current?.set === def.id ? { ...current.traits } : {};
  traits[tableId] = { roll: entry.min, entry: entry.id, text: entry.text };
  return { set: def.id, traits };
}

/** Convenience for one-off rolls outside a store, e.g. NPC spawning in a game. */
export function rollPersonalityWithSeed(def: PersonalityDef, seed: number): Personality {
  return rollPersonality(def, createRng(seed));
}

/**
 * Checks a saved personality. Traits for tables this set knows are refreshed
 * from the tables (so fixed typos flow through); traits for other tables are
 * kept as saved, so a personality rolled in another tool survives a round trip.
 */
export function readPersonality(
  raw: unknown,
  def: PersonalityDef | undefined,
  warnings: string[],
): Personality | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push('Dropped a personality that was not an object');
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const set = typeof obj.set === 'string' && obj.set ? obj.set : def?.id ?? 'unknown';
  const rawTraits = obj.traits && typeof obj.traits === 'object' && !Array.isArray(obj.traits) ? (obj.traits as Record<string, unknown>) : {};
  const sameSet = def && def.id === set;
  const traits: Record<RollTableId, PersonalityTrait> = {};
  for (const [tableId, value] of Object.entries(rawTraits)) {
    const t = value as Record<string, unknown> | null;
    if (!t || typeof t !== 'object' || typeof t.entry !== 'string' || typeof t.text !== 'string' || typeof t.roll !== 'number') {
      warnings.push(`Dropped a malformed personality trait "${tableId}"`);
      continue;
    }
    const table = sameSet ? def.tables.find((x) => x.id === tableId) : undefined;
    const entry = table?.entries.find((e) => e.id === t.entry);
    if (table && !entry) {
      warnings.push(`Personality entry "${t.entry}" isn't in table "${tableId}", kept the saved text`);
    }
    traits[tableId] = entry
      ? { roll: t.roll, entry: entry.id, text: entry.text }
      : { roll: t.roll, entry: t.entry, text: t.text };
  }
  if (def && !sameSet) warnings.push(`Personality was rolled on set "${set}", this designer uses "${def.id}"`);
  return { set, traits };
}
