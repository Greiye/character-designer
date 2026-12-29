import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { Figure } from '../src/content/lowpoly/figure';
import { WORN_PARTS, dress } from '../src/content/stylized/wear';
import type { GearMeta } from '../src/content/stylized/human';

const registry = new PartRegistry(placeholderRegistry);
const plain = createCharacter(registry);
const SETS = ['dress-summer', 'dress-midi', 'dress-gown', 'suit', 'suit-skirt', 'tuxedo'];
const TOPS = ['top.camisole', 'top.halter', 'top.suit', 'top.tuxedo'];
const BOTTOMS = ['bottom.dress', 'bottom.fullSkirt', 'bottom.pencil', 'bottom.gown'];
const sets = registry.sets.filter((s) => SETS.includes(s.id));
const wardrobe = JSON.parse(readFileSync(`${process.cwd()}/public/stylized/wardrobe.json`).toString()) as GearMeta;
const HIPS = 0.923;

describe('dresses and suits', () => {
  it('come as whole outfits that use every new part', () => {
    expect(sets.map((s) => s.id).sort()).toEqual([...SETS].sort());
    const worn = new Set(sets.flatMap((s) => Object.values(s.parts)));
    for (const id of [...TOPS, ...BOTTOMS]) expect(worn.has(id), id).toBe(true);
  });

  it('make a dress of a top and a skirt in one color', () => {
    for (const { id, tints } of sets.filter((s) => s.id.startsWith('dress-'))) expect(tints!.outfitPrimary, id).toBe(tints!.pants);
  });

  it('have a stylized garment for each sex', () => {
    const names = new Set(Object.keys(wardrobe.parts).map((id) => id.slice(2, -2)));
    for (const name of names) for (const sex of ['m', 'f']) expect(wardrobe.parts[`g.${name}.${sex}`]?.tris, `${name} ${sex}`).toBeGreaterThan(0);
    for (const id of [...TOPS, ...BOTTOMS]) {
      expect(WORN_PARTS).toContain(id);
      const { garments } = dress({ body: 'body.average', [id.split('.')[0]!]: id });
      expect(garments.some((g) => names.has(g)), id).toBe(true);
    }
  });

  it('tuck other tops into a skirt, and leave nothing under a buttoned jacket', () => {
    const spot = (y: number) => ({ x: 0, y, z: 0.1, along: -1 });
    for (const bottom of ['bottom.fullSkirt', 'bottom.pencil', 'bottom.gown']) {
      const { seen } = dress({ body: 'body.female', top: 'top.tee', bottom });
      expect([seen.tee!(spot(HIPS - 0.05)), seen.tee!(spot(HIPS + 0.2))], bottom).toEqual([false, true]);
    }
    for (const top of ['top.suit', 'top.tuxedo']) {
      const { seen, lined } = dress({ body: 'body.average', top, bottom: 'bottom.dress' });
      expect([seen.suitPants!(spot(1.06)), seen.suitPants!(spot(0.6))], top).toEqual([false, true]);
      expect(lined).toContain('suitPants');
    }
  });

  it('add their own shapes in low poly', () => {
    const extra = (bottom: string) => {
      const f = new Figure('body.female', new THREE.MeshBasicMaterial());
      const count = (parts: Record<string, string | null>) => {
        f.update({ ...plain, parts: { body: 'body.female', ...parts } });
        return f.mesh.geometry.drawRange.count;
      };
      return count({ bottom }) - count({ bottom: null });
    };
    for (const id of BOTTOMS) expect(extra(id), id).toBeGreaterThan(0);
  });

  it('are drawn for every body in 2D, with a picture for each option', () => {
    for (const id of TOPS) for (const body of registry.partsFor('body')) expect(placeholderPack2D.parts[id]!.variants![body.id]?.length, `${id} ${body.id}`).toBeGreaterThan(0);
  });
});
