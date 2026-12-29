// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterStore, PartRegistry, createCharacter, createRng, importCharacter, randomizeCharacter, serializeCharacter, setPart, setTint, validateRegistry, type CharacterData } from '../src/core';
import { PLACEHOLDER_SHAPE, placeholderRegistry } from '../src/content/placeholder';
import { HERITAGE, RACES, racePieces, raceStature, withRaceShape } from '../src/content/placeholder/races';
import { placeholderPackThree } from '../src/content/placeholder/three';
import { Figure } from '../src/content/lowpoly/figure';
import { ThreeRenderer } from '../src/renderers/three';
import { tinyDef } from './helpers';

const registry = new PartRegistry(placeholderRegistry);
const human = createCharacter(registry);
const wear = (c: CharacterData, ...parts: string[]) => parts.reduce((now, id) => setPart(registry, now, registry.part(id)!.slot, id), c);
const palette = (id: string, channel = 'skin') => registry.part(id)!.palettes![channel]!;

describe('races', () => {
  it('has a look for every race and heritage, on sliders that exist', () => {
    expect(Object.keys(RACES).sort()).toEqual(registry.partsFor('race').map((p) => p.id).sort());
    expect(Object.keys(HERITAGE).sort()).toEqual(registry.partsFor('heritage').map((p) => p.id).sort());
    const sliders = PLACEHOLDER_SHAPE.map((s) => s.id);
    for (const shape of [...Object.values(RACES).map((r) => r.shape ?? {}), ...Object.values(HERITAGE)]) for (const id of Object.keys(shape)) expect(sliders).toContain(id);
  });

  it('takes on a race’s skin tone and gives it back', () => {
    const orc = wear(human, 'race.orc');
    expect(orc.tints.skin).toBe(palette('race.orc')[0]);
    expect(wear(orc, 'race.human').tints.skin).toBe(human.tints.skin);
    expect(orc.tints.hair).toBe(human.tints.hair);
  });

  it('keeps a custom color, and a tone both races have', () => {
    expect(wear(setTint(registry, human, 'skin', '#12ab34'), 'race.goblin').tints.skin).toBe('#12ab34');
    const shared = palette('race.dwarf').find((c) => registry.channel('skin')!.palette!.includes(c))!;
    expect(wear(setTint(registry, human, 'skin', shared), 'race.dwarf').tints.skin).toBe(shared);
  });

  it('starts a heritage from its own skin, hair and eye colors, and leaves orcs green', () => {
    const c = wear(human, 'heritage.eastAsian');
    for (const channel of ['skin', 'hair', 'eyes']) expect(palette('heritage.eastAsian', channel)).toContain(c.tints[channel]);
    expect(palette('race.orc')).toContain(wear(human, 'race.orc', 'heritage.african').tints.skin);
  });

  it('randomizes within the race’s palette', () => {
    for (let seed = 0; seed < 30; seed++) {
      const c = randomizeCharacter(registry, human, createRng(seed), { offPaletteChance: 0 });
      expect(registry.paletteFor('skin', c.parts)).toContain(c.tints.skin);
    }
  });

  it('saves race and heritage, and opens older files as human', () => {
    const { character, warnings } = importCharacter(serializeCharacter(wear(human, 'race.elf', 'heritage.african')), registry);
    expect(warnings).toEqual([]);
    expect(character.parts).toMatchObject({ race: 'race.elf', heritage: 'heritage.african' });
    const { race: _r, heritage: _h, ...old } = human.parts;
    const opened = importCharacter({ ...human, parts: old }, registry);
    expect(opened.warnings).toEqual([]);
    expect(opened.character.parts).toMatchObject({ race: 'race.human', heritage: null });
  });

  it('adds the race’s face to the sliders without saving it there', () => {
    const store = new CharacterStore(registry, wear(human, 'race.orc'), { shape: PLACEHOLDER_SHAPE });
    store.setShape('jaw', -0.5);
    expect(withRaceShape(store.get()).shape!.jaw).toBeCloseTo(0.4);
    expect(store.get().shape).toEqual({ jaw: -0.5 });
    expect(withRaceShape(human)).toBe(human);
  });

  it('tucks horns and cat ears under hats, not tusks or tails', () => {
    const count = (...ids: string[]) => racePieces(wear(human, ...ids)).length;
    expect(count('race.fiendkin', 'hat.cap')).toBe(count('race.fiendkin') - 1);
    expect(count('race.fiendkin', 'acc.headband')).toBe(count('race.fiendkin'));
    expect(count('race.orc', 'hat.helmet')).toBe(count('race.orc'));
  });

  it('gives tails spring bones in the low-poly body', () => {
    const c = wear(human, 'race.catfolk');
    const figure = new Figure(c.parts.body!, new THREE.MeshBasicMaterial());
    expect(figure.update(c)).toBe(true);
    const names = () => figure.mesh.skeleton.bones.map((b) => b.name).filter((n) => n.startsWith('race'));
    expect(names().length).toBeGreaterThan(3);
    figure.update(human);
    expect(names()).toEqual([]);
  });

  it('sizes the character without touching the object games move', async () => {
    const renderer = new ThreeRenderer(registry, placeholderPackThree);
    renderer.object.position.set(3, 0, 1);
    await renderer.render(wear(human, 'race.dwarf'));
    const eyes = new THREE.Vector3();
    const height = () => (renderer.object.updateMatrixWorld(true), renderer.anchor('eyes')!.getWorldPosition(eyes).y);
    const dwarf = height();
    expect(renderer.object.scale.toArray()).toEqual([1, 1, 1]);
    expect(renderer.object.position.x).toBe(3);
    await renderer.render(human);
    expect(dwarf).toBeLessThan(height() * 0.85);
    expect(raceStature(human)).toEqual([1, 1, 1]);
    renderer.dispose();
  });
});

describe('part palettes', () => {
  it('are checked with the registry', () => {
    const bad = structuredClone(tinyDef);
    bad.parts[0]!.palettes = { nope: ['#ffffff'], skin: ['red'], hair: [] };
    expect(validateRegistry(bad)).toHaveLength(3);
  });
});
