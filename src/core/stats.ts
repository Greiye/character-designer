/**
 * Point-buy stats. They are cosmetic: games show them as flavor (titles,
 * dialogue, appearance) and never feed them into gameplay numbers.
 *
 * Every stat starts at `base`. Raising one costs a point from `pool`;
 * lowering one below `base` gives a point back. Values stay in `min..max`.
 */

export type StatId = string;

export interface StatDef {
  id: StatId;
  /** Short label, e.g. `STR`. */
  abbr: string;
  label: string;
  /** One line on what the stat says about a character. */
  description?: string;
}

export interface StatsDef {
  /** Stable id stored with characters, e.g. `placeholder.stats`. */
  id: string;
  version: number;
  /** Value every stat starts at. */
  base: number;
  min: number;
  max: number;
  /** Points to spend above `base`. */
  pool: number;
  stats: StatDef[];
}

export type Stats = Record<StatId, number>;

/** Throws on a definition the point-buy rules can't work with. */
export function validateStats(def: StatsDef): void {
  if (!def.stats.length) throw new Error(`Stats "${def.id}" has no stats`);
  if (!(def.min <= def.base && def.base <= def.max)) throw new Error(`Stats "${def.id}": base must be within min..max`);
  if (!Number.isInteger(def.pool) || def.pool < 0) throw new Error(`Stats "${def.id}": pool must be a whole number >= 0`);
  const ids = new Set<string>();
  for (const stat of def.stats) {
    if (ids.has(stat.id)) throw new Error(`Stats "${def.id}": duplicate stat "${stat.id}"`);
    ids.add(stat.id);
  }
}

export function defaultStats(def: StatsDef): Stats {
  const values: Stats = {};
  for (const stat of def.stats) values[stat.id] = def.base;
  return values;
}

/** Points spent: the sum of every stat's distance above (or refund below) base. */
export function spentPoints(def: StatsDef, values: Stats): number {
  let spent = 0;
  for (const stat of def.stats) spent += (values[stat.id] ?? def.base) - def.base;
  return spent;
}

export function remainingPoints(def: StatsDef, values: Stats): number {
  return def.pool - spentPoints(def, values);
}

/** Whether `value` is allowed for `stat`, given the other stats. */
export function canSetStat(def: StatsDef, values: Stats, stat: StatId, value: number): boolean {
  if (!def.stats.some((s) => s.id === stat)) return false;
  if (!Number.isInteger(value) || value < def.min || value > def.max) return false;
  return spentPoints(def, { ...values, [stat]: value }) <= def.pool;
}

/** Sets one stat. Throws when it's unknown, out of range or over budget. Returns a new object. */
export function setStat(def: StatsDef, values: Stats, stat: StatId, value: number): Stats {
  if (!def.stats.some((s) => s.id === stat)) throw new Error(`Unknown stat "${stat}"`);
  if (!Number.isInteger(value) || value < def.min || value > def.max) {
    throw new Error(`${stat} must be a whole number from ${def.min} to ${def.max}`);
  }
  const next = { ...values, [stat]: value };
  if (spentPoints(def, next) > def.pool) throw new Error(`Not enough points to raise ${stat} to ${value}`);
  return next;
}

/** Spends the whole pool at random, one point at a time. Deterministic for a given rng. */
export function randomStats(def: StatsDef, rng: () => number): Stats {
  const values = defaultStats(def);
  let left = def.pool;
  let guard = def.pool * 20 + 100;
  while (left > 0 && guard-- > 0) {
    const stat = def.stats[Math.floor(rng() * def.stats.length)]!;
    if (values[stat.id]! < def.max) {
      values[stat.id]! += 1;
      left -= 1;
    }
  }
  return values;
}

/**
 * Reads saved stats. Without a definition the numbers are kept as they are.
 * With one, unknown stats are dropped, missing ones start at base, values are
 * clamped to range, and an over-budget spread is kept but reported.
 */
export function readStats(raw: unknown, def: StatsDef | undefined, warnings: string[]): Stats | undefined {
  if (raw === undefined || raw === null) return def ? defaultStats(def) : undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push('Stats were not an object, reset them');
    return def ? defaultStats(def) : undefined;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (!def) {
    const kept: Stats = {};
    for (const [id, value] of entries) {
      if (typeof value === 'number' && Number.isFinite(value)) kept[id] = value;
      else warnings.push(`Dropped stat "${id}": not a number`);
    }
    return kept;
  }
  const values = defaultStats(def);
  for (const [id, value] of entries) {
    if (!(id in values)) {
      warnings.push(`Dropped unknown stat "${id}"`);
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      warnings.push(`Stat "${id}" was not a number, kept ${def.base}`);
      continue;
    }
    const clamped = Math.min(def.max, Math.max(def.min, Math.round(value)));
    if (clamped !== value) warnings.push(`Stat "${id}" was ${value}, set to ${clamped}`);
    values[id] = clamped;
  }
  const spent = spentPoints(def, values);
  if (spent > def.pool) warnings.push(`Stats spend ${spent} points, the pool is ${def.pool}`);
  return values;
}
