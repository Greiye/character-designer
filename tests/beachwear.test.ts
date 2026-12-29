import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, createRng, randomizeCharacter } from '../src/core';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { isFemale } from '../src/content/placeholder/bodies';
import { Figure } from '../src/content/lowpoly/figure';

const registry = new PartRegistry(placeholderRegistry);
const plain = createCharacter(registry);
const beach = registry.parts.filter((p) => p.tags?.includes('beach'));
const sets = registry.sets.filter((s) => s.id.startsWith('beach-'));
const bodies = registry.partsFor('body').map((p) => p.id);
/** How far the clothes reach, from the drawn triangles of a low-poly figure. */
const figure = (parts: Record<string, string | null>) => {
  const f = new Figure(parts.body!, new THREE.MeshBasicMaterial());
  f.update({ ...plain, parts: { body: parts.body!, ...parts } });
  return f.mesh.geometry;
};

describe('beachwear', () => {
  it('comes as whole outfits that use every beach part', () => {
    expect(sets.length).toBeGreaterThanOrEqual(7);
    for (const { id, parts } of sets) for (const slot of ['top', 'bottom', 'shoes']) expect(parts[slot], `${id} ${slot}`).toBeTruthy();
    const worn = new Set(sets.flatMap((s) => Object.values(s.parts)));
    expect(beach.map((p) => p.id).filter((id) => !worn.has(id))).toEqual([]);
  });

  it('is never picked by Randomize', () => {
    const ids = new Set(beach.map((p) => p.id));
    for (let seed = 0; seed < 60; seed++) {
      const { parts } = randomizeCharacter(registry, plain, createRng(seed));
      expect(Object.values(parts).filter((id) => id && ids.has(id)), `seed ${seed}`).toEqual([]);
    }
  });

  it('gives female bodies a swim top under everything that is open, and men a bare chest', () => {
    const count = (body: string, top: string | null) => figure({ body, top }).drawRange.count;
    for (const body of bodies) {
      const female = isFemale({ body });
      expect(count(body, 'top.none') > count(body, null), body).toBe(female);
      const drawn = placeholderPack2D.parts['top.none']!.variants![body]!;
      expect(drawn.some((l) => l.src.includes('path')), body).toBe(female);
      for (const top of ['top.openShirt', 'top.tied']) {
        const tints = placeholderPack2D.parts[top]!.variants![body]!.filter((l) => l.tint === 'outfitSecondary' && l.src.includes('504'));
        expect(tints.length > 0, `${top} ${body}`).toBe(female);
      }
    }
  });
});
