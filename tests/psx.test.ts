import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, createFromPreset } from '../src/core';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { PLACEHOLDER_CHARACTERS, placeholderRegistry } from '../src/content/placeholder';
import { PSX_CLOTHES, PSX_HAIR, psxModel, psxPack } from '../src/content/psx';
import { BODY, BODY_SIZE, HAIR, HAIR_SIZE, type Region } from '../src/content/psx/regions';
import { ThreeRenderer } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);

const LOOKS: Record<string, string | null>[] = [
  { body: 'body.female', hair: 'hair.swept', top: 'top.robe', bottom: 'bottom.fitted', shoes: 'shoes.boots', gloves: 'gloves.fingerless', neck: 'acc.scarf' },
  { body: 'body.female', hair: 'hair.twintails', top: 'top.tee', bottom: 'bottom.robe', neck: null },
  { body: 'body.average', hair: 'hair.spiky', top: 'top.padded', bottom: 'bottom.cargo', gloves: 'gloves.full', neck: null },
  { body: 'body.broad', hair: 'hair.long', top: 'top.jacket', bottom: 'bottom.shorts', neck: null },
  { body: 'body.slim', hair: null, top: 'top.field', bottom: 'bottom.pants', neck: null },
  { body: 'body.female', hair: 'hair.long', top: 'top.bikini', bottom: 'bottom.sarong', shoes: 'shoes.sandals', neck: null },
  { body: 'body.average', hair: null, top: 'top.none', bottom: 'bottom.trunks', shoes: 'shoes.barefoot', neck: null },
  { body: 'body.female', hair: null, top: 'top.sweater', bottom: 'bottom.skirt', shoes: 'shoes.boots', neck: null },
  { body: 'body.average', race: 'race.fiendkin', hair: 'hair.halfup', top: 'top.vest', bottom: 'bottom.patched', shoes: 'shoes.leather', chest: 'chest.apron', neck: null },
  { body: 'body.female', race: 'race.elf', hair: 'hair.halfup', top: 'top.vest', bottom: 'bottom.robe', shoes: 'shoes.leather', chest: 'chest.apron', neck: null },
];

async function build(parts: Record<string, string | null> = {}) {
  const renderer = new ThreeRenderer(registry, psxPack);
  const character = createCharacter(registry);
  Object.assign(character.parts, parts);
  await renderer.render(character);
  const meshes: THREE.SkinnedMesh[] = [];
  renderer.object.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && meshes.push(o as THREE.SkinnedMesh));
  return { renderer, meshes };
}

describe('PSX look', () => {
  /** Every combination that changes the shapes: null and each part of these slots. */
  const outfits = (body: string) =>
    ['top', 'bottom', 'shoes', 'gloves', 'neck'].reduce<Record<string, string | null>[]>(
      (all, slot) => all.flatMap((parts) => [null, ...registry.partsFor(slot).map((p) => p.id)].map((id) => ({ ...parts, [slot]: id }))),
      [{ body }],
    );

  it.each(['body.female', 'body.average'])('stays within its triangle budget in every outfit: %s', (body) => {
    const count = (parts: Record<string, string | null>) => {
      const { body: skin, hair } = psxModel(parts);
      return skin.triangles + hair.triangles;
    };
    // Hair adds the same to every outfit, so each needs counting only once.
    const bald = outfits(body).map(count);
    const styles = [null, ...registry.partsFor('hair').map((p) => p.id)];
    const hair = styles.map((id) => count({ body, hair: id }) - count({ body }));
    const dressed = { body, top: 'top.robe', bottom: 'bottom.sarong', shoes: 'shoes.boots', gloves: 'gloves.full', neck: 'acc.scarf' };
    expect(styles.map((id) => count({ ...dressed, hair: id }) - count(dressed))).toEqual(hair);
    expect(Math.max(...bald) + Math.max(...hair), body).toBeLessThanOrEqual(1357);
    expect(Math.min(...bald) + Math.min(...hair), body).toBeGreaterThan(900);
  }, 120_000);

  it('keeps the horned villager within the budget too, horns and apron included', () => {
    const { parts } = createFromPreset(registry, PLACEHOLDER_CHARACTERS.find((c) => c.id === 'kazka')!).character;
    const count = (change: Record<string, string | null> = {}) => {
      const { body, hair } = psxModel({ ...parts, ...change });
      return body.triangles + hair.triangles;
    };
    expect(parts).toMatchObject({ race: 'race.fiendkin', chest: 'chest.apron', hair: 'hair.halfup' });
    expect(count()).toBeLessThanOrEqual(1357);
    // On top of an outfit from the budget above, both stay this small.
    const [apron, horns] = [count() - count({ chest: null }), count() - count({ race: 'race.human' })];
    expect(apron).toBeGreaterThan(0);
    expect(horns).toBeGreaterThan(0);
    expect(apron + horns).toBeLessThanOrEqual(140);
  });

  it('gives pointed ears to the races that have them', () => {
    const wide = (race: string) => psxModel({ body: 'body.average', race }).body.geometry([...HUMANOID_BONES]).getAttribute('position').array;
    expect(wide('race.elf')).not.toEqual(wide('race.human'));
    expect(wide('race.dwarf')).toEqual(wide('race.human'));
  });

  it('has a shape for every hairstyle and garment, or for its stand-in', () => {
    for (const slot of ['hair', 'top', 'bottom', 'shoes']) {
      const known = [...PSX_HAIR, ...PSX_CLOTHES];
      for (const { id, standIn } of registry.partsFor(slot)) expect(known).toContain(known.includes(id) ? id : (standIn ?? id));
    }
  });

  it('packs the painted regions without overlaps', () => {
    for (const [regions, size] of [[BODY, BODY_SIZE], [HAIR, HAIR_SIZE]] as const) {
      const all = Object.values(regions) as Region[];
      for (const [i, [x, y, w, h]] of all.entries()) {
        expect(x + w).toBeLessThanOrEqual(size);
        expect(y + h).toBeLessThanOrEqual(size);
        for (const [x2, y2, w2, h2] of all.slice(i + 1)) expect(x < x2 + w2 && x2 < x + w && y < y2 + h2 && y2 < y + h).toBe(false);
      }
    }
  });

  it('is two meshes on one Humanoid skeleton, with whole weights and clean texture coordinates', async () => {
    for (const parts of LOOKS) {
      const { meshes, renderer } = await build(parts);
      expect(meshes).toHaveLength(2);
      expect(meshes[0]!.skeleton).toBe(meshes[1]!.skeleton);
      const bones = meshes[0]!.skeleton.bones.map((b) => b.name);
      expect(bones.slice(0, HUMANOID_BONES.length)).toEqual([...HUMANOID_BONES]);
      for (const { geometry } of meshes) {
        const weight = geometry.getAttribute('skinWeight');
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < weight.count; i++) {
          expect(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i)).toBeCloseTo(1, 4);
          for (const v of [uv.getX(i), uv.getY(i)]) expect(v >= 0 && v <= 1).toBe(true);
        }
        expect([...geometry.getAttribute('position').array, ...geometry.getAttribute('normal').array].every(Number.isFinite)).toBe(true);
      }
      expect(renderer.springs.count).toBe(psxModel(parts).joints.length);
    }
  });

  it('shows for every body type and hangs anchors on the head', async () => {
    for (const { id } of registry.partsFor('body')) {
      const { meshes, renderer } = await build({ body: id });
      expect(meshes, id).toHaveLength(2);
      expect(renderer.anchor('crown')!.parent!.name).toBe('head');
      expect(renderer.playing).toBe('idle');
    }
  });
});
