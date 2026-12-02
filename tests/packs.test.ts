// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, checkCoverage, createCharacter, createRng, randomizeCharacter } from '../src/core';
import { PLACEHOLDER_CANVAS, placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { planLayers } from '../src/renderers/layered2d';
import type { BuildContext } from '../src/renderers/three';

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
      const layers = [...asset.layers, ...Object.values(asset.variants ?? {}).flat()];
      for (const layer of layers) {
        if (layer.tint) expect(registry.channel(layer.tint), layer.tint).toBeDefined();
      }
    }
  });

  it('draws every 2D layer as well-formed SVG at the canvas size', () => {
    const parser = new DOMParser();
    for (const [id, asset] of Object.entries(placeholderPack2D.parts)) {
      const layers = [...asset.layers, ...Object.values(asset.variants ?? {}).flat()];
      for (const layer of layers) {
        const doc = parser.parseFromString(decodeSvg(layer.src), 'image/svg+xml');
        expect(doc.getElementsByTagName('parsererror').length, id).toBe(0);
        const root = doc.documentElement;
        expect(root.getAttribute('width')).toBe(String(PLACEHOLDER_CANVAS.width));
        expect(root.getAttribute('height')).toBe(String(PLACEHOLDER_CANVAS.height));
      }
    }
  });

  it('gives each outfit one drawing per body type', () => {
    const bodies = registry.partsFor('body').map((p) => p.id);
    for (const part of registry.partsFor('outfit')) {
      const asset = placeholderPack2D.parts[part.id]!;
      expect(asset.variantsBy).toBe('body');
      expect(Object.keys(asset.variants ?? {}).sort()).toEqual([...bodies].sort());
    }
  });

  it('plans hair behind and in front of the face', () => {
    const plan = planLayers(registry, placeholderPack2D, createCharacter(registry));
    const order = plan.map((l) => l.slot);
    expect(order.indexOf('hair')).toBeLessThan(order.indexOf('body'));
    expect(order.lastIndexOf('hair')).toBeGreaterThan(order.lastIndexOf('eyes'));
  });

  it('builds every 3D placeholder part', () => {
    for (let seed = 0; seed < 6; seed++) {
      const character = randomizeCharacter(registry, createCharacter(registry), createRng(seed));
      const ctx: BuildContext = {
        character,
        material: (channel, options = {}) => {
          const material = new THREE.MeshBasicMaterial({ color: options.color ?? '#ffffff' });
          if (channel) material.userData.tintChannel = channel;
          return material;
        },
      };
      for (const [id, binding] of Object.entries(placeholderPackThree.parts)) {
        expect(binding.kind, id).toBe('procedural');
        if (binding.kind !== 'procedural') continue;
        const object = binding.build(ctx);
        let meshes = 0;
        object.traverse((node) => {
          if ((node as THREE.Mesh).isMesh) meshes++;
        });
        expect(meshes, id).toBeGreaterThan(0);
      }
    }
  });

  it('tags 3D materials with registry tint channels', () => {
    const character = createCharacter(registry);
    const channels = new Set<string>();
    const ctx: BuildContext = {
      character,
      material: (channel) => {
        if (channel) channels.add(channel);
        return new THREE.MeshBasicMaterial();
      },
    };
    for (const binding of Object.values(placeholderPackThree.parts)) {
      if (binding.kind === 'procedural') binding.build(ctx);
    }
    for (const channel of channels) expect(registry.channel(channel), channel).toBeDefined();
    expect([...channels].sort()).toEqual(registry.tintChannels.map((t) => t.id).sort());
  });
});
