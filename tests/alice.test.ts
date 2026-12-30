// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, createCharacter, createFromPreset, createRng, randomizeCharacter } from '../src/core';
import { ALICE, ALICE_PARTS, SCHOOL, SCHOOL_TINTS } from '../src/content/alice/character';
import { Figure } from '../src/content/lowpoly/figure';
import { placeholderRegistry } from '../src/content/placeholder';
import { PSX_CLOTHES, PSX_HAIR, psxModel } from '../src/content/psx';

const registry = new PartRegistry(placeholderRegistry);
const { character } = createFromPreset(registry, ALICE);
const lowpoly = (parts = character.parts) => {
  const figure = new Figure(parts.body!, new THREE.MeshBasicMaterial());
  figure.update({ ...character, parts });
  return figure.mesh.geometry.drawRange.count / 3;
};
const psx = (parts = character.parts) => {
  const { body, hair } = psxModel(parts);
  return body.triangles + hair.triangles;
};

describe('Alice', () => {
  it('tags the parts under CC BY-SA, and Randomize never picks them', () => {
    const ids = ALICE_PARTS.map((p) => p.id);
    expect(registry.parts.filter((p) => p.tags?.includes('cc-by-sa')).map((p) => p.id).sort()).toEqual([...ids].sort());
    const plain = createCharacter(registry);
    for (let seed = 0; seed < 60; seed++) {
      for (const id of Object.values(randomizeCharacter(registry, plain, createRng(seed)).parts)) expect(ids).not.toContain(id);
    }
  });

  it('is drawn from her own parts in PSX, and fits both budgets', () => {
    for (const id of ['top.cardigan', 'bottom.pleated', 'shoes.loafers']) expect(PSX_CLOTHES).toContain(id);
    expect(PSX_HAIR).toContain('hair.sidetails');
    expect(psx()).toBeLessThanOrEqual(1357);
    expect(lowpoly()).toBeLessThan(11000);
  });

  it('swaps each of her parts for the usual one, on both kinds of body', () => {
    for (const body of ['body.female-slim', 'body.average']) {
      for (const { slot, standIn } of ALICE_PARTS.filter((p) => p.id !== 'eyes.anime')) {
        const [hers, usual] = [{ ...character.parts, body }, { ...character.parts, body, [slot]: standIn! }];
        expect(lowpoly(hers), `${body} ${slot}`).not.toBe(lowpoly(usual));
        for (const parts of [hers, usual]) expect(psx(parts)).toBeLessThanOrEqual(1357);
      }
    }
  });

  it('hides the bow under a scarf', () => {
    const scarf = { ...character.parts, neck: 'acc.scarf' };
    const bow = (parts: typeof scarf) => lowpoly(parts) - lowpoly({ ...parts, top: 'top.sweater' });
    expect(bow(scarf)).toBeLessThan(bow({ ...scarf, neck: null as never }));
  });

  it('puts the uniform on anyone in one tap', () => {
    const store = new CharacterStore(registry);
    store.applySet('school');
    expect(store.get().parts).toMatchObject(SCHOOL);
    expect(store.get().tints).toMatchObject(SCHOOL_TINTS);
  });
});
