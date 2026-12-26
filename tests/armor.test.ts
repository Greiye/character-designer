// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, applySet, createCharacter, importCharacter, type CharacterData } from '../src/core';
import { HUMANOID_ARMOR } from '../src/content/humanoid/armor';
import { placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import type { BuildContext } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const soldier = applySet(registry, createCharacter(registry), 'soldier');
const bodies = registry.partsFor('body').map((p) => p.id);

function build(id: string, character: CharacterData): THREE.Object3D {
  const binding = placeholderPackThree.parts[id]!;
  if (binding.kind !== 'procedural') throw new Error(id);
  const ctx: BuildContext = {
    character,
    faceMaterial: () => new THREE.MeshBasicMaterial(),
    textureMaterial: () => new THREE.MeshBasicMaterial(),
    material: () => new THREE.MeshBasicMaterial(),
  };
  return binding.build(ctx);
}

function meshes(object: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  object.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
}
const triangles = (object: THREE.Object3D) =>
  meshes(object).reduce((n, { geometry: g }) => n + (g.index?.count ?? g.getAttribute('position').count) / 3, 0);
const wearing = (body: string, parts: CharacterData['parts'] = {}) => ({ ...soldier, parts: { ...soldier.parts, body, ...parts } });

describe('armor', () => {
  it.each(bodies)('fits every piece on %s, weighted to its bones', (body) => {
    for (const id of HUMANOID_ARMOR) {
      const pieces = meshes(build(id, wearing(body)));
      expect(pieces.length, id).toBeGreaterThan(0);
      for (const piece of pieces) {
        const bones = piece.userData.wornBones as string[];
        const { position, skinIndex, skinWeight } = piece.geometry.attributes as Record<string, THREE.BufferAttribute>;
        for (let i = 0; i < position!.count; i++) {
          const p = [position!.getX(i), position!.getY(i), position!.getZ(i)];
          expect(p.every((v) => Number.isFinite(v) && Math.abs(v) < 2), id).toBe(true);
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            const weight = skinWeight!.getComponent(i, k);
            sum += weight;
            if (weight) expect(bones[skinIndex!.getComponent(i, k)], id).toBeDefined();
          }
          expect(sum, id).toBeCloseTo(1, 4);
        }
      }
    }
  });

  it('is the same on the left and the right', () => {
    for (const id of ['shoulders.soldier', 'arms.soldier', 'legs.soldier']) {
      const box = new THREE.Box3();
      for (const { geometry } of meshes(build(id, soldier))) box.union(new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute));
      expect(box.min.x, id).toBeCloseTo(-box.max.x, 4);
    }
  });

  it('keeps a full set low-poly on every body', () => {
    for (const body of bodies) {
      const worn = wearing(body);
      const total = [...HUMANOID_ARMOR, 'hat.helmet'].reduce((n, id) => n + triangles(build(id, worn)), 0);
      expect(total, body).toBeLessThan(1900);
    }
    expect(triangles(build('hat.helmet', soldier))).toBeLessThanOrEqual(200);
  });

  it('holds the soft bones under a chest plate, and frees them when it comes off', () => {
    const root = build('body.female', soldier);
    const bust = root.getObjectByName('leftBust')!.userData.spring as { maxAngle: number };
    const free = bust.maxAngle;
    expect(free).toBeGreaterThan(0);
    const wear = (chest: string | null) => placeholderPackThree.update!(root, wearing('body.female', { chest }), { expression: null, mouth: null, blink: 0 });
    wear('chest.soldier');
    expect(bust.maxAngle).toBe(0);
    wear(null);
    expect(bust.maxAngle).toBe(free);
  });
});

describe('saves from before clothes had their own slots', () => {
  const old = (parts: Record<string, string | null>) => {
    const { parts: now, ...rest } = createCharacter(registry);
    return importCharacter({ ...rest, parts: { body: now.body, hair: 'hair.bob', ...parts } }, registry);
  };

  it('keep what they wore', () => {
    const { character, warnings } = old({ outfit: 'outfit.robe' });
    expect(warnings).toEqual([]);
    expect(character.parts).toMatchObject({ top: 'top.robe', bottom: 'bottom.robe', shoes: 'shoes.basic', gloves: null, chest: null, hair: 'hair.bob' });
    expect(character.parts).not.toHaveProperty('outfit');
    for (const id of ['tee', 'jacket', 'armor']) expect(old({ outfit: `outfit.${id}` }).warnings, id).toEqual([]);
    expect(old({ outfit: 'outfit.armor' }).character.parts.top).toBe('top.padded');
  });

  it('let slots named in the file win', () => {
    expect(old({ outfit: 'outfit.robe', shoes: 'shoes.boots' }).character.parts).toMatchObject({ top: 'top.robe', shoes: 'shoes.boots' });
  });
});
