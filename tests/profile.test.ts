import { describe, expect, it } from 'vitest';
import {
  CharacterStore,
  PartRegistry,
  canSetStat,
  canonicalJson,
  createCharacter,
  createRng,
  defaultStats,
  importCharacter,
  randomStats,
  remainingPoints,
  serializeCharacter,
  setStat,
  spentPoints,
  validateStats,
  type ExpressionDef,
  type StatsDef,
} from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { tiny } from './helpers';

const stats: StatsDef = {
  id: 'test.stats',
  version: 1,
  base: 5,
  min: 1,
  max: 10,
  pool: 4,
  stats: [
    { id: 'str', abbr: 'STR', label: 'Strength' },
    { id: 'int', abbr: 'INT', label: 'Intellect' },
    { id: 'luck', abbr: 'LUCK', label: 'Luck' },
  ],
};
const expressions: ExpressionDef[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'happy', label: 'Happy' },
];
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('point-buy stats', () => {
  it('starts at base with the full pool', () => {
    validateStats(stats);
    const v = defaultStats(stats);
    expect(v).toEqual({ str: 5, int: 5, luck: 5 });
    expect(remainingPoints(stats, v)).toBe(4);
  });

  it('spends points to raise and refunds them when lowering below base', () => {
    let v = setStat(stats, defaultStats(stats), 'str', 9);
    expect(remainingPoints(stats, v)).toBe(0);
    expect(() => setStat(stats, v, 'int', 6)).toThrow(/Not enough points/);
    v = setStat(stats, v, 'luck', 3);
    expect(spentPoints(stats, v)).toBe(2);
    expect(canSetStat(stats, v, 'int', 7)).toBe(true);
    expect(canSetStat(stats, v, 'int', 8)).toBe(false);
    expect(() => setStat(stats, v, 'str', 11)).toThrow(/1 to 10/);
    expect(() => setStat(stats, v, 'dex', 5)).toThrow(/Unknown stat/);
  });

  it('randomizes by spending exactly the pool, deterministically', () => {
    const a = randomStats(stats, createRng(7));
    expect(spentPoints(stats, a)).toBe(stats.pool);
    expect(randomStats(stats, createRng(7))).toEqual(a);
  });

  it('rejects broken definitions', () => {
    expect(() => validateStats({ ...stats, base: 12 })).toThrow(/base/);
    expect(() => validateStats({ ...stats, stats: [stats.stats[0]!, stats.stats[0]!] })).toThrow(/duplicate/);
  });
});

describe('profile import', () => {
  it('round-trips stats and face', () => {
    const r = tiny();
    const c = createCharacter(r, { stats: { str: 7, int: 4, luck: 6 }, face: { expression: 'happy', paint: PNG } });
    const result = importCharacter(serializeCharacter(c), r, { stats, expressions });
    expect(result.warnings).toEqual([]);
    expect(result.integrity).toBe('ok');
    expect(result.character).toEqual(c);
  });

  it('loads hand-edited files but reports them as modified', () => {
    const r = tiny();
    const file = JSON.parse(serializeCharacter(createCharacter(r, { stats: defaultStats(stats) })));
    file.stats.str = 10;
    const result = importCharacter(file, r, { stats });
    expect(result.integrity).toBe('modified');
    expect(result.character.stats!.str).toBe(10);
    expect(result.warnings).toContain('File was edited after export (checksum mismatch)');
    expect(result.warnings).toContain('Stats spend 5 points, the pool is 4');
  });

  it('treats files without a checksum as unsealed, not modified', () => {
    const r = tiny();
    const result = importCharacter({ ...createCharacter(r) }, r);
    expect(result.integrity).toBe('unsealed');
  });

  it('ignores key order and whitespace when checking', () => {
    const r = tiny();
    const file = JSON.parse(serializeCharacter(createCharacter(r)));
    const reordered = Object.fromEntries(Object.entries(file).reverse());
    expect(importCharacter(JSON.stringify(reordered), r).integrity).toBe('ok');
    expect(canonicalJson({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe('{"a":[1,{"c":3,"d":2}],"b":1}');
  });

  it('clamps stats, drops unknown ones and bad paint, and falls back on unknown expressions', () => {
    const r = tiny();
    const raw = {
      ...createCharacter(r),
      stats: { str: 99, cha: 3, luck: 'lots' },
      face: { expression: 'furious', paint: 'data:image/jpeg;base64,abc' },
    };
    const { character, warnings } = importCharacter(raw, r, { stats, expressions });
    expect(character.stats).toEqual({ str: 10, int: 5, luck: 5 });
    expect(character.face).toEqual({ expression: 'neutral' });
    expect(warnings).toEqual([
      'Stat "str" was 99, set to 10',
      'Dropped unknown stat "cha"',
      'Stat "luck" was not a number, kept 5',
      'Stats spend 5 points, the pool is 4',
      'Expression "furious" isn\'t available, using "neutral"',
      'Dropped face paint: not a PNG data URL or too large',
    ]);
  });

  it('upgrades v1 files and moves the old single accessory into its own slot', () => {
    const r = new PartRegistry(placeholderRegistry);
    const v1 = {
      ...createCharacter(r),
      version: 1,
      parts: { hair: 'hair.long', accessory: 'acc.glasses' },
    };
    const { character, warnings, integrity } = importCharacter(v1, r);
    expect(integrity).toBe('unsealed');
    expect(character.version).toBe(2);
    expect(character.parts.glasses).toBe('acc.glasses');
    expect(character.parts.hair).toBe('hair.long');
    expect(warnings).toEqual(['Moved "acc.glasses" to slot "glasses"']);
  });
});

describe('store profile actions', () => {
  it('adds stats and face, and edits them', () => {
    const store = new CharacterStore(tiny(), undefined, { stats, expressions });
    expect(store.get().stats).toEqual({ str: 5, int: 5, luck: 5 });
    expect(store.get().face).toEqual({ expression: 'neutral' });
    store.setStat('str', 8);
    store.setExpression('happy');
    store.setPaint(PNG);
    expect(store.get().stats!.str).toBe(8);
    expect(store.get().face).toEqual({ expression: 'happy', paint: PNG });
    expect(() => store.setExpression('nope')).toThrow(/Unknown expression/);
    expect(() => store.setPaint('not a png')).toThrow(/PNG/);
    store.reset();
    expect(store.get().face).toEqual({ expression: 'neutral' });
    expect(store.get().stats!.str).toBe(8);
    store.resetStats();
    expect(store.get().stats!.str).toBe(5);
  });

  it('randomize spends the pool and picks an expression', () => {
    const store = new CharacterStore(tiny(), undefined, { stats, expressions });
    store.randomize(3);
    expect(spentPoints(stats, store.get().stats!)).toBe(4);
    expect(expressions.map((e) => e.id)).toContain(store.get().face!.expression);
  });
});
