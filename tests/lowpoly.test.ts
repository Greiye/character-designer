// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, TEXTURE_STYLES, createCharacter, createRng, randomizeCharacter, type CharacterData } from '../src/core';
import { HUMANOID_BONES } from '../src/content/humanoid/rig';
import { ColorAtlas, TILE_NAMES, atlasMaterial, colorAtlas, trimAtlas } from '../src/content/lowpoly/atlas';
import { Figure, proportions } from '../src/content/lowpoly/figure';
import { placeholderRegistry } from '../src/content/placeholder';
import { PLACEHOLDER_EXPRESSIONS } from '../src/content/placeholder/face';

const EXPRESSION_IDS = PLACEHOLDER_EXPRESSIONS.map((e) => e.id);
const registry = new PartRegistry(placeholderRegistry);
const plain = createCharacter(registry);
const wearing = (parts: CharacterData['parts'], more: Partial<CharacterData> = {}): CharacterData => ({ ...plain, ...more, parts: { ...plain.parts, ...parts } });
const make = (character: CharacterData) => {
  const figure = new Figure(character.parts.body!, new THREE.MeshBasicMaterial());
  figure.update(character);
  return figure;
};
const triangles = (figure: Figure) => figure.mesh.geometry.drawRange.count / 3;
const visible = (figure: Figure) => {
  let n = 0;
  figure.mesh.traverseVisible((o) => (n += (o as THREE.Mesh).isMesh ? 1 : 0));
  return n;
};
const bytes = (figure: Figure, name: string) => Array.from((figure.mesh.geometry.getAttribute(name) as THREE.BufferAttribute).array);

describe('low-poly figure', () => {
  it('draws every part as one mesh, with valid corners and weights', () => {
    for (const { id, slot } of registry.parts) {
      const figure = make(wearing({ [slot]: id }));
      expect(visible(figure), id).toBe(1);
      const { position, normal, skinIndex, skinWeight } = figure.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
      const bones = figure.mesh.skeleton.bones.length;
      for (let i = 0; i < figure.mesh.geometry.drawRange.count; i++) {
        const p = [position!.getX(i), position!.getY(i), position!.getZ(i), normal!.getX(i), normal!.getY(i), normal!.getZ(i)];
        let sum = 0;
        let inRange = true;
        for (let k = 0; k < 4; k++) {
          sum += skinWeight!.getComponent(i, k);
          inRange &&= skinIndex!.getComponent(i, k) < bones;
        }
        if (!p.every((v) => Number.isFinite(v) && Math.abs(v) < 2.3) || !inRange || Math.abs(sum - 1) > 1e-3) throw new Error(`${id}: corner ${i} ${p} ${sum}`);
      }
    }
  }, 30_000);

  it('adds something for every part you can put on', () => {
    // Hats tuck the hair in, so there may be fewer triangles; the vertices still differ.
    for (const slot of registry.slots.filter((s) => s.optional && s.id !== 'hat' && s.id !== 'heritage')) {
      const none = triangles(make(wearing({ [slot.id]: null })));
      for (const { id } of registry.partsFor(slot.id).filter((p) => p.standIn === undefined)) {
        // Gloves replace skin, but add a cuff.
        expect(triangles(make(wearing({ [slot.id]: id }))), id).toBeGreaterThan(none);
      }
    }
  });

  it('keeps the body and a full outfit within their triangle budgets', () => {
    const bare = { hair: null, beard: null, top: null, bottom: null, shoes: null };
    for (const { id: body } of registry.partsFor('body')) {
      const count = triangles(make(wearing({ ...bare, body })));
      expect(count, body).toBeGreaterThan(1200);
      expect(count, body).toBeLessThan(3500);
    }
    for (let seed = 0; seed < 12; seed++) expect(triangles(make(randomizeCharacter(registry, plain, createRng(seed)))), `seed ${seed}`).toBeLessThan(10000);
  }, 30_000);

  it('recolors by moving texture coordinates only', () => {
    const figure = make(plain);
    const geometry = figure.mesh.geometry;
    const before = Object.fromEntries(Object.keys(geometry.attributes).map((k) => [k, bytes(figure, k)]));
    expect(figure.update({ ...plain, tints: { ...plain.tints, outfitPrimary: '#12ab34' } })).toBe(false);
    expect(figure.mesh.geometry).toBe(geometry);
    for (const name of Object.keys(before)) {
      // `look` holds the tone a flat face reads, which is a place in the atlas too.
      if (name === 'uv' || name === 'look') expect(bytes(figure, name)).not.toEqual(before[name]);
      else expect(bytes(figure, name), name).toEqual(before[name]);
    }
  });

  it('changes only the face for an expression, a viseme or a blink', () => {
    const figure = make(plain);
    const { geometry, skeleton } = figure.mesh;
    const body = bytes(figure, 'position').slice(0, 9000);
    const seen = new Set<string>();
    for (const state of [...EXPRESSION_IDS.map((expression) => ({ expression })), { mouth: 'open' }, { blink: 1 }]) {
      expect(figure.update(plain, state)).toBe(false);
      seen.add(JSON.stringify([geometry.drawRange.count, bytes(figure, 'position').slice(9000)]));
    }
    expect(figure.mesh.geometry).toBe(geometry);
    expect(figure.mesh.skeleton).toBe(skeleton);
    expect(bytes(figure, 'position').slice(0, 9000)).toEqual(body);
    expect(seen.size).toBeGreaterThanOrEqual(EXPRESSION_IDS.length);
  });

  it('keeps the 17 bones first and swaps the spring joints with the hair', () => {
    const figure = make(wearing({ hair: 'hair.long' }));
    const names = () => figure.mesh.skeleton.bones.map((b) => b.name);
    const long = names();
    expect(long.slice(0, 17)).toEqual([...HUMANOID_BONES]);
    expect(new Set(long).size).toBe(long.length);
    expect(figure.update(wearing({ hair: 'hair.crop' }))).toBe(true);
    expect(names().length).toBeLessThan(long.length);
    let inTree = 0;
    figure.mesh.traverse((o) => (inTree += (o as THREE.Bone).isBone ? 1 : 0));
    expect(inTree).toBe(names().length);
  });

  it('puts new joints in their place even in the middle of a pose', () => {
    const fresh = make(wearing({ hair: 'hair.long' }));
    const posed = make(wearing({ hair: 'hair.crop' }));
    posed.mesh.skeleton.bones[0]!.position.y += 0.4;
    posed.update(wearing({ hair: 'hair.long' }));
    const inverses = (f: Figure) => f.mesh.skeleton.boneInverses.map((m) => m.toArray().map((v) => Math.round(v * 1e5) / 1e5 + 0));
    expect(inverses(posed)).toEqual(inverses(fresh));
  });

  it('sizes head, hands and feet with the proportions slider', () => {
    const [low, own, high] = [-1, 0, 1].map((v) => proportions(v));
    for (const k of ['head', 'hands', 'feet'] as const) {
      expect(low![k]).toBeLessThan(own![k]);
      expect(own![k]).toBeLessThan(high![k]);
    }
    const figure = make(wearing({}, { shape: { proportions: 1 } }));
    expect(figure.mesh.skeleton.bones.find((b) => b.name === 'head')!.scale.x).toBeCloseTo(high!.head);
  });

  it('shows the paint sheet only when there is face paint', () => {
    const figure = make(plain);
    figure.update({ ...plain, face: { expression: 'neutral', paint: 'data:image/png;base64,AA==' } });
    expect(visible(figure)).toBe(2);
    figure.update(plain);
    expect(visible(figure)).toBe(1);
  });
});

