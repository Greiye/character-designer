import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CharacterStore, PartRegistry, applySet, createCharacter, createRng, importCharacter, randomizeCharacter,
  serializeCharacter, setPart, setPiece, validateRegistry, wearsPiece, wearsSet, type CharacterData,
} from '../src/core';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { buildArmor } from '../src/content/humanoid/armor';
import { layers } from '../src/content/lowpoly/clothes';
import { reshapeCm, skinTriangles } from '../src/content/lowpoly/figure';
import { Sculpt } from '../src/content/lowpoly/sculpt';
import { HumanAsset, type GearMeta, type HumanMeta } from '../src/content/stylized/human';
import { middlesOf, shapesOf } from '../src/content/stylized/pack';
import { dress } from '../src/content/stylized/wear';
import { planLayers } from '../src/renderers/layered2d';

const registry = new PartRegistry(placeholderRegistry);
const bare = createCharacter(registry);
const soldier = applySet(registry, bare, 'soldier');
const pieces = registry.parts.flatMap((p) => p.pieces ?? []);
const without = (...ids: string[]): CharacterData => ids.reduce((c, id) => setPiece(registry, c, id, false), soldier);

describe('pieces', () => {
  it('come off and go back on one by one', () => {
    for (const { id, base } of pieces) {
      const off = without(id);
      expect(wearsPiece(registry, off, id), id).toBe(false);
      expect(wearsSet(registry, off, 'soldier'), id).toBe(false);
      if (base) continue;
      for (const other of pieces) if (other.id !== id) expect(wearsPiece(registry, off, other.id), `${id} / ${other.id}`).toBe(true);
      const on = setPiece(registry, off, id, true);
      expect(wearsSet(registry, on, 'soldier'), id).toBe(true);
      expect(on).not.toHaveProperty('piecesOff');
    }
  });

  it('go on alone, or with the base they sit on', () => {
    const knee = setPiece(registry, bare, 'knees.left', true);
    expect(knee.parts.legs).toBe('legs.soldier');
    expect(knee.piecesOff).toEqual(['knees.right']);
    const plate = setPiece(registry, bare, 'chest.front', true);
    expect(wearsPiece(registry, plate, 'chest.vest')).toBe(true);
    expect(wearsPiece(registry, plate, 'chest.back')).toBe(false);
  });

  it('empty the slot with the last piece, or the base', () => {
    for (const off of [without('shoulders.left', 'shoulders.right'), without('shoulders.right', 'chest.vest')]) expect(off.parts[off.parts.chest ? 'shoulders' : 'chest']).toBeNull();
    expect(without('chest.front', 'chest.vest')).not.toHaveProperty('piecesOff');
  });

  it('are all on after picking the part, a set, or Randomize', () => {
    const off = without('knees.left', 'elbows.right');
    expect(setPart(registry, off, 'legs', 'legs.soldier').piecesOff).toEqual(['elbows.right']);
    expect(applySet(registry, off, 'soldier-desert')).not.toHaveProperty('piecesOff');
    expect(randomizeCharacter(registry, off, createRng(3))).not.toHaveProperty('piecesOff');
    const store = new CharacterStore(registry, off);
    store.reset();
    expect(store.get()).not.toHaveProperty('piecesOff');
  });

  it('travel in the file, and older files have them all', () => {
    const off = without('shoulders.left', 'chest.back');
    const back = importCharacter(serializeCharacter(off), registry);
    expect(back.warnings).toEqual([]);
    expect(back.integrity).toBe('ok');
    expect([...back.character.piecesOff!].sort()).toEqual(['chest.back', 'shoulders.left']);
    expect(importCharacter(serializeCharacter(soldier), registry).character).not.toHaveProperty('piecesOff');
    const odd = importCharacter({ ...soldier, piecesOff: ['nope', 7, 'knees.left', 'knees.right', 'knees.left'] }, registry);
    expect(odd.warnings).toHaveLength(2);
    expect(odd.character.parts.legs).toBeNull();
  });

  it('need unique ids and a slot that may be empty', () => {
    const hair = { id: 'hair.x', slot: 'hair', label: 'X', pieces: [{ id: 'knees.left', label: 'L' }] };
    expect(validateRegistry({ ...placeholderRegistry, parts: [...placeholderRegistry.parts, hair] })).toHaveLength(2);
  });
});

/** Middle and count of the corners each look has more of with a piece on than off. */
const lost = (all: number[][], some: number[][]) => {
  const left = new Set(some.map((p) => p.map((v) => v.toFixed(3)).join()));
  return all.filter((p) => !left.has(p.map((v) => v.toFixed(3)).join()));
};

