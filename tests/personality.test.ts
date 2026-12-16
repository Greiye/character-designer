import { describe, expect, it } from 'vitest';
import {
  CharacterStore,
  PartRegistry,
  createRng,
  entryForRoll,
  importCharacter,
  pickTrait,
  readPersonality,
  rollOnTable,
  rollPersonality,
  serializeCharacter,
  validatePersonality,
  type PersonalityDef,
} from '../src/core';
import { placeholderPersonality, placeholderRegistry } from '../src/content/placeholder';
import schema from '../schema/character.v1.schema.json';

const small: PersonalityDef = {
  id: 'small',
  version: 1,
  tables: [
    {
      id: 'mood',
      label: 'Mood',
      die: 6,
      entries: [
        { id: 'calm', min: 1, max: 3, text: 'Calm' },
        { id: 'edgy', min: 4, max: 5, text: 'Edgy' },
        { id: 'wild', min: 6, text: 'Wild' },
      ],
    },
    { id: 'coin', label: 'Coin', die: 2, entries: [{ id: 'h', min: 1, text: 'Heads' }, { id: 't', min: 2, text: 'Tails' }] },
  ],
};

describe('roll tables', () => {
  it('placeholder tables cover every die face exactly once', () => {
    expect(() => validatePersonality(placeholderPersonality)).not.toThrow();
    expect(placeholderPersonality.tables.map((t) => t.id)).toEqual(['demeanor', 'drive', 'quirk', 'flaw', 'bond', 'accent', 'pressure']);
  });

  it('rejects gaps, overlaps and off-die ranges', () => {
    const table = (entries: PersonalityDef['tables'][number]['entries']): PersonalityDef => ({
      id: 'x',
      version: 1,
      tables: [{ id: 't', label: 'T', die: 4, entries }],
    });
    expect(() => validatePersonality(table([{ id: 'a', min: 1, max: 3, text: '' }]))).toThrow(/no entry for a roll of 4/);
    expect(() =>
      validatePersonality(table([{ id: 'a', min: 1, max: 3, text: '' }, { id: 'b', min: 3, max: 4, text: '' }])),
    ).toThrow(/3 is covered/);
    expect(() => validatePersonality(table([{ id: 'a', min: 1, max: 5, text: '' }]))).toThrow(/bad range/);
  });

  it('maps die results to ranged entries', () => {
    const mood = small.tables[0]!;
    expect([1, 2, 3, 4, 5, 6].map((n) => entryForRoll(mood, n)?.id)).toEqual(['calm', 'calm', 'calm', 'edgy', 'edgy', 'wild']);
  });

  it('rolls every face of the die over many rolls, and only valid ones', () => {
    const table = placeholderPersonality.tables.find((t) => t.id === 'demeanor')!;
    const rng = createRng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const trait = rollOnTable(table, rng);
      expect(trait.roll).toBeGreaterThanOrEqual(1);
      expect(trait.roll).toBeLessThanOrEqual(20);
      expect(entryForRoll(table, trait.roll)?.id).toBe(trait.entry);
      seen.add(trait.roll);
    }
    expect(seen.size).toBe(20);
  });

  it('is deterministic for a seed and can reroll one table', () => {
    const a = rollPersonality(placeholderPersonality, createRng(42));
    const b = rollPersonality(placeholderPersonality, createRng(42));
    expect(a).toEqual(b);
    expect(Object.keys(a.traits)).toHaveLength(7);
    const rerolled = rollPersonality(placeholderPersonality, createRng(1), a, ['quirk']);
    for (const id of ['demeanor', 'drive', 'flaw', 'bond', 'accent', 'pressure']) expect(rerolled.traits[id]).toEqual(a.traits[id]);
  });

  it('picks an entry by hand', () => {
    const p = pickTrait(small, undefined, 'mood', 'edgy');
    expect(p.traits.mood).toEqual({ roll: 4, entry: 'edgy', text: 'Edgy' });
    expect(() => pickTrait(small, p, 'mood', 'nope')).toThrow();
  });
});

describe('personality in saved characters', () => {
  const registry = new PartRegistry(placeholderRegistry);

  it('round-trips through JSON and matches the schema shape', () => {
    const store = new CharacterStore(registry, undefined, { personality: placeholderPersonality });
    store.randomize(99);
    const saved = JSON.parse(serializeCharacter(store.get()));
    expect(saved.personality.set).toBe('placeholder.personality');
    for (const trait of Object.values(saved.personality.traits) as Record<string, unknown>[]) {
      expect(Object.keys(trait).sort()).toEqual([...schema.properties.personality.properties.traits.additionalProperties.required].sort());
    }
    const { character, warnings } = importCharacter(saved, registry, { personality: placeholderPersonality });
    expect(warnings).toEqual([]);
    expect(character.personality).toEqual(store.get().personality);
  });

  it('keeps traits from other table sets so other tools can round-trip them', () => {
    const warnings: string[] = [];
    const p = readPersonality(
      { set: 'otherworld.v1', traits: { omen: { roll: 3, entry: 'raven', text: 'Followed by ravens' } } },
      placeholderPersonality,
      warnings,
    );
    expect(p?.traits.omen?.text).toBe('Followed by ravens');
    expect(warnings[0]).toMatch(/otherworld\.v1/);
  });

  it('drops malformed traits with a warning', () => {
    const warnings: string[] = [];
    const p = readPersonality({ set: 'small', traits: { mood: { roll: 'x' } } }, small, warnings);
    expect(p?.traits).toEqual({});
    expect(warnings).toHaveLength(1);
  });

  it('randomize rolls a personality; reset keeps it', () => {
    const store = new CharacterStore(registry, undefined, { personality: placeholderPersonality });
    store.randomize(5);
    const rolled = store.get().personality;
    expect(Object.keys(rolled!.traits)).toHaveLength(7);
    store.reset();
    expect(store.get().personality).toEqual(rolled);
  });

  it('a store without tables leaves personality alone', () => {
    const store = new CharacterStore(registry);
    store.randomize(5);
    expect(store.get().personality).toBeUndefined();
    expect(() => store.rollPersonality()).toThrow(/no roll tables/);
  });
});
