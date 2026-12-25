// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, createCharacter } from '../src/core';
import { placeholderRegistry } from '../src/content/placeholder';
import { DRAWING_NAMES, drawnTexture, strandInk, strandTexture } from '../src/content/placeholder/drawn';
import { placeholderPackThree } from '../src/content/placeholder/three';
import type { BuildContext, MaterialOptions } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);

function build(id: string, hat: string | null = null) {
  const binding = placeholderPackThree.parts[id]!;
  if (binding.kind !== 'procedural') throw new Error(id);
  const materials: MaterialOptions[] = [];
  const character = createCharacter(registry);
  character.parts.hat = hat;
  const ctx: BuildContext = {
    character,
    faceMaterial: () => new THREE.MeshBasicMaterial(),
    textureMaterial: () => new THREE.MeshBasicMaterial(),
    material: (_channel, options = {}) => {
      materials.push(options);
      return new THREE.MeshBasicMaterial();
    },
  };
  let triangles = 0;
  let joints = 0;
  binding.build(ctx).traverse((o) => {
    const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (geometry) triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    if (o.userData.spring) joints++;
  });
  return { triangles, joints, materials };
}

describe('drawn hair and accessories', () => {
  it.each(registry.partsFor('hair').map((p) => p.id))('%s stays within the hair budget', (id) => {
    const { triangles, joints, materials } = build(id);
    expect(triangles).toBeLessThanOrEqual(150);
    expect(joints).toBeGreaterThan(0);
    expect(joints).toBeLessThanOrEqual(20);
    // Everything is drawn, and strips share materials.
    expect(materials.every((m) => m.unlit && m.map)).toBe(true);
    expect(materials.length).toBeLessThanOrEqual(4);
  });

  const accessories = ['hat', 'glasses', 'earrings', 'neck'].flatMap((slot) => registry.partsFor(slot).map((p) => p.id)).filter((id) => id !== 'hat.helmet'); // armor: tests/armor.test.ts
  it.each(accessories)('%s stays within the accessory budget', (id) => {
    const { triangles, joints, materials } = build(id);
    expect(triangles).toBeLessThanOrEqual(80);
    expect(joints).toBeLessThanOrEqual(2);
    expect(materials.every((m) => m.unlit && m.map)).toBe(true);
  });

  it('tucks hair in under hats', () => {
    expect(placeholderPackThree.parts['hair.spiky']!.variantsBy).toBe('hat');
    expect(build('hair.spiky', 'hat.beanie').joints).toBeLessThan(build('hair.spiky').joints);
    expect(build('hair.spiky', 'acc.headband').joints).toBe(build('hair.spiky').joints);
  });

  it('draws visible, cut-out pictures and shares them', () => {
    for (const texture of [strandTexture('crown'), strandTexture('lock'), ...DRAWING_NAMES.map(drawnTexture)]) {
      const data = texture.image.data as Uint8Array;
      const alphas = new Set<number>();
      for (let i = 3; i < data.length; i += 4) alphas.add(data[i]!);
      expect(alphas.has(255)).toBe(true);
      expect([...alphas].every((a) => a === 0 || a === 255)).toBe(true);
    }
    expect(strandTexture('lock')).toBe(strandTexture('lock'));
    // Locks end in points; the crown runs to its edge.
    expect(strandInk('lock')(0.05, 0.99)).toBeNull();
    expect(strandInk('crown')(0.5, 0.99)).not.toBeNull();
  });
});
