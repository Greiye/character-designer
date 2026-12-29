import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { placeholderRegistry } from '../src/content/placeholder';
import { psxModel, psxPack } from '../src/content/psx';
import { BODY, BODY_SIZE, HAIR, HAIR_SIZE, type Region } from '../src/content/psx/regions';
import { ThreeRenderer } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);

async function build(part?: [slot: string, id: string]) {
  const renderer = new ThreeRenderer(registry, psxPack);
  const character = createCharacter(registry);
  if (part) character.parts[part[0]] = part[1];
  await renderer.render(character);
  const meshes: THREE.SkinnedMesh[] = [];
  renderer.object.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && meshes.push(o as THREE.SkinnedMesh));
  return { renderer, meshes };
}

describe('PSX look', () => {
  it('stays within its triangle budget', () => {
    const { body, hair } = psxModel();
    const triangles = body.triangles + hair.triangles;
    expect(triangles).toBeLessThanOrEqual(1357);
    expect(triangles).toBeGreaterThan(1200);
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
    const { meshes, renderer } = await build();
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
    expect(renderer.springs.count).toBe(psxModel().joints.length);
  });

  it('shows for every body type and hangs anchors on the head', async () => {
    for (const { id } of registry.partsFor('body')) {
      const { meshes, renderer } = await build(['body', id]);
      expect(meshes, id).toHaveLength(2);
      expect(renderer.anchor('crown')!.parent!.name).toBe('head');
      expect(renderer.playing).toBe('idle');
    }
  });
});