describe('leaving a piece off', () => {
  const armor = (c: CharacterData) => {
    const s = new Sculpt();
    for (const slot of ['chest', 'shoulders', 'arms', 'belt', 'legs', 'back']) {
      if (c.parts[slot]) buildArmor(c.parts[slot]!, { positions: skinTriangles(), reshape: reshapeCm('body.average'), lift: layers(c.parts) }, s, c);
    }
    return Array.from({ length: s.corners }, (_, i) => [...s.position.slice(i * 3, i * 3 + 3)]);
  };

  it('takes it off its own side in low poly', () => {
    const all = armor(soldier);
    for (const { id } of pieces) {
      const gone = lost(all, armor(without(id)));
      expect(gone.length, id).toBeGreaterThan(0);
      const side = /left$/.test(id) ? 1 : /right$/.test(id) ? -1 : 0;
      if (side) for (const p of gone) expect(p[0]! * side, id).toBeGreaterThan(0);
    }
  }, 30_000);

  const file = (name: string) => readFileSync(new URL(`../public/stylized/${name}`, import.meta.url));
  const buffer = (name: string) => {
    const bin = file(name);
    return bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
  };
  const human = new HumanAsset(JSON.parse(file('body.json').toString()) as HumanMeta, buffer('body.bin'), { meta: JSON.parse(file('gear.json').toString()) as GearMeta, buffer: buffer('gear.bin') }, { meta: JSON.parse(file('wardrobe.json').toString()) as GearMeta, buffer: buffer('wardrobe.bin') });
  const [px, sy, sz] = [human.floats('pos.average'), human.floats('spot.y'), human.floats('spot.z')];
  /** Middles of the shapes of a garment that are worn. */
  const shapes = (c: CharacterData, name: string) => {
    const { garments, kept } = dress(c.parts, c.piecesOff);
    if (!garments.includes(name)) return [];
    const ref = human.raw(`g.${name}.ref`);
    const spots = Array.from({ length: ref.length / 4 }, (_, i) => ({ x: px[ref[i * 4]! * 3]!, y: sy[ref[i * 4]!]!, z: sz[ref[i * 4]!]!, along: -1 }));
    return [...middlesOf(shapesOf(human.raw(`g.${name}.idx`), spots.length), spots).values()].filter((m) => kept[name]?.(m) ?? true);
  };

  it('takes half of a pair in the stylized look', () => {
    for (const [pair, names] of Object.entries({ shoulders: ['caps'], elbows: ['elbow', 'armStrap0'], forearms: ['guard', 'screen', 'armStrap1', 'armStrap2'], knees: ['knee', 'kneeStrap0', 'kneeStrap1'], 'belt.pouches': ['pouch', 'pouchFlap'] })) {
      for (const name of names) {
        const all = shapes(soldier, name);
        const right = shapes(without(`${pair}.left`), name);
        const left = shapes(without(`${pair}.right`), name);
        expect(right.length, name).toBe(all.length / 2);
        expect(left.length, name).toBe(all.length / 2);
        expect(right.every((m) => m.x < 0) && left.every((m) => m.x > 0), name).toBe(true);
        if (pair !== 'belt.pouches') expect(shapes(without(`${pair}.left`, `${pair}.right`), name)).toEqual([]);
      }
    }
  });

  it('splits the plates of the chest in the stylized look', () => {
    expect(shapes(soldier, 'breast')).toHaveLength(15);
    expect(shapes(without('chest.belly'), 'breast')).toHaveLength(6);
    expect(shapes(without('chest.front'), 'breast')).toHaveLength(9);
    expect(dress(without('chest.front', 'chest.belly').parts, ['chest.front', 'chest.belly']).garments).not.toContain('breast');
    expect(dress(soldier.parts, ['chest.back']).garments).not.toContain('backplate');
  });

  it('frees the clothes under it, on that side only', () => {
    const { press } = dress(soldier.parts, ['knees.left', 'shoulders.right']);
    const knee = { y: 0.52, z: 0, along: -1 };
    expect([press({ ...knee, x: 0.1 }), press({ ...knee, x: -0.1 })]).toEqual([0, 1]);
    const shoulder = { y: 1.4, z: 0, along: 0.05 };
    expect([press({ ...shoulder, x: 0.2 }), press({ ...shoulder, x: -0.2 })]).toEqual([1, 0]);
  });

  it('keeps the old plate suit where nothing covers it', () => {
    const c = setPiece(registry, setPart(registry, bare, 'top', 'top.padded'), 'shoulders.left', true);
    expect(shapes(c, 'paul0').length).toBeGreaterThan(0);
    expect(shapes(c, 'paul0').every((m) => m.x < 0)).toBe(true);
  });

  it('takes its layer out of the 2D picture', () => {
    const count = (c: CharacterData) => planLayers(registry, placeholderPack2D, c).length;
    for (const id of ['shoulders.left', 'shoulders.right', 'chest.front', 'chest.belly', 'belt.pouches.left', 'belt.pouches.right']) expect(count(without(id)), id).toBe(count(soldier) - 1);
  });
});
