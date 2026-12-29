import { describe, expect, it } from 'vitest';
import {
  CharacterStore, PartRegistry, createCharacter, importCharacter, serializeCharacter, wardrobeChannels, wardrobeSlots, wearOutfit,
  type LockId,
} from '../src/core';
import { PLACEHOLDER_EXPRESSIONS, PLACEHOLDER_POSES, PLACEHOLDER_SHAPE, placeholderPersonality, placeholderRegistry, placeholderStats } from '../src/content/placeholder';
import { HUMANOID_ANIMATIONS } from '../src/content/humanoid/animations';

const registry = new PartRegistry(placeholderRegistry);
const start = () => new CharacterStore(registry, undefined, {
  poses: PLACEHOLDER_POSES, shape: PLACEHOLDER_SHAPE, stats: placeholderStats, personality: placeholderPersonality, expressions: PLACEHOLDER_EXPRESSIONS,
});

describe('outfits', () => {
  it('holds clothes, armor and accessories with their colors, not the person', () => {
    expect(wardrobeSlots(registry)).toEqual(expect.arrayContaining(['top', 'chest', 'hat', 'neck']));
    for (const slot of ['race', 'hair', 'eyes', 'body']) expect(wardrobeSlots(registry)).not.toContain(slot);
    expect(wardrobeChannels(registry)).toEqual(expect.arrayContaining(['pants', 'armor', 'accent']));
    for (const channel of ['skin', 'hair', 'eyes']) expect(wardrobeChannels(registry)).not.toContain(channel);
  });

  it('switches looks, with changes going into the one that is on', () => {
    const store = start();
    store.addOutfit('Everyday');
    store.addOutfit('Combat');
    store.applySet('soldier');
    store.setPiece('shoulders.left', false);
    store.setPart('hair', 'hair.long');
    store.setTint('skin', '#6e4430');
    store.wearOutfit('everyday');
    expect(store.get()).toMatchObject({ outfit: 'everyday', parts: { chest: null, top: 'top.jacket', hair: 'hair.long' }, tints: { skin: '#6e4430' } });
    expect(store.get().piecesOff).toBeUndefined();
    store.wearOutfit('combat');
    expect(store.get()).toMatchObject({ parts: { chest: 'chest.soldier' }, piecesOff: ['shoulders.left'] });
  });

  it('names, replaces and deletes', () => {
    const store = start();
    store.addOutfit(' Beach  day ');
    store.addOutfit('Beach day');
    expect(store.get().outfits!.map((o) => [o.id, o.name])).toEqual([['beach-day', 'Beach day'], ['beach-day-2', 'Beach day']]);
    expect(() => store.addOutfit('  ')).toThrow(/name/);
    store.renameOutfit('beach-day-2', 'Pool');
    store.setPart('top', 'top.tee');
    store.replaceOutfit('beach-day');
    expect(store.get()).toMatchObject({ outfit: 'beach-day' });
    expect(store.get().outfits!.map((o) => o.parts.top)).toEqual(['top.tee', 'top.tee']);
    store.removeOutfit('beach-day');
    expect(store.get().outfit).toBeUndefined();
    expect(store.get().parts.top).toBe('top.tee');
    store.removeOutfit('beach-day-2');
    expect('outfits' in store.get()).toBe(false);
  });

  it('survives Randomize and Reset', () => {
    const store = start();
    store.addOutfit('Combat');
    store.applySet('soldier');
    const saved = store.get().outfits;
    store.randomize(4);
    expect(store.get().outfit).toBeUndefined();
    store.wearOutfit('combat');
    store.reset();
    expect(store.get().outfits).toEqual(saved);
    expect(store.get().outfit).toBeUndefined();
  });

  it('round-trips, and repairs what it cannot read', () => {
    const store = start();
    store.addOutfit('Combat');
    store.applySet('soldier');
    store.setPose('sit');
    const { character, warnings, integrity } = importCharacter(serializeCharacter(store.get()), registry, { poses: PLACEHOLDER_POSES });
    expect([warnings, integrity]).toEqual([[], 'ok']);
    expect(character).toMatchObject({ outfits: store.get().outfits, outfit: 'combat', pose: 'sit' });

    const bad = importCharacter({
      ...createCharacter(registry), pose: 'moonwalk', outfit: 'gone',
      outfits: [{ id: 'a', name: 'Old', parts: { outfit: 'outfit.unknown', top: 'top.nope', hat: 'hat.cap' }, tints: {} }, 7],
    }, registry, { poses: PLACEHOLDER_POSES });
    expect(bad.character.outfits).toHaveLength(1);
    expect(bad.character.outfits![0]!.parts).toMatchObject({ hat: 'hat.cap', top: 'top.jacket' });
    expect(bad.character.pose).toBeUndefined();
    expect(bad.character.outfit).toBeUndefined();
    expect(bad.warnings.some((w) => w.startsWith('Outfit "Old":'))).toBe(true);
    expect(wearOutfit(registry, bad.character, 'a').parts.hat).toBe('hat.cap');
  });
});

describe('locks', () => {
  it('keeps what is locked, whatever the roll', () => {
    const store = start();
    store.setPart('hair', 'hair.afro');
    store.setTint('hair', '#123456');
    const before = store.get();
    const locks = new Set<LockId>(['slot:hair', 'tint:hair', 'expression', 'shape', 'shape:body', 'stats', 'personality']);
    const tops = new Set<unknown>();
    for (let seed = 1; seed < 20; seed++) {
      store.randomize(seed, { locks });
      const now = store.get();
      expect(now).toMatchObject({ parts: { hair: 'hair.afro' }, tints: { hair: '#123456' } });
      for (const key of ['face', 'shape', 'stats', 'personality'] as const) expect(now[key]).toEqual(before[key]);
      tops.add(now.parts.top);
    }
    expect(tops.size).toBeGreaterThan(1);
  });

  it('keeps a saved outfit on when all of it is locked', () => {
    const store = start();
    store.addOutfit('Beach');
    const locks = new Set<LockId>([...wardrobeSlots(registry).map((s): LockId => `slot:${s}`), ...wardrobeChannels(registry).map((c): LockId => `tint:${c}`)]);
    store.randomize(3, { locks });
    expect(store.get().outfit).toBe('beach');
  });
});

describe('poses', () => {
  it('are clips that hold or loop', () => {
    for (const { id } of PLACEHOLDER_POSES) expect(HUMANOID_ANIMATIONS[id]?.loop, id).toBe(true);
    expect(new Set(PLACEHOLDER_POSES.map((p) => p.id)).size).toBe(PLACEHOLDER_POSES.length);
    expect(() => start().setPose('moonwalk')).toThrow(/Unknown pose/);
  });
});
