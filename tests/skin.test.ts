// @vitest-environment jsdom
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  CharacterStore,
  MAX_SKIN_DETAILS,
  PartRegistry,
  createCharacter,
  importCharacter,
  mirrorDetail,
  serializeCharacter,
  tidyDetail,
  type CharacterData,
  type CharacterRenderer,
  type SkinPlace,
} from '../src/core';
import { PLACEHOLDER_POSES, PLACEHOLDER_SHAPE, PLACEHOLDER_SKIN, placeholderRegistry } from '../src/content/placeholder';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { lowAnimePack } from '../src/content/lowanime';
import { psxPack } from '../src/content/psx';
import { BODY_AREAS, framesOf, locate, type Joints } from '../src/content/skin';
import { DRAWINGS } from '../src/content/skin/designs';
import { ThreeRenderer } from '../src/renderers/three';
import { Designer } from '../src/ui';

const registry = new PartRegistry(placeholderRegistry);
const newStore = () => new CharacterStore(registry, undefined, { skin: PLACEHOLDER_SKIN });
const load = (skin: unknown, options = { skin: PLACEHOLDER_SKIN }) => importCharacter({ ...createCharacter(registry), skin }, registry, options);

beforeAll(() => {
  globalThis.requestAnimationFrame ??= (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number;
  globalThis.cancelAnimationFrame ??= (id: number) => clearTimeout(id);
});

describe('skin details in the save file', () => {
  it('survive a round trip, and leave the file as before when there are none', () => {
    const store = newStore();
    expect(store.get()).not.toHaveProperty('skin');
    store.addSkinDetail('tattoo.rose');
    store.setSkinDetail(0, { angle: 30, color: '#b3202e', opacity: 0.6 });
    store.setMakeup('lipstick', { color: '#b3202e', strength: 0.7 });
    const { character, warnings, integrity } = importCharacter(serializeCharacter(store.get()), registry, { skin: PLACEHOLDER_SKIN });
    expect(warnings).toEqual([]);
    expect(integrity).toBe('ok');
    expect(character.skin).toEqual(store.get().skin);
    store.removeSkinDetail(0);
    store.setMakeup('lipstick', null);
    expect(store.get()).not.toHaveProperty('skin');
  });

  it('are optional, so files of every older version load without a warning', () => {
    const { parts, tints } = createCharacter(registry);
    for (const version of [1, 2, 3]) {
      const { character, warnings } = importCharacter({ format: 'greiye.character', version, name: 'Old', parts, tints }, registry, { skin: PLACEHOLDER_SKIN });
      expect(warnings.filter((w) => /skin detail|makeup/i.test(w))).toEqual([]);
      expect(character).not.toHaveProperty('skin');
      expect(character.name).toBe('Old');
    }
  });

  it('are repaired or dropped with a warning when bad', () => {
    const good = { design: 'mole.single', area: 'face', x: 0, y: 0.5, size: 1 };
    const { character, warnings } = load({
      details: [good, { ...good, design: 'tattoo.nope' }, { ...good, area: 'tail' }, { ...good, x: 'left' }, null, { ...good, area: 'leftArm', x: 0.75, y: 9, size: 900, color: 'red-ish' }],
      makeup: { lipstick: { color: '#B3202E', strength: 4 }, blush: 'yes', warpaint: { color: '#000000', strength: 1 } },
    });
    expect(character.skin).toEqual({
      details: [good, { design: 'mole.single', area: 'leftArm', x: -0.25, y: 1, size: 40 }],
      makeup: { lipstick: { color: '#b3202e', strength: 1 } },
    });
    expect(warnings).toHaveLength(7);
    for (const bad of ['tattoo', 7, []]) expect(load(bad).character).not.toHaveProperty('skin');
    const many = load({ details: Array.from({ length: 60 }, () => good) });
    expect(many.character.skin!.details).toHaveLength(MAX_SKIN_DETAILS);
  });

  it('keep unknown designs when the game has no list of them', () => {
    const detail = { design: 'mod.koi', area: 'torso', x: 0, y: 0.2, size: 10 };
    expect(load({ details: [detail] }, {} as never).character.skin).toEqual({ details: [detail] });
  });
});

describe('editing skin details', () => {
  it('mirrors to the other side and back', () => {
    const d = tidyDetail({ design: 'tattoo.rose', area: 'leftArm', x: -0.13, y: 0.3, size: 9, angle: 20 });
    expect(mirrorDetail(d)).toMatchObject({ area: 'rightArm', x: 0.13, angle: -20 });
    expect(mirrorDetail(mirrorDetail(d))).toEqual(d);
  });

  it('stay when locked, and share the file with outfits, a pose and body sliders', () => {
    const options = { skin: PLACEHOLDER_SKIN, shape: PLACEHOLDER_SHAPE, poses: PLACEHOLDER_POSES };
    const store = new CharacterStore(registry, undefined, options);
    store.setPart('body', 'body.female-athletic');
    store.setShape('hips', 0.4);
    store.addSkinDetail('tattoo.rose');
    store.addOutfit('Street');
    store.setPose('sit');
    const { skin } = store.get();
    const { character, warnings } = importCharacter(serializeCharacter(store.get()), registry, options);
    expect(warnings).toEqual([]);
    expect(character).toEqual(store.get());
    for (let i = 0; i < 10; i++) {
      store.randomize(i, { locks: new Set(['skin']) });
      expect(store.get().skin).toEqual(skin);
    }
  });

  it('refuses what does not exist and more than the limit', () => {
    const store = newStore();
    expect(() => store.addSkinDetail('tattoo.nope')).toThrow();
    expect(() => store.setMakeup('warpaint', { color: '#000000', strength: 1 })).toThrow();
    expect(() => store.setSkinDetail(0, { x: 0 })).toThrow();
    for (let i = 0; i < MAX_SKIN_DETAILS; i++) store.addSkinDetail('mole.single');
    expect(() => store.addSkinDetail('mole.single')).toThrow();
  });

  it('randomizes to valid details, sometimes none, and reset clears them', () => {
    const store = newStore();
    let some = 0;
    for (let i = 0; i < 60; i++) {
      store.randomize(i);
      const { skin } = store.get();
      store.randomize(i);
      expect(store.get().skin).toEqual(skin);
      if (!skin) continue;
      some++;
      const read = load(skin);
      expect(read.warnings).toEqual([]);
      expect(read.character.skin).toEqual(skin);
    }
    expect(some).toBeGreaterThan(5);
    expect(some).toBeLessThan(60);
    store.addSkinDetail('mole.single');
    store.reset();
    expect(store.get()).not.toHaveProperty('skin');
  });
});

describe('skin art', () => {
  it('has a drawing and valid places for every design', () => {
    expect(Object.keys(DRAWINGS).sort()).toEqual(PLACEHOLDER_SKIN.designs.map((d) => d.id).sort());
    for (const { id, size, places } of PLACEHOLDER_SKIN.designs) {
      expect(places.length, id).toBeGreaterThan(0);
      for (const place of places) {
        const raw = { design: id, size, ...place };
        const tidy = tidyDetail(raw);
        expect({ ...tidy, x: Math.abs(tidy.x) }, id).toEqual({ ...raw, x: Math.abs(raw.x) }); // half a turn either way is the back
      }
    }
  });

  it('puts a place on the same spot of a small and a large body', () => {
    const body = (s: number): Joints =>
      Object.fromEntries(
        Object.entries({
          head: [0, 1.6, 0], neck: [0, 1.5, 0], chest: [0, 1.3, 0], hips: [0, 1, 0],
          leftUpperArm: [0.2, 1.45, 0], leftLowerArm: [0.45, 1.45, 0], leftHand: [0.7, 1.45, 0],
          rightUpperArm: [-0.2, 1.45, 0], rightLowerArm: [-0.45, 1.45, 0], rightHand: [-0.7, 1.45, 0],
          leftUpperLeg: [0.1, 0.95, 0], leftLowerLeg: [0.1, 0.5, 0], leftFoot: [0.1, 0.1, 0],
          rightUpperLeg: [-0.1, 0.95, 0], rightLowerLeg: [-0.1, 0.5, 0], rightFoot: [-0.1, 0.1, 0],
        }).map(([name, p]) => [name, p.map((v) => v * s) as unknown as readonly [number, number, number]]),
      );
    const spot = (s: number, area: (typeof BODY_AREAS)[number], p: number[]) => locate(framesOf(body(s))[BODY_AREAS.indexOf(area)]!, p.map((v) => v * s) as never);
    for (const [area, p] of [['leftArm', [0.6, 1.49, 0.02]], ['rightLeg', [-0.1, 0.3, 0.05]], ['torso', [0.08, 1.25, 0.1]]] as const) {
      const [small, large] = [spot(0.7, area, [...p]), spot(1.4, area, [...p])];
      expect(small.x).toBeCloseTo(large.x, 6);
      expect(small.y).toBeCloseTo(large.y, 6);
      expect(large.radius).toBeCloseTo(small.radius * 2, 6);
    }
    // The front of a leg is its middle, and the two sides mirror each other.
    expect(spot(1, 'leftLeg', [0.1, 0.3, 0.05]).x).toBeCloseTo(0, 6);
    expect(spot(1, 'leftArm', [0.6, 1.47, 0.03]).x).toBeCloseTo(-spot(1, 'rightArm', [-0.6, 1.47, 0.03]).x, 6);
  });

  it('adds no triangles and no meshes', async () => {
    const count = async (pack: ConstructorParameters<typeof ThreeRenderer>[1], character: CharacterData) => {
      const renderer = new ThreeRenderer(registry, pack);
      await renderer.render(character);
      let [meshes, triangles] = [0, 0];
      renderer.object.traverse((o) => {
        const { geometry, isMesh } = o as THREE.Mesh;
        if (!isMesh) return;
        meshes++;
        triangles += (geometry.index ?? geometry.getAttribute('position')!).count / 3;
      });
      renderer.dispose();
      return { meshes, triangles };
    };
    const plain = newStore();
    const marked = newStore();
    marked.set(plain.get());
    for (const { id } of PLACEHOLDER_SKIN.designs) marked.addSkinDetail(id);
    for (const { id, palette } of PLACEHOLDER_SKIN.makeup) marked.setMakeup(id, { color: palette[0]!, strength: 1 });
    for (const pack of [placeholderPackThree, psxPack, lowAnimePack]) {
      const before = await count(pack, plain.get());
      expect(before.triangles).toBeGreaterThan(300);
      expect(await count(pack, marked.get())).toEqual(before);
    }
  });
});

describe('Skin tab', () => {
  class Body implements CharacterRenderer {
    readonly kind = 'body';
    place: SkinPlace | null = null;
    mount() {}
    async render() {}
    dispose() {}
    pickSkin() {
      return this.place;
    }
  }
  const setup = (skin?: typeof PLACEHOLDER_SKIN) => {
    document.body.innerHTML = '<div id="app"></div>';
    const body = new Body();
    const designer = new Designer(document.getElementById('app')!, {
      registry,
      storageKey: null,
      ...(skin ? { skin } : {}),
      renderers: [{ id: 'body', label: 'Body', create: () => body }],
    });
    return { designer, body };
  };
  const button = (name: string) =>
    [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.getAttribute('aria-label') === name || b.textContent === name);
  const tab = () => [...document.querySelectorAll<HTMLElement>('.cd-tab')].find((t) => t.textContent === 'Skin');

  it('shows only when the designer has skin designs', () => {
    setup();
    expect(tab()).toBeUndefined();
    setup(PLACEHOLDER_SKIN);
    expect(tab()).toBeDefined();
  });

  it('adds, moves, copies, removes, and undoes', () => {
    const { designer } = setup(PLACEHOLDER_SKIN);
    const details = () => designer.store.get().skin?.details ?? [];
    tab()!.click();
    button('Add Rose')!.click();
    expect(details()).toMatchObject([{ design: 'tattoo.rose', area: 'rightArm' }]);
    const area = document.querySelector<HTMLSelectElement>('select[aria-label="Body area"]')!;
    area.value = 'leftLeg';
    area.dispatchEvent(new Event('change'));
    expect(details()[0]!.area).toBe('leftLeg');
    button('Copy to other side')!.click();
    expect(details().map((d) => d.area)).toEqual(['leftLeg', 'rightLeg']);
    button('Remove')!.click();
    expect(details().map((d) => d.area)).toEqual(['leftLeg']);
    button('Undo')!.click();
    expect(details()).toHaveLength(2);
  });

  it('puts makeup on and takes it off', () => {
    const { designer } = setup(PLACEHOLDER_SKIN);
    tab()!.click();
    button('Lipstick')!.click();
    expect(designer.store.get().skin?.makeup).toHaveProperty('lipstick');
    button('Lipstick')!.click();
    expect(designer.store.get()).not.toHaveProperty('skin');
  });
});
