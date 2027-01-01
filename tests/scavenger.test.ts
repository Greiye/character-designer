import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PartRegistry, applySet, createCharacter, setPart, setPiece, type CharacterData } from '../src/core';
import { placeholderPack2D, placeholderRegistry } from '../src/content/placeholder';
import { racePieces } from '../src/content/placeholder/races';
import { facePose, portraitArt } from '../src/content/portrait';
import { MASKS, SCAVENGER_HATS } from '../src/content/scavenger/head';
import { HumanAsset, type GearMeta, type HumanMeta } from '../src/content/stylized/human';
import { stylizedPack, type StylizedAssets } from '../src/content/stylized/pack';
import { planLayers } from '../src/renderers/layered2d';
import type { BuildContext } from '../src/renderers/three';

const registry = new PartRegistry(placeholderRegistry);
const bare = createCharacter(registry);
const worn = applySet(registry, bare, 'scavenger');
const without = (id: string) => setPiece(registry, worn, id, false);
const wear = (slot: string, id: string | null, from = bare) => setPart(registry, from, slot, id);

const pack = ['salvager.roll', 'salvager.radio', 'salvager.canteen', 'salvager.canister', 'salvager.charm'];
const tools = ['tools.flashlight', 'tools.rope', 'tools.thigh'];

describe('scavenger gear', () => {
  it('comes in three colorways of the same pieces', () => {
    const sets = registry.sets.filter((s) => s.id.startsWith('scavenger'));
    expect(sets.map((s) => s.id)).toEqual(['scavenger', 'scavenger-dust', 'scavenger-frost']);
    for (const s of sets) expect(s.parts).toEqual(sets[0]!.parts);
    expect(new Set(sets.map((s) => s.tints!.accent)).size).toBe(3);
  });

  it('draws every loose piece that is in the 2D picture as its own layer', () => {
    const count = (c: CharacterData) => planLayers(registry, placeholderPack2D, c).length;
    for (const id of ['salvager.roll', 'salvager.radio', 'salvager.canteen', 'tools.flashlight', 'tools.rope']) expect(count(without(id)), id).toBe(count(worn) - 1);
  });

  it('covers tusks with a mask', () => {
    const orc = wear('race', 'race.orc');
    for (const id of MASKS) expect(racePieces(wear('mask', id, orc)).length, id).toBeLessThan(racePieces(orc).length);
  });
});

describe('scavenger gear in the portrait', () => {
  const still = { blink: 0, lookX: 0, lookY: 0, breath: 0, tilt: 0, turn: 0, nod: 0, hair: 0, hairTip: 0, wave: 0, clock: 0 };
  const draw = (c: CharacterData, degrees = 0): string => {
    const calls: string[] = [];
    const ctx = new Proxy({}, {
      get: (_t, name: string) => (...args: unknown[]) => {
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${name}(${args.join()})`);
        calls.push(`${name}(${args.map((a) => (typeof a === 'number' ? a.toFixed(1) : String(a))).join()})`);
        return { addColorStop: () => {} };
      },
      set: (_t, name: string, value) => calls.push(`${name}=${value}`) > 0,
    }) as unknown as CanvasRenderingContext2D;
    portraitArt.draw(ctx, c, { ...still, yaw: (degrees * Math.PI) / 180, face: facePose(c, 'neutral') });
    return calls.join('\n');
  };

  it('draws each piece from all around', () => {
    for (const [slot, ids] of Object.entries({ hat: SCAVENGER_HATS, mask: MASKS, glasses: ['glasses.goggles'] })) {
      for (const id of ids) for (const turn of [0, 45, 90, 135, 180, 270]) expect(draw(wear(slot, id), turn), `${id} at ${turn}`).not.toBe(draw(wear(slot, null), turn));
    }
  });

  it('leaves off what is taken off the backpack', () => {
    for (const id of pack.filter((p) => p !== 'salvager.canister')) expect(draw(without(id), 180), id).not.toBe(draw(worn, 180));
  });

  it('hides the beard and the mouth under a mask', () => {
    for (const id of MASKS) {
      const masked = wear('mask', id);
      expect(draw(wear('beard', 'beard.full', masked)), id).toBe(draw(masked));
      expect(draw(wear('mouth', 'mouth.open', masked)), id).toBe(draw(masked));
    }
  });
});

describe('scavenger gear in the stylized looks', () => {
  const file = (name: string) => readFileSync(new URL(`../public/stylized/${name}`, import.meta.url));
  const buffer = (name: string) => {
    const bin = file(name);
    return bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer;
  };
  const json = (name: string) => JSON.parse(file(name).toString());
  const human = new HumanAsset(json('body.json') as HumanMeta, buffer('body.bin'), { meta: json('gear.json') as GearMeta, buffer: buffer('gear.bin') }, { meta: json('wardrobe.json') as GearMeta, buffer: buffer('wardrobe.bin') });
  const context = (character: CharacterData) => ({ character, material: () => new THREE.MeshStandardMaterial() }) as unknown as BuildContext;

  describe.each([['3D Stylized', {}], ['3D Anime', { anime: {} }]] as const)('%s', (_name, options) => {
    const { parts } = stylizedPack({ human, images: {} } as unknown as StylizedAssets, options);
    /** How many corners a part has, and whether they are all near the body. */
    const build = (id: string, c: CharacterData) => {
      const binding = parts[id]!;
      if (binding.kind !== 'procedural') throw new Error(id);
      const object = binding.build(context(c));
      object.updateMatrixWorld(true);
      let corners = 0;
      let real = true;
      object.traverse((n) => {
        const position = (n as THREE.Mesh).geometry?.getAttribute('position');
        if (!position) return;
        corners += position.count;
        real &&= n.matrixWorld.elements.every(Number.isFinite) && position.array.every((v) => Number.isFinite(v) && Math.abs(v) < 20);
      });
      return { corners, real, key: binding.variantKey?.(c) };
    };

    it('builds every piece for every body', () => {
      for (const body of registry.partsFor('body').map((p) => p.id)) {
        const c = wear('body', body, worn);
        for (const id of ['back.salvager', 'belt.tools', 'glasses.goggles', ...SCAVENGER_HATS, ...MASKS]) {
          const { corners, real } = build(id, c);
          expect(corners, `${id} on ${body}`).toBeGreaterThan(0);
          expect(real, `${id} on ${body}`).toBe(true);
        }
      }
    });

    it('builds again without a piece that is taken off', () => {
      for (const [part, ids] of [['back.salvager', pack], ['belt.tools', tools]] as const) {
        const all = build(part, worn);
        for (const id of ids) {
          const some = build(part, without(id));
          expect(some.corners, id).toBeLessThan(all.corners);
          expect(some.key, id).not.toBe(all.key);
        }
      }
    });

    it('keeps the thigh pouch off under a skirt', () => {
      expect(build('belt.tools', wear('bottom', 'bottom.skirt', worn)).corners).toBe(build('belt.tools', without('tools.thigh')).corners);
    });
  });
});