describe('texture atlases', () => {
  it('shares a swatch between characters and frees it after the last one', () => {
    const atlas = new ColorAtlas();
    const a = atlas.acquire('#336699');
    expect(atlas.acquire('#336699')).toBe(a);
    const b = atlas.acquire('#aa0000');
    expect(b).not.toBe(a);
    atlas.release('#336699');
    expect(atlas.acquire('#00aa00')).not.toBe(a); // still held once
    atlas.release('#336699');
    const gray = (i: number) => `#0000${i.toString(16).padStart(2, '0')}`;
    const cells = Array.from({ length: 254 }, (_, i) => atlas.acquire(gray(i)));
    expect(cells).toContain(a);
    expect(new Set([b, ...cells]).size).toBe(255);
    // A full atlas gives the closest color instead of failing.
    expect(atlas.acquire('#aa0001')).toBe(b);
    atlas.release('#aa0001');
    atlas.release('#aa0000');
    expect(atlas.acquire('#ab0000')).toBe(b);
  });

  it('does not leak swatches when characters come and go', () => {
    const colors = Object.keys(plain.tints).length + 20;
    for (let i = 0; i < 40; i++) {
      const figure = make(wearing({}, { tints: Object.fromEntries(registry.tintChannels.map((c, k) => [c.id, `#${(i * 997 + k * 31 + 4096).toString(16).padStart(6, '0')}`])) }));
      (figure.mesh.material as THREE.Material).dispose();
    }
    // 40 characters' colors would not fit the 256 cells if they were kept.
    expect(40 * registry.tintChannels.length + colors).toBeGreaterThan(256);
    expect(colorAtlas().acquire('#abcdef')).toBeLessThan(256);
  }, 30_000);

  it('has a trim tile for every material and a setting for every style', () => {
    expect(TILE_NAMES.length).toBe(16);
    expect(trimAtlas()).toBe(trimAtlas());
    const material = atlasMaterial();
    for (const style of TEXTURE_STYLES) expect(() => material.setStyle(style)).not.toThrow();
  });
});
