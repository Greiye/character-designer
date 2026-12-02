import { describe, expect, it } from 'vitest';
import {
  CHARACTER_FORMAT,
  CharacterStore,
  createCharacter,
  createRng,
  randomizeCharacter,
  resetCharacter,
  setPart,
  setTint,
} from '../src/core';
import { tiny } from './helpers';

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
