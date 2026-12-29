// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter } from '../src/core';
import { PLACEHOLDER_CANVAS, placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { planIcon, planLayers } from '../src/renderers/layered2d';

const registry = new PartRegistry(placeholderRegistry);

function decodeSvg(src: string): string {
  const prefix = 'data:image/svg+xml;charset=utf-8,';
  expect(src.startsWith(prefix)).toBe(true);
  return decodeURIComponent(src.slice(prefix.length));
}

describe('placeholder content', () => {
  it('covers every registry part in both packs', () => {
    expect(checkCoverage(registry, placeholderPack2D)).toEqual({ missing: [], unknown: [] });
    expect(checkCoverage(registry, placeholderPackThree)).toEqual({ missing: [], unknown: [] });
  });

  it('only uses tint channels the registry defines', () => {
    for (const asset of Object.values(placeholderPack2D.parts)) {
      const layers = [...asset.layers, ...(asset.icon ?? []), ...Object.values(asset.variants ?? {}).flat()];
      for (const layer of layers) {
        if (layer.tint) expect(registry.channel(layer.tint), layer.tint).toBeDefined();
      }
    }
  });

  it('draws every 2D layer as well-formed SVG at the canvas size', () => {
    const parser = new DOMParser();
    for (const [id, asset] of Object.entries(placeholderPack2D.parts)) {
      const layers = [...asset.layers, ...(asset.icon ?? []), ...Object.values(asset.variants ?? {}).flat()];
      for (const layer of layers) {
        const doc = parser.parseFromString(decodeSvg(layer.src), 'image/svg+xml');
        expect(doc.getElementsByTagName('parsererror').length, id).toBe(0);
        const root = doc.documentElement;
        expect(root.getAttribute('width')).toBe(String(PLACEHOLDER_CANVAS.width));
        expect(root.getAttribute('height')).toBe(String(PLACEHOLDER_CANVAS.height));
      }
    }
  });

  it('gives everything worn on the torso one drawing per body type', () => {
    const bodies = registry.partsFor('body').map((p) => p.id);
    for (const part of ['top', 'chest', 'shoulders', 'belt', 'back'].flatMap((slot) => registry.partsFor(slot)).filter((p) => p.standIn === undefined)) {
      const asset = placeholderPack2D.parts[part.id]!;
      expect(asset.variantsBy).toBe('body');
      expect(Object.keys(asset.variants ?? {}).sort()).toEqual([...bodies].sort());
    }
  });

  it('pictures the parts that are out of frame on the bust', () => {
    const character = createCharacter(registry);
    for (const part of registry.parts.filter((p) => p.standIn === undefined)) {
      const asset = placeholderPack2D.parts[part.id]!;
      if (asset.layers.length === 0) expect(asset.icon?.length, part.id).toBeGreaterThan(0);
      expect(planIcon(registry, placeholderPack2D, character, part.id)?.length, part.id).toBe(asset.icon?.length);
    }
    const [boot, toe] = planIcon(registry, placeholderPack2D, character, 'shoes.boots')!;
    expect([boot!.tint, toe!.tint]).toEqual([character.tints.shoes, character.tints.armor]);
  });

  it('plans hair behind and in front of the face', () => {
    const plan = planLayers(registry, placeholderPack2D, createCharacter(registry));
    const order = plan.map((l) => l.slot);
    expect(order.indexOf('hair')).toBeLessThan(order.indexOf('body'));
    expect(order.lastIndexOf('hair')).toBeGreaterThan(order.lastIndexOf('eyes'));
  });

  it('draws every low-poly part into the body', () => {
    for (const [id, binding] of Object.entries(placeholderPackThree.parts)) expect(binding.kind, id).toBe(registry.part(id)!.slot === 'body' ? 'procedural' : 'merged');
  });
});
