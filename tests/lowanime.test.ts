import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter, createFromPreset } from '../src/core';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { PLACEHOLDER_CHARACTERS, placeholderRegistry } from '../src/content/placeholder';
import { DOLL_HAIR, WORN_BUDGET, dollModel, lowAnimePack, slimReady } from '../src/content/lowanime';
import { PSX_WORN } from '../src/content/psx/worn';
import { ThreeRenderer } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
type Parts = Record<string, string | null>;

async function build(parts: Parts = {}) {
  const renderer = new ThreeRenderer(registry, lowAnimePack);
  const character = createCharacter(registry);
  Object.assign(character.parts, parts);
  await renderer.render(character);
  const meshes: THREE.SkinnedMesh[] = [];
  renderer.object.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && o.userData.pick !== false && meshes.push(o as THREE.SkinnedMesh));
  return { renderer, meshes };
}
const count = (parts: Parts) => {
  const { body, hair } = dollModel(parts);
  return body.triangles + hair.triangles;
};
const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;

describe('low-poly anime look', () => {
  beforeAll(() => slimReady);

  // The ultra low poly standard: 2,000 triangles, 2,500 with armor, a long coat or long hair.
  const ALL = 2500;
  const BOTH = ['body.female', 'body.average'];
  const LONG_HAIR = ['hair.long', 'hair.sidetails', 'hair.twintails', 'hair.swept'];
  const LONG_COAT = ['top.coat', 'top.laced'];

  it('keeps every plain outfit within 2,000 triangles and long ones within 2,500', () => {
    for (const body of BOTH) {
      for (const top of registry.partsFor('top'))
        for (const bottom of registry.partsFor('bottom')) {
          const outfit = { body, top: top.id, bottom: bottom.id };
          const label = `${body} ${top.id} ${bottom.id}`;
          expect(count({ ...outfit, hair: 'hair.bob' }), label).toBeLessThanOrEqual(LONG_COAT.includes(top.id) ? ALL : 2000);
          expect(count({ ...outfit, hair: 'hair.sidetails', chest: 'chest.apron', neck: 'acc.scarf' }), label).toBeLessThanOrEqual(ALL);
        }
      for (const hair of DOLL_HAIR) expect(count({ body, hair, top: 'top.tee', bottom: 'bottom.denim' }), hair).toBeLessThanOrEqual(LONG_HAIR.includes(hair) ? ALL : 2000);
    }
  }, 60_000);

  it('keeps full armor within 2,500 triangles', async () => {
    const most: Parts = {};
    for (const slot of ['chest', 'shoulders', 'arms', 'belt', 'legs', 'back']) {
      let top = 0;
      for (const { id } of registry.partsFor(slot).filter((p) => p.id !== 'chest.apron')) {
        const n = triangles((await build({ [slot]: id })).meshes[2]!);
        if (n > top) [top, most[slot]] = [n, id];
      }
    }
    for (const body of BOTH) {
      const outfits: Parts[] = [{ hair: 'hair.bob', top: 'top.jacket' }, { hair: 'hair.sidetails', top: 'top.coat', hat: 'hat.helmet', mask: 'mask.respirator', neck: 'acc.scarf' }];
      for (const over of outfits) {
        const { meshes } = await build({ body, bottom: 'bottom.pants', ...most, ...over });
        expect(meshes.reduce((n, mesh) => n + triangles(mesh), 0), JSON.stringify({ ...most, ...over })).toBeLessThanOrEqual(ALL);
      }
    }
  }, 60_000);

  it('is unlit, in hard pixels and without an outline', async () => {
    const { meshes } = await build({ chest: 'chest.soldier' });
    expect(meshes).toHaveLength(3);
    for (const mesh of meshes) {
      const material = mesh.material as THREE.MeshBasicMaterial;
      expect(material.isMeshBasicMaterial).toBe(true);
      expect(material.userData.unlit).toBe(true);
      if (!material.map) continue;
      expect(material.map.magFilter).toBe(THREE.NearestFilter);
      expect(material.map.minFilter).toBe(THREE.NearestMipmapLinearFilter);
    }
  });

  it('has a shape for every hairstyle, or for its stand-in', () => {
    for (const { id, standIn } of registry.partsFor('hair')) expect(DOLL_HAIR).toContain(DOLL_HAIR.includes(id) ? id : (standIn ?? id));
  });

  it('is skinned to the Humanoid skeleton with whole weights and clean texture coordinates', async () => {
    const looks: Parts[] = [
      ...DOLL_HAIR.map((hair) => ({ hair })),
      ...registry.partsFor('body').map((p) => ({ body: p.id })),
      ...registry.partsFor('top').map((p) => ({ top: p.id })),
      ...registry.partsFor('bottom').map((p) => ({ bottom: p.id })),
      ...registry.partsFor('shoes').map((p) => ({ shoes: p.id })),
    ];
    for (const parts of looks) {
      const { meshes } = await build(parts);
      const label = JSON.stringify(parts);
      expect(meshes, label).toHaveLength(2);
      expect(meshes[0]!.skeleton.bones.slice(0, HUMANOID_BONES.length).map((b) => b.name)).toEqual([...HUMANOID_BONES]);
      for (const { geometry } of meshes) {
        const [weight, uv] = [geometry.getAttribute('skinWeight'), geometry.getAttribute('uv')];
        let bad = 0;
        for (let i = 0; i < weight.count; i++) {
          if (Math.abs(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i) - 1) > 1e-4) bad++;
          if ([uv.getX(i), uv.getY(i)].some((v) => !(v >= 0 && v <= 1))) bad++;
        }
        expect(bad, label).toBe(0);
        expect(Array.from(geometry.getAttribute('position').array).every(Number.isFinite), label).toBe(true);
      }
    }
  }, 60_000);

  it('wears every solid piece, slimmed down', async () => {
    for (const slot of ['hat', 'glasses', 'earrings', 'chest', 'shoulders', 'arms', 'belt', 'legs', 'back'])
      for (const { id } of registry.partsFor(slot).filter((p) => p.id !== 'chest.apron')) {
        expect(PSX_WORN, id).toContain(id);
        const { meshes } = await build({ [slot]: id });
        expect(meshes, id).toHaveLength(3);
        expect(triangles(meshes[2]!), id).toBeGreaterThan(3);
        expect(triangles(meshes[2]!), id).toBeLessThanOrEqual(WORN_BUDGET);
      }
  }, 60_000);

  it('shows every built-in character', async () => {
    for (const preset of PLACEHOLDER_CHARACTERS) {
      const { meshes } = await build(createFromPreset(registry, preset).character.parts);
      expect(meshes.length, preset.id).toBeGreaterThanOrEqual(2);
    }
  });
});
