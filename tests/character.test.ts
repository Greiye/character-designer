import { describe, expect, it } from 'vitest';
import {
  CHARACTER_FORMAT,
  CharacterStore,
  PartRegistry,
  applySet,
  createCharacter,
  createRng,
  randomizeCharacter,
  resetCharacter,
  setPart,
  setTint,
  wearsSet,
} from '../src/core';
import { tiny, tinyDef } from './helpers';

describe('character', () => {
  it('starts at registry defaults', () => {
    const c = createCharacter(tiny(), { name: 'Wren' });
    expect(c.format).toBe(CHARACTER_FORMAT);
    expect(c.registry).toBe('tiny');
    expect(c.name).toBe('Wren');
    expect(c.parts).toEqual({ body: 'body.a', hair: 'hair.short', hat: null });
    expect(c.tints).toEqual({ skin: '#f0c8a0', hair: '#222222' });
  });

  it('equips parts and guards slots', () => {
    const r = tiny();
    const c = createCharacter(r);
    expect(setPart(r, c, 'hat', 'hat.cap').parts.hat).toBe('hat.cap');
    expect(setPart(r, c, 'hat', null).parts.hat).toBeNull();
    expect(() => setPart(r, c, 'hair', null)).toThrow(/required/);
    expect(() => setPart(r, c, 'hair', 'body.b')).toThrow(/doesn't fit/);
    expect(() => setPart(r, c, 'wings', 'x')).toThrow(/Unknown slot/);
    expect(c.parts.hat).toBeNull(); // original untouched
  });

  it('sets tints as normalized hex', () => {
    const r = tiny();
    const c = setTint(r, createCharacter(r), 'hair', '#F00');
    expect(c.tints.hair).toBe('#ff0000');
    expect(() => setTint(r, c, 'hair', 'blue')).toThrow(/hex/);
    expect(() => setTint(r, c, 'eyes', '#000')).toThrow(/Unknown tint/);
  });

  it('resets looks but keeps identity', () => {
    const r = tiny();
    const c = { ...setTint(r, setPart(r, createCharacter(r, { name: 'Ash', meta: { lore: 'x' } }), 'hair', 'hair.long'), 'skin', '#000') };
    const reset = resetCharacter(r, c);
    expect(reset.parts.hair).toBe('hair.short');
    expect(reset.tints.skin).toBe('#f0c8a0');
    expect(reset.id).toBe(c.id);
    expect(reset.name).toBe('Ash');
    expect(reset.meta).toEqual({ lore: 'x' });
  });

  it('randomizes deterministically within the registry', () => {
    const r = tiny();
    const base = createCharacter(r);
    const a = randomizeCharacter(r, base, createRng(7));
    const b = randomizeCharacter(r, base, createRng(7));
    expect(a.parts).toEqual(b.parts);
    expect(a.tints).toEqual(b.tints);
    for (let seed = 0; seed < 50; seed++) {
      const c = randomizeCharacter(r, base, createRng(seed));
      expect(r.fits('body', c.parts.body!)).toBe(true);
      expect(r.fits('hair', c.parts.hair!)).toBe(true);
      expect(c.parts.hat === null || c.parts.hat === 'hat.cap').toBe(true);
      expect(c.tints.skin).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('puts on sets and knows when one is worn', () => {
    const r = new PartRegistry({
      ...structuredClone(tinyDef),
      sets: [
        { id: 'capped', label: 'Capped', category: 'extras', parts: { hat: 'hat.cap' }, tints: { hair: '#ff0000' } },
        { id: 'bare', label: 'Bare', category: 'extras', parts: { hat: null } },
      ],
    });
    const c = createCharacter(r);
    expect(wearsSet(r, c, 'bare')).toBe(true);
    const on = applySet(r, c, 'capped');
    expect(on.parts).toEqual({ ...c.parts, hat: 'hat.cap' });
    expect(on.tints).toEqual({ ...c.tints, hair: '#ff0000' });
    expect(wearsSet(r, on, 'capped')).toBe(true);
    expect(wearsSet(r, setTint(r, on, 'hair', '#00ff00'), 'capped')).toBe(false);
    expect(wearsSet(r, on, 'nope')).toBe(false);
    expect(() => applySet(r, c, 'nope')).toThrow(/Unknown set/);
    const store = new CharacterStore(r);
    store.applySet('capped');
    expect(store.get().parts.hat).toBe('hat.cap');
  });

  it('leaves a slot empty as often as it asks', () => {
    const def = structuredClone(tinyDef);
    def.slots[2]!.emptyChance = 1;
    const r = new PartRegistry(def);
    const hats = Array.from({ length: 30 }, (_, seed) => randomizeCharacter(r, createCharacter(r), createRng(seed)).parts.hat);
    expect(hats.every((h) => h === null)).toBe(true);
    expect(randomizeCharacter(r, createCharacter(r), createRng(1), { emptyChance: 0 }).parts.hat).toBe('hat.cap');
  });

  it('can randomize only some slots', () => {
    const r = tiny();
    const base = createCharacter(r);
    const c = randomizeCharacter(r, base, createRng(1), { slots: ['hat'], tintChannels: [] });
    expect(c.parts.body).toBe(base.parts.body);
    expect(c.tints).toEqual(base.tints);
  });
});

describe('store', () => {
  it('notifies subscribers and unsubscribes', () => {
    const store = new CharacterStore(tiny());
    const seen: string[] = [];
    const off = store.subscribe((c) => seen.push(c.parts.hair ?? 'none'));
    store.setPart('hair', 'hair.long');
    store.randomize(3);
    off();
    store.reset();
    expect(seen.length).toBe(2);
    expect(seen[0]).toBe('hair.long');
    expect(store.get().parts.hair).toBe('hair.short');
  });
});
